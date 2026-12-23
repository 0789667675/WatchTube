import express, { Request, Response } from 'express';
import { z } from 'zod';
import { rankEligibleVideosByAiOrder, type AiTextTaskService } from '@watchtube/ai';
import { db as prisma, Prisma } from '@watchtube/database';
import { sendDatabaseErrorResponse } from '../config/databaseErrors';
import { AuthRequest, optionalAuthenticate } from '../middleware/auth';
import { publicDiscoveryVideoWhere, publicShortDiscoveryVideoWhere, publicVideoSelect } from '../security/publicContent';
import { aiRuntime } from '../services/aiRuntime';
import {
  createForYouService,
  findRelatedVideos,
  loadViewerActivity,
  rankForYouVideos,
  RelatedVideosFinder,
  ViewerActivity,
  ForYouService,
} from '../services/recommendation.service';

type FindVideos = (query: Prisma.VideoFindManyArgs) => Promise<unknown[]>;
type FindChannels = (query: Prisma.ChannelFindManyArgs) => Promise<unknown[]>;

export const TRENDING_WINDOW_MS = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
} as const;
const TRENDING_WEIGHTS = { view: 1, like: 3, comment: 4 } as const;
export type TrendingWindow = '24h' | '7d';

interface TrendingCandidate {
  id: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  duration: number | null;
  viewsCount: number;
  createdAt: Date;
  publishedAt: Date | null;
  category?: string;
  channel: { name: string; handle: string; avatarUrl: string | null; isVerified: boolean };
  _count: { viewEvents: number; likes: number; comments: number };
}

type TrendingVideo = Omit<TrendingCandidate, '_count'>;

export interface TrendingPageQuery {
  windowStart: Date;
  baselineStart?: Date;
  endExclusive?: Date;
  category?: string;
  take: number;
  skip: number;
}

type FindTrendingVideos = (query: TrendingPageQuery) => Promise<TrendingVideo[]>;

export function rankTrendingVideos(videos: TrendingCandidate[]): TrendingCandidate[] {
  const score = (video: TrendingCandidate) => (
    video._count.viewEvents * TRENDING_WEIGHTS.view
    + video._count.likes * TRENDING_WEIGHTS.like
    + video._count.comments * TRENDING_WEIGHTS.comment
  );

  return [...videos].sort((left, right) => (
    score(right) - score(left)
    || (right.publishedAt ?? right.createdAt).getTime() - (left.publishedAt ?? left.createdAt).getTime()
    || left.id.localeCompare(right.id)
  ));
}

export function buildTrendingQuery({ windowStart, baselineStart, endExclusive, category, take, skip }: TrendingPageQuery): Prisma.Sql {
  const priorWindowStart = baselineStart ?? new Date(windowStart.getTime() - 7 * 24 * 60 * 60 * 1000);
  const currentEndExclusive = endExclusive ?? new Date();
  return Prisma.sql`
    WITH eligible_videos AS (
      SELECT
        video."id",
        video."title",
        video."description",
        video."thumbnailUrl",
        video."duration",
        video."viewsCount",
        video."createdAt",
        video."publishedAt",
        video."category",
        jsonb_build_object(
          'name', channel."name",
          'handle', channel."handle",
          'avatarUrl', channel."avatarUrl",
          'isVerified', channel."isVerified"
        ) AS "channel"
      FROM "Video" AS video
      INNER JOIN "Channel" AS channel ON channel."id" = video."channelId"
      INNER JOIN "User" AS creator ON creator."id" = channel."userId"
      WHERE video."status" = 'PUBLISHED'
        AND video."publishedAt" IS NOT NULL
        AND video."visibility" = 'PUBLIC'
        AND video."copyrightReviewStatus" <> 'BLOCKED'
        AND creator."status" NOT IN ('RESTRICTED', 'SUSPENDED')
        AND video."isShort" = FALSE
        AND EXISTS (
          SELECT 1
          FROM "VideoVariant" AS variant
          WHERE variant."videoId" = video."id"
            AND variant."playlistUrl" LIKE 'https://%'
        )
        AND NOT EXISTS (
          SELECT 1
          FROM "CopyrightClaim" AS claim
          WHERE claim."videoId" = video."id"
            AND claim."status" IN ('OPEN', 'UNDER_REVIEW', 'APPROVED_TAKEDOWN', 'DISPUTED')
        )
        ${category ? Prisma.sql`AND video."category" = ${category}` : Prisma.empty}
    ),
    recent_valid_views AS (
      SELECT view_event."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "VideoViewEvent" AS view_event
      INNER JOIN eligible_videos AS video ON video."id" = view_event."videoId"
      WHERE view_event."isValidView" = TRUE
        AND view_event."createdAt" >= ${windowStart}
        AND view_event."createdAt" < ${currentEndExclusive}
      GROUP BY view_event."videoId"
    ),
    recent_likes AS (
      SELECT video_like."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "VideoLike" AS video_like
      INNER JOIN eligible_videos AS video ON video."id" = video_like."videoId"
      WHERE video_like."isDislike" = FALSE
        AND video_like."createdAt" >= ${windowStart}
        AND video_like."createdAt" < ${currentEndExclusive}
      GROUP BY video_like."videoId"
    ),
    recent_comments AS (
      SELECT video_comment."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "Comment" AS video_comment
      INNER JOIN eligible_videos AS video ON video."id" = video_comment."videoId"
      WHERE video_comment."createdAt" >= ${windowStart}
        AND video_comment."createdAt" < ${currentEndExclusive}
      GROUP BY video_comment."videoId"
    ),
    prior_valid_views AS (
      SELECT view_event."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "VideoViewEvent" AS view_event
      INNER JOIN eligible_videos AS video ON video."id" = view_event."videoId"
      WHERE view_event."isValidView" = TRUE
        AND view_event."createdAt" >= ${priorWindowStart}
        AND view_event."createdAt" < ${windowStart}
      GROUP BY view_event."videoId"
    ),
    prior_likes AS (
      SELECT video_like."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "VideoLike" AS video_like
      INNER JOIN eligible_videos AS video ON video."id" = video_like."videoId"
      WHERE video_like."isDislike" = FALSE
        AND video_like."createdAt" >= ${priorWindowStart}
        AND video_like."createdAt" < ${windowStart}
      GROUP BY video_like."videoId"
    ),
    prior_comments AS (
      SELECT video_comment."videoId", COUNT(*)::INTEGER AS "activityCount"
      FROM "Comment" AS video_comment
      INNER JOIN eligible_videos AS video ON video."id" = video_comment."videoId"
      WHERE video_comment."createdAt" >= ${priorWindowStart}
        AND video_comment."createdAt" < ${windowStart}
      GROUP BY video_comment."videoId"
    )
    SELECT video.*
    FROM eligible_videos AS video
    LEFT JOIN recent_valid_views AS views ON views."videoId" = video."id"
    LEFT JOIN recent_likes AS likes ON likes."videoId" = video."id"
    LEFT JOIN recent_comments AS comments ON comments."videoId" = video."id"
    LEFT JOIN prior_valid_views AS prior_views ON prior_views."videoId" = video."id"
    LEFT JOIN prior_likes AS prior_likes ON prior_likes."videoId" = video."id"
    LEFT JOIN prior_comments AS prior_comments ON prior_comments."videoId" = video."id"
    WHERE COALESCE(views."activityCount", 0) > 0
      OR COALESCE(likes."activityCount", 0) > 0
      OR COALESCE(comments."activityCount", 0) > 0
    ORDER BY (
      (
        COALESCE(views."activityCount", 0) * ${TRENDING_WEIGHTS.view}
        + COALESCE(likes."activityCount", 0) * ${TRENDING_WEIGHTS.like}
        + COALESCE(comments."activityCount", 0) * ${TRENDING_WEIGHTS.comment}
      )
      * (1.0 + LN(
        1.0 + GREATEST(
          0,
          (
            COALESCE(views."activityCount", 0) * ${TRENDING_WEIGHTS.view}
            + COALESCE(likes."activityCount", 0) * ${TRENDING_WEIGHTS.like}
            + COALESCE(comments."activityCount", 0) * ${TRENDING_WEIGHTS.comment}
          )
          - (
            COALESCE(prior_views."activityCount", 0) * ${TRENDING_WEIGHTS.view}
            + COALESCE(prior_likes."activityCount", 0) * ${TRENDING_WEIGHTS.like}
            + COALESCE(prior_comments."activityCount", 0) * ${TRENDING_WEIGHTS.comment}
          )
        )::DOUBLE PRECISION
        / (
          10.0
          + COALESCE(prior_views."activityCount", 0) * ${TRENDING_WEIGHTS.view}
          + COALESCE(prior_likes."activityCount", 0) * ${TRENDING_WEIGHTS.like}
          + COALESCE(prior_comments."activityCount", 0) * ${TRENDING_WEIGHTS.comment}
        )
      ))
    ) DESC,
      COALESCE(video."publishedAt", video."createdAt") DESC,
      video."id" ASC
    LIMIT ${take}
    OFFSET ${skip}
  `;
}

function findTrendingVideos(query: TrendingPageQuery): Promise<TrendingVideo[]> {
  return prisma.$queryRaw<TrendingVideo[]>(buildTrendingQuery(query));
}

const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const forYouQuerySchema = pageQuerySchema.extend({
  aiRerank: z.enum(['true', 'false']).default('false'),
  consentToExternalProcessing: z.enum(['true', 'false']).default('false'),
});
const aiRerankResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('applied') }).strict(),
  z.object({
    status: z.literal('fallback'),
    reason: z.string().trim().min(1).max(64),
  }).strict(),
]);

const searchQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().min(1).max(100),
});

const trendingQuerySchema = pageQuerySchema.extend({
  window: z.enum(['24h', '7d']).default('7d'),
  category: z.string().trim().min(1).max(40).optional(),
});

function parsePageQuery(req: Request, res: Response) {
  const parsed = pageQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid pagination parameters' });
    return null;
  }
  return parsed.data;
}

export function createPublicVideosHandler(findVideos: FindVideos) {
  return async (req: Request, res: Response) => {
    const pagination = parsePageQuery(req, res);
    if (!pagination) return;
    const { page, limit } = pagination;
    const skip = (page - 1) * limit;

    try {
      const videos = await findVideos({
        where: publicDiscoveryVideoWhere,
        skip,
        take: limit,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        select: publicVideoSelect,
      });
      res.status(200).json(videos);
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Discover videos are temporarily unavailable because the database is unavailable.',
      );
    }
  };
}

export function createFeedRouter(
  findVideos: FindVideos = (query) => prisma.video.findMany(query),
  findChannels: FindChannels = (query) => prisma.channel.findMany(query),
  findRankedVideos: FindTrendingVideos = findTrendingVideos,
  findForYou: ForYouService = createForYouService(),
  authenticateOptional: express.RequestHandler = optionalAuthenticate,
  aiText: AiTextTaskService = aiRuntime.text,
  findRelated: RelatedVideosFinder = findRelatedVideos,
  loadActivity: (userId: string) => Promise<ViewerActivity> = loadViewerActivity,
) {
  const feedRouter = express.Router();

  feedRouter.get('/for-you', authenticateOptional, async (req: AuthRequest, res: Response) => {
    const parsed = forYouQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid For You pagination or AI consent parameters.' });
      return;
    }

    try {
      const { page, limit, aiRerank, consentToExternalProcessing } = parsed.data;
      const result = await findForYou({ userId: req.user?.id, page, limit });
      const { aiRerankContext, ...publicResult } = result;
      if (aiRerank !== 'true') {
        res.status(200).json(publicResult);
        return;
      }

      const fallback = (reason: string) => res.status(200).json({
        ...publicResult,
        aiRerank: aiRerankResponseSchema.parse({ status: 'fallback', reason }),
      });
      if (consentToExternalProcessing !== 'true') {
        fallback('consent_required');
        return;
      }
      if (!req.user?.id) {
        fallback('authentication_required');
        return;
      }
      if (
        !aiRerankContext
        || (!aiRerankContext.preferredCategories.length
          && !aiRerankContext.preferredTags.length
          && !aiRerankContext.subscribedChannelCount
          && !aiRerankContext.hasWatchHistory)
      ) {
        fallback('insufficient_signals');
        return;
      }
      const candidates = result.videos.slice(0, 12);
      if (candidates.length === 0) {
        fallback('no_candidates');
        return;
      }

      let aiResult;
      try {
        aiResult = await aiText.run(
          { userId: req.user.id, signal: AbortSignal.timeout(9000) },
          {
            task: 'personalized-recommendations',
            input: JSON.stringify({
              viewerInterests: {
                preferredCategories: aiRerankContext.preferredCategories,
                preferredTags: aiRerankContext.preferredTags,
                subscribedChannelCount: aiRerankContext.subscribedChannelCount,
                hasWatchHistory: aiRerankContext.hasWatchHistory,
              },
              candidates: candidates.map((video) => ({
                id: video.id,
                title: video.title.slice(0, 120),
                description: video.description?.slice(0, 80) ?? '',
                creator: video.channel.name.slice(0, 80),
              })),
            }),
            consentToExternalProcessing: true,
          },
        );
      } catch {
        console.error('[AI] For You reranking failed; serving existing recommendations.');
        fallback('provider_unavailable');
        return;
      }
      if (aiResult.status !== 'complete') {
        fallback(aiResult.reason);
        return;
      }

      let output: unknown;
      try {
        output = JSON.parse(aiResult.text);
      } catch {
        fallback('invalid_output');
        return;
      }
      const ranked = rankEligibleVideosByAiOrder(candidates, output);
      if (!ranked) {
        fallback('invalid_output');
        return;
      }
      res.status(200).json({
        ...publicResult,
        videos: [...ranked, ...publicResult.videos.slice(candidates.length)],
        aiRerank: aiRerankResponseSchema.parse({ status: 'applied' }),
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'For You recommendations are temporarily unavailable because the database is unavailable.',
      );
    }
  });

  feedRouter.get('/search', async (req: Request, res: Response) => {
    const parsed = searchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a search term of 1 to 100 characters and valid pagination.' });
      return;
    }

    const { q, page, limit } = parsed.data;
    const skip = (page - 1) * limit;
    try {
      const [videoMatches, channelMatches] = await Promise.all([
        findVideos({
          where: {
            ...publicDiscoveryVideoWhere,
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { channel: { name: { contains: q, mode: 'insensitive' } } },
              { channel: { handle: { contains: q, mode: 'insensitive' } } },
            ],
          },
          skip,
          take: limit + 1,
          orderBy: [{ viewsCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
          select: publicVideoSelect,
        }),
        findChannels({
          where: {
            user: { status: { notIn: ['RESTRICTED', 'SUSPENDED'] } },
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { handle: { contains: q, mode: 'insensitive' } },
            ],
          },
          skip,
          take: limit + 1,
          orderBy: [{ subscriberCount: 'desc' }, { name: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            name: true,
            handle: true,
            avatarUrl: true,
            isVerified: true,
            subscriberCount: true,
          },
        }),
      ]);

      res.status(200).json({
        videos: videoMatches.slice(0, limit),
        channels: channelMatches.slice(0, limit),
        pagination: {
          page,
          limit,
          hasMoreVideos: videoMatches.length > limit,
          hasMoreChannels: channelMatches.length > limit,
        },
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Search is temporarily unavailable because the database is unavailable.',
      );
    }
  });

  feedRouter.get('/trending', async (req: Request, res: Response) => {
    const parsed = trendingQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid trending window, category, or pagination parameters.' });
      return;
    }
    const { page, limit, window, category } = parsed.data;

    try {
      const now = new Date();
      const windowMs = window === '24h' ? TRENDING_WINDOW_MS.day : TRENDING_WINDOW_MS.week;
      const windowStart = new Date(now.getTime() - windowMs);
      const baselineStart = new Date(windowStart.getTime() - windowMs);
      const skip = (page - 1) * limit;
      const rankedVideos = await findRankedVideos({
        windowStart,
        baselineStart,
        endExclusive: now,
        category,
        take: limit + 1,
        skip,
      });
      const hasMore = rankedVideos.length > limit;
      const videos = rankedVideos.slice(0, limit);

      res.status(200).json({
        videos,
        pagination: { page, limit, hasMore },
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Trending videos are temporarily unavailable because the database is unavailable.',
      );
    }
  });

  feedRouter.get('/shorts', authenticateOptional, async (req: AuthRequest, res: Response) => {
    const parsed = pageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pagination parameters' });
      return;
    }
    const { page, limit } = parsed.data;
    const skip = (page - 1) * limit;
    try {
      const shortsSelect = {
        ...publicVideoSelect,
        variants: {
          where: { playlistUrl: { startsWith: 'https://' } },
          orderBy: { bitrate: 'asc' as const },
          select: {
            id: true,
            videoId: true,
            resolution: true,
            bitrate: true,
            playlistUrl: true,
          },
        },
      };
      if (req.user?.id) {
        const [candidates, activity] = await Promise.all([
          findVideos({
            where: publicShortDiscoveryVideoWhere,
            take: 500,
            orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
            select: {
              ...shortsSelect,
              channelId: true,
              category: true,
              tags: true,
            },
          }),
          loadActivity(req.user.id),
        ]);
        const ranked = rankForYouVideos(
          candidates as Parameters<typeof rankForYouVideos>[0],
          activity,
        ).map((candidate) => {
          const { category: _category, tags: _tags, channelId: _channelId, ...publicVideo } = candidate as typeof candidate & { category?: string; tags?: string[]; channelId?: string };
          return publicVideo;
        });
        const videos = ranked.slice(skip, skip + limit);
        res.status(200).json({
          videos,
          pagination: {
            page,
            limit,
            hasMore: skip + videos.length < ranked.length,
          },
        });
        return;
      }
      const matches = await findVideos({
        where: publicShortDiscoveryVideoWhere,
        skip,
        take: limit + 1,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        select: shortsSelect,
      });
      res.status(200).json({
        videos: matches.slice(0, limit),
        pagination: {
          page,
          limit,
          hasMore: matches.length > limit,
        },
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Shorts are temporarily unavailable because the database is unavailable.',
      );
    }
  });

  feedRouter.get('/related/:videoId', authenticateOptional, async (req: AuthRequest, res: Response) => {
    const parsedId = z.string().uuid().safeParse(req.params.videoId);
    if (!parsedId.success) {
      res.status(400).json({ error: 'Invalid video identifier' });
      return;
    }
    const parsedLimit = z.object({
      limit: z.coerce.number().int().min(1).max(24).default(12),
    }).safeParse(req.query);
    if (!parsedLimit.success) {
      res.status(400).json({ error: 'Invalid pagination parameters' });
      return;
    }
    try {
      const videos = await findRelated(parsedId.data, req.user?.id, parsedLimit.data.limit);
      if (!videos) {
        res.status(404).json({ error: 'Video not found or not available' });
        return;
      }
      res.status(200).json({ videos, sourceVideoId: parsedId.data });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Related videos are temporarily unavailable because the database is unavailable.',
      );
    }
  });

  return feedRouter;
}

export const feedRouter = createFeedRouter();
