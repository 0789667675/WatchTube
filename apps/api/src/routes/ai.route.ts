import express, { Response, type RequestHandler } from 'express';
import { z } from 'zod';
import { db as prisma } from '@watchtube/database';
import {
  assessModerationReport,
  creatorAssistantRequestSchema,
  creatorAssistantResultSchema,
  moderationSuggestionResultSchema,
  parseCreatorTranscriptAnalysis,
  parseModerationSuggestion,
} from '@watchtube/ai';
import { authenticate, AuthRequest } from '../middleware/auth';
import { sendDatabaseErrorResponse } from '../config/databaseErrors';
import { publicVideoAccessWhere, publicVideoSelect } from '../security/publicContent';
import { aiRuntime } from '../services/aiRuntime';

export interface AiChatMessageRecord {
  id: string;
  role: string;
  content: string;
  createdAt: Date;
}

export interface AiChatConversationRecord {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  messages: AiChatMessageRecord[];
}

export interface AiChatRepository {
  appendExchange(input: {
    userId: string;
    conversationId?: string | null;
    userContent: string;
    assistantContent: string;
  }): Promise<{ conversationId: string; userMessageId: string; assistantMessageId: string }>;
  listForUser(userId: string): Promise<AiChatConversationRecord[]>;
  deleteForUser(userId: string): Promise<number>;
}

const defaultAiChatRepository: AiChatRepository = {
  async appendExchange({ userId, conversationId, userContent, assistantContent }) {
    return prisma.$transaction(async (transaction) => {
      let conversation;
      if (conversationId) {
        conversation = await transaction.aiConversation.findFirst({
          where: { id: conversationId, userId },
          select: { id: true },
        });
      }
      conversation ??= await transaction.aiConversation.create({
        data: { userId },
        select: { id: true },
      });
      const userMessage = await transaction.aiMessage.create({
        data: { conversationId: conversation.id, role: 'USER', content: userContent },
        select: { id: true },
      });
      const assistantMessage = await transaction.aiMessage.create({
        data: { conversationId: conversation.id, role: 'ASSISTANT', content: assistantContent },
        select: { id: true },
      });
      return {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
      };
    });
  },
  listForUser: (userId) =>
    prisma.aiConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 200 },
      },
    }),
  deleteForUser: async (userId) => {
    const result = await prisma.aiConversation.deleteMany({ where: { userId } });
    return result.count;
  },
};

export interface AiRouterDependencies {
  repository?: AiChatRepository;
  authenticateMiddleware?: RequestHandler;
  textService?: typeof aiRuntime.text;
  creatorService?: typeof aiRuntime.creator;
  capabilities?: typeof aiRuntime.capabilities;
  hasCreatorChannel?: (userId: string) => Promise<boolean>;
  findOwnedVideoTitle?: (videoId: string, userId: string) => Promise<string | null>;
  findReportForAssistance?: (subjectId: string) => Promise<{
    reason: string;
    targetType: string;
    details: string | null;
    assignedModeratorId: string | null;
  } | null>;
  findModerationActor?: (userId: string) => Promise<{
    role: string;
    status: string;
    profileStatus: string | null;
    permissions: string[];
  } | null>;
  findSemanticCandidates?: (query: string) => Promise<Array<{
    id: string;
    title: string;
    description: string;
    channelName: string;
  }>>;
  findPublicVideosByIds?: (ids: string[]) => Promise<Array<{ id: string }>>;
}

const defaultFindOwnedVideoTitle: NonNullable<AiRouterDependencies['findOwnedVideoTitle']> = async (videoId, userId) => {
  const video = await prisma.video.findFirst({
    where: { id: videoId, channel: { userId } },
    select: { title: true },
  });
  return video?.title ?? null;
};

const defaultHasCreatorChannel: NonNullable<AiRouterDependencies['hasCreatorChannel']> = async (userId) => (
  Boolean(await prisma.channel.findFirst({ where: { userId }, select: { id: true } }))
);

const defaultFindReportForAssistance: NonNullable<AiRouterDependencies['findReportForAssistance']> = async (subjectId) =>
  prisma.report.findUnique({
    where: { id: subjectId },
    select: { reason: true, targetType: true, details: true, assignedModeratorId: true },
  });

const defaultFindModerationActor: NonNullable<AiRouterDependencies['findModerationActor']> = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      status: true,
      moderatorProfile: { select: { status: true, permissions: true } },
    },
  });
  if (!user) return null;
  return {
    role: user.role,
    status: user.status,
    profileStatus: user.moderatorProfile?.status ?? null,
    permissions: user.moderatorProfile?.permissions ?? [],
  };
};

const defaultFindSemanticCandidates: NonNullable<AiRouterDependencies['findSemanticCandidates']> = async (query) => {
  const tokens = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/u).filter((token) => token.length >= 2))].slice(0, 8);
  const rows = await prisma.video.findMany({
    where: {
      ...publicVideoAccessWhere(),
      OR: tokens.flatMap((token) => [
        { title: { contains: token, mode: 'insensitive' as const } },
        { description: { contains: token, mode: 'insensitive' as const } },
        { tags: { has: token } },
      ]),
    },
    take: 50,
    orderBy: [{ viewsCount: 'desc' }, { publishedAt: 'desc' }],
    select: {
      id: true,
      title: true,
      description: true,
      channel: { select: { name: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    channelName: row.channel.name,
  }));
};

const defaultFindPublicVideosByIds: NonNullable<AiRouterDependencies['findPublicVideosByIds']> = async (ids) => {
  const rows = await prisma.video.findMany({
    where: { id: { in: ids }, ...publicVideoAccessWhere() },
    select: publicVideoSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
};

const chatHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});

const chatSchema = z.object({
  messages: z.array(chatHistoryItemSchema).min(1).max(8),
  conversationId: z.string().uuid().nullable().optional(),
  consentToExternalProcessing: z.literal(true),
});

export function createAiRouter(dependencies: AiRouterDependencies = {}) {
  const repository = dependencies.repository ?? defaultAiChatRepository;
  const authenticateMiddleware = dependencies.authenticateMiddleware ?? authenticate;
  const textService = dependencies.textService ?? aiRuntime.text;
  const creatorService = dependencies.creatorService ?? aiRuntime.creator;
  const capabilities = dependencies.capabilities ?? aiRuntime.capabilities;
  const hasCreatorChannel = dependencies.hasCreatorChannel ?? defaultHasCreatorChannel;
  const findOwnedVideoTitle = dependencies.findOwnedVideoTitle ?? defaultFindOwnedVideoTitle;
  const findReportForAssistance = dependencies.findReportForAssistance ?? defaultFindReportForAssistance;
  const findModerationActor = dependencies.findModerationActor ?? defaultFindModerationActor;
  const findSemanticCandidates = dependencies.findSemanticCandidates ?? defaultFindSemanticCandidates;
  const findPublicVideosByIds = dependencies.findPublicVideosByIds ?? defaultFindPublicVideosByIds;
  const aiRouter = express.Router();
  const requireCreatorChannel: RequestHandler = (req, res, next) => {
    const userId = (req as AuthRequest).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    void hasCreatorChannel(userId)
      .then((allowed) => {
        if (!allowed) {
          res.status(403).json({ error: 'Creator Studio access requires an owned channel.' });
          return;
        }
        next();
      })
      .catch((error: unknown) => {
        sendDatabaseErrorResponse(
          res,
          error,
          'Creator Studio access could not be verified because the database is unavailable.',
        );
      });
  };

  aiRouter.get('/capabilities', (_req, res) => {
    res.status(200).json(capabilities());
  });

  aiRouter.get('/chat/history', authenticateMiddleware, requireCreatorChannel, async (req: AuthRequest, res: Response) => {
    try {
      const conversations = await repository.listForUser(req.user!.id);
      res.status(200).json({
        conversations: conversations.map((conversation) => ({
          id: conversation.id,
          createdAt: conversation.createdAt.toISOString(),
          updatedAt: conversation.updatedAt.toISOString(),
          messages: conversation.messages.map((message) => ({
            id: message.id,
            role: message.role,
            content: message.content,
            createdAt: message.createdAt.toISOString(),
          })),
        })),
      });
    } catch (error) {
      sendDatabaseErrorResponse(res, error, 'AI chat history is temporarily unavailable because the database is unavailable.');
    }
  });

  aiRouter.delete('/chat/history', authenticateMiddleware, requireCreatorChannel, async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await repository.deleteForUser(req.user!.id);
      res.status(200).json({ success: true, deletedConversations: deleted });
    } catch (error) {
      sendDatabaseErrorResponse(res, error, 'AI chat history could not be cleared because the database is unavailable.');
    }
  });

  aiRouter.post('/chat', authenticateMiddleware, requireCreatorChannel, async (req: AuthRequest, res: Response) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'A valid message, explicit consent, and at most eight recent messages are required.',
      });
    }

    const latestUserMessage = [...parsed.data.messages].reverse().find((message) => message.role === 'user');
    if (!latestUserMessage) {
      return res.status(400).json({ error: 'A user message is required.' });
    }

    const result = await textService.run(
      { userId: req.user!.id, signal: AbortSignal.timeout(9000) },
      {
        task: 'chat-assistant',
        input: JSON.stringify({
          messages: parsed.data.messages.map((message) => ({
            role: message.role,
            content: message.content.slice(0, 4000),
          })),
        }),
        consentToExternalProcessing: true,
      },
    );
    if (result.status !== 'complete') {
      return res.status(503).json(result);
    }

    let persisted;
    try {
      persisted = await repository.appendExchange({
        userId: req.user!.id,
        conversationId: parsed.data.conversationId ?? null,
        userContent: latestUserMessage.content,
        assistantContent: result.text,
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'AI chat history is temporarily unavailable, so this reply was not saved. Please try again.',
      );
      return;
    }
    return res.status(200).json({ ...result, ...persisted });
  });

  aiRouter.post('/creator-assistant', authenticateMiddleware, requireCreatorChannel, async (req: AuthRequest, res: Response) => {
    const parsed = creatorAssistantRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Check the title, description, and consent fields.' });
      return;
    }
    try {
      const result = creatorAssistantResultSchema.parse(
        await creatorService.suggestCreator(
          { userId: req.user!.id, signal: AbortSignal.timeout(9000) },
          parsed.data,
        ),
      );
      res.status(200).json(result);
    } catch {
      res.status(503).json({ error: 'Creator assistance is temporarily unavailable. Your content has not changed.' });
    }
  });

  aiRouter.post('/semantic-search', authenticateMiddleware, async (req: AuthRequest, res: Response) => {
    const parsed = z.object({
      query: z.string().trim().min(1).max(200),
      consentToExternalProcessing: z.literal(true),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A search query and explicit consent are required.' });
      return;
    }
    try {
      const candidates = await findSemanticCandidates(parsed.data.query);
      if (!candidates.length) {
        res.status(200).json({ videos: [], strategy: 'ai-ranked', note: 'No eligible public videos matched this query.' });
        return;
      }
      const result = await textService.run(
        { userId: req.user!.id, signal: AbortSignal.timeout(9000) },
        {
          task: 'semantic-search',
          input: JSON.stringify({
            query: parsed.data.query,
            candidates: candidates.map((candidate) => ({
              id: candidate.id,
              title: candidate.title.slice(0, 300),
              description: candidate.description.slice(0, 500),
              channel: candidate.channelName.slice(0, 120),
            })),
          }),
          consentToExternalProcessing: true,
        },
      );
      if (result.status !== 'complete') {
        res.status(503).json(result);
        return;
      }
      let rankedIds: string[] = [];
      try {
        const output = JSON.parse(result.text) as { videoIds?: unknown };
        if (Array.isArray(output.videoIds)) {
          const eligible = new Set(candidates.map((candidate) => candidate.id));
          rankedIds = [...new Set(output.videoIds.filter(
            (id): id is string => typeof id === 'string' && eligible.has(id),
          ))].slice(0, 20);
        }
      } catch {
        rankedIds = [];
      }
      if (!rankedIds.length) {
        res.status(503).json({ status: 'unavailable', source: 'none', reason: 'invalid_output' });
        return;
      }
      const videos = await findPublicVideosByIds(rankedIds);
      res.status(200).json({
        videos,
        strategy: 'ai-ranked',
        note: 'Results were ranked by the configured AI service from eligible public candidates.',
      });
    } catch (error) {
      sendDatabaseErrorResponse(res, error, 'AI ranking is temporarily unavailable.');
    }
  });

  aiRouter.post('/content-understanding', authenticateMiddleware, async (req: AuthRequest, res: Response) => {
    const parsed = z.object({
      videoId: z.string().uuid(),
      transcript: z.string().trim().min(1).max(16000),
      consentToExternalProcessing: z.literal(true),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A selected video, transcript, and explicit consent are required.' });
      return;
    }
    try {
      const title = await findOwnedVideoTitle(parsed.data.videoId, req.user!.id);
      if (!title) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const result = await textService.run(
        { userId: req.user!.id, signal: AbortSignal.timeout(9000) },
        {
          task: 'content-understanding',
          input: JSON.stringify({ title: title.slice(0, 300), transcript: parsed.data.transcript }),
          consentToExternalProcessing: true,
        },
      );
      if (result.status !== 'complete') {
        res.status(503).json(result);
        return;
      }
      let output: unknown;
      try {
        output = JSON.parse(result.text);
      } catch {
        res.status(503).json({ status: 'unavailable', source: 'none', reason: 'invalid_output' });
        return;
      }
      const analysis = parseCreatorTranscriptAnalysis(output, parsed.data.transcript);
      if (!analysis.success) {
        res.status(503).json({ status: 'unavailable', source: 'none', reason: 'invalid_output' });
        return;
      }
      res.status(200).json({
        status: 'complete',
        source: 'ai',
        basedOn: 'creator-supplied-transcript',
        requiresReview: true,
        ...analysis.data,
      });
    } catch (error) {
      sendDatabaseErrorResponse(res, error, 'Transcript analysis is temporarily unavailable.');
    }
  });

  aiRouter.post('/moderation-assistance', authenticateMiddleware, async (req: AuthRequest, res: Response) => {
    const parsed = z.object({
      subjectId: z.string().uuid(),
      consentToExternalProcessing: z.boolean().default(false),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A valid report selection is required.' });
      return;
    }
    try {
      const report = await findReportForAssistance(parsed.data.subjectId);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      const actor = await findModerationActor(req.user!.id);
      const isStaffOversight = actor?.role === 'ADMIN' || actor?.role === 'SUPER_ADMIN';
      const isAssignedModerator = actor?.role === 'MODERATOR'
        && actor.status !== 'SUSPENDED' && actor.status !== 'RESTRICTED'
        && actor.profileStatus === 'ACTIVE'
        && actor.permissions.includes('moderation.reports.view')
        && report.assignedModeratorId === req.user!.id;
      if (!isStaffOversight && !isAssignedModerator) {
        res.status(403).json({ error: 'Moderation assistance is available only for reports assigned to you.' });
        return;
      }

      const localSuggestion = () => moderationSuggestionResultSchema.parse({
        ...assessModerationReport({
          subjectId: parsed.data.subjectId,
          targetType: report.targetType,
          reason: report.reason,
          details: report.details,
        }),
        source: 'local-rules' as const,
      });

      if (!parsed.data.consentToExternalProcessing) {
        res.status(200).json(localSuggestion());
        return;
      }
      const result = await textService.run(
        { userId: req.user!.id, signal: AbortSignal.timeout(9000) },
        {
          task: 'moderation-assistance',
          input: JSON.stringify({ subjectId: parsed.data.subjectId, details: report.details ?? '' }),
          consentToExternalProcessing: true,
        },
      );
      if (result.status !== 'complete') {
        res.status(200).json(localSuggestion());
        return;
      }
      let output: unknown;
      try {
        output = JSON.parse(result.text);
      } catch {
        res.status(200).json(localSuggestion());
        return;
      }
      const suggestion = parseModerationSuggestion(output, parsed.data.subjectId, report.details ?? '');
      if (!suggestion.success) {
        res.status(200).json(localSuggestion());
        return;
      }
      res.status(200).json(moderationSuggestionResultSchema.parse({ ...suggestion.data, source: 'ai' as const }));
    } catch (error) {
      sendDatabaseErrorResponse(res, error, 'Moderation assistance is temporarily unavailable.');
    }
  });

  return aiRouter;
}

export const aiRouter: express.Router = createAiRouter();
