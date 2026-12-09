import { Router, type Response } from 'express';
import { createAiService, creatorAssistantRequestSchema, creatorAssistantResultSchema } from '@watchtube/ai';
import { authenticate, type AuthRequest } from '../middleware/auth';
import { db } from '@watchtube/database';
const service = createAiService(); // Disabled until an approved provider + durable governance store are injected.
export const aiRouter = Router();
aiRouter.get('/capabilities', (_req, res) => {
  res.json({ creatorAssistant: 'disabled', recommendations: 'deterministic', semanticSearch: 'planned', transcription: 'planned', moderation: 'human-review' });
});
aiRouter.post('/creator-assistant', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = creatorAssistantRequestSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Check the title, description, and consent fields.' }); return; }
  try {
    const channel = await db.channel.findFirst({ where: { userId: req.user!.id }, select: { id: true } });
    if (!channel) { res.status(403).json({ error: 'Create your channel before using creator assistance.' }); return; }
    const result = creatorAssistantResultSchema.parse(await service.suggestCreator({ userId: req.user!.id }, parsed.data));
    res.json(result);
  } catch { res.status(503).json({ error: 'Creator assistance is temporarily unavailable. Your content has not changed.' }); }
});
