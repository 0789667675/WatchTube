import express, { Request, Response } from 'express';
import { formatRateBasisPoints } from '../services/shortsMonetization';

export interface ShortsMonetizationSettingRecord {
  rateBasisPoints: number;
  updatedAt: Date;
  updatedById: string | null;
}

export interface ShortsMonetizationRateChangeRecord {
  id: string;
  actorId: string;
  previousRateBasisPoints: number;
  newRateBasisPoints: number;
  changedAt: Date;
}

export interface ShortsMonetizationAdminRepository {
  findSetting(): Promise<ShortsMonetizationSettingRecord | null>;
  listRateChanges(limit: number): Promise<ShortsMonetizationRateChangeRecord[]>;
  updateRate(input: {
    actorId: string;
    newRateBasisPoints: number;
  }): Promise<{
    setting: ShortsMonetizationSettingRecord;
    change: ShortsMonetizationRateChangeRecord | null;
  } | null>;
  onRateChanged?: (event: {
    actorId: string;
    actorRole: string;
    change: ShortsMonetizationRateChangeRecord;
    req: Request;
  }) => Promise<void> | void;
}

function serializeRateChange(change: ShortsMonetizationRateChangeRecord) {
  return {
    id: change.id,
    actorId: change.actorId,
    previousRatePercent: formatRateBasisPoints(change.previousRateBasisPoints),
    newRatePercent: formatRateBasisPoints(change.newRateBasisPoints),
    changedAt: change.changedAt.toISOString(),
  };
}

export function createShortsMonetizationAdminRouter(
  requireAdministratorMiddleware: express.RequestHandler,
  repository: ShortsMonetizationAdminRepository,
): express.Router {
  const router = express.Router();
  router.use(requireAdministratorMiddleware);

  router.get('/shorts-rate', async (_req: Request, res: Response) => {
    try {
      const [setting, history] = await Promise.all([
        repository.findSetting(),
        repository.listRateChanges(50),
      ]);
      if (!setting) {
        return res.status(503).json({ error: 'Shorts monetization settings are unavailable.' });
      }

      return res.status(200).json({
        ratePercent: '30.00',
        fixedOwnerPolicy: true,
        updatedAt: setting.updatedAt.toISOString(),
        updatedById: setting.updatedById,
        history: history.map(serializeRateChange),
      });
    } catch (error) {
      console.error('Failed to load Shorts monetization settings:', error);
      return res.status(503).json({ error: 'Shorts monetization settings are unavailable.' });
    }
  });

  router.put('/shorts-rate', async (_req: Request, res: Response) => {
    return res.status(409).json({
      error: 'The Shorts creator pool is fixed at 30.00%.',
      code: 'FIXED_SHORTS_REVENUE_POLICY',
    });
  });

  return router;
}
