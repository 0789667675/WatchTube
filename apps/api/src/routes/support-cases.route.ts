import express, { Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '@watchtube/database';
import { authenticate } from '../middleware/auth';
import { AuthRequest } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { getNotificationService } from '../services/notifications';
import { detectSupportAttachmentType, storeSupportAttachment, resolveSupportAttachmentUrl } from '../services/storage.service';
import {
  listSupportCases,
  getSupportCaseById,
  createSupportCase,
  createCreatorSupportCase,
  getCreatorSupportEligibility,
  acceptSupportCase,
  getSupportQueuePosition,
  assertSupportMessageAccess,
  sendSupportCaseMessage,
  assignSupportCase,
  updateSupportCaseStatus,
  escalateSupportCase,
  addCaseNote,
} from '../services/supportCase.service';

const router = express.Router();

const creatorCreateCaseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(4000),
  category: z.enum([
    'ONBOARDING', 'CHANNEL_ISSUE', 'STUDIO_SUPPORT', 'UPLOAD_ISSUE',
    'PROCESSING_FAILURE', 'METADATA_THUMBNAIL', 'SUBSCRIPTION_INQUIRY',
    'MONETIZATION_SUPPORT', 'USER_COMPLAINT', 'CONTENT_REPORT',
    'PAYOUT_STATUS', 'OTHER',
  ]).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  channelId: z.string().uuid().optional(),
  videoId: z.string().uuid().optional(),
  aiContext: z.object({
    source: z.string().max(64).optional(),
    transferredAt: z.string().max(64).optional(),
    conversation: z.array(z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string().max(2000),
    }).strict()).max(8).optional(),
  }).strict().optional(),
}).strict();

const supportMessageSchema = z.object({
  content: z.string().trim().max(4000).optional(),
}).strict();

async function notifySupportUser(input: {
  userId?: string | null;
  type: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  if (!input.userId) return;
  try {
    await getNotificationService().createNotification({
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      metadata: input.metadata,
    });
  } catch (error) {
    console.error('[Support] Notification delivery failed.', {
      type: input.type,
      name: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}

async function notifySuperAdmins(input: {
  type: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  excludeUserId?: string;
}): Promise<void> {
  try {
    const admins = await db.user.findMany({
      where: { role: 'SUPER_ADMIN', status: 'GOOD_STANDING' },
      select: { id: true },
      take: 20,
    });
    await Promise.all(admins
      .filter((admin) => admin.id !== input.excludeUserId)
      .map((admin) => notifySupportUser({ ...input, userId: admin.id })));
  } catch (error) {
    console.error('[Support] Super-admin notification lookup failed.', {
      name: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}

function validateAttachmentMagic(attachment: Express.Multer.File): boolean {
  return detectSupportAttachmentType(attachment.buffer) === attachment.mimetype;
}

const supportAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
    if (allowed.has(file.mimetype)) {
      callback(null, true);
    } else {
      (req as express.Request & { unsupportedSupportAttachment?: boolean }).unsupportedSupportAttachment = true;
      callback(null, false);
    }
  },
});

const parseSupportAttachment = (
  req: express.Request,
  res: Response,
  next: express.NextFunction,
) => {
  supportAttachmentUpload.single('attachment')(req, res, (error) => {
    if (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid support attachment.' });
      return;
    }
    if ((req as express.Request & { unsupportedSupportAttachment?: boolean }).unsupportedSupportAttachment) {
      res.status(400).json({ error: 'Unsupported support attachment type.' });
      return;
    }
    next();
  });
};

export const creatorSupportRouter = express.Router();

creatorSupportRouter.use(authenticate);

creatorSupportRouter.get('/eligibility', async (req: AuthRequest, res: Response) => {
  try {
    res.json(await getCreatorSupportEligibility(req.user!.id));
  } catch {
    res.status(503).json({ error: 'Support eligibility is temporarily unavailable.' });
  }
});

creatorSupportRouter.post('/cases', async (req: AuthRequest, res: Response) => {
  const parsed = creatorCreateCaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid support case parameters.' });
    return;
  }
  try {
    const created = await createCreatorSupportCase({
      ...parsed.data,
      aiContext: parsed.data.aiContext as Record<string, unknown> | undefined,
    }, {
      id: req.user!.id,
      role: req.user!.role,
    });
    await notifySuperAdmins({
      type: 'SUPPORT_CASE_CREATED',
      title: 'New creator support case',
      message: `Support case ${created.caseReference} is waiting in the queue.`,
      metadata: { caseId: created.id, caseReference: created.caseReference },
      excludeUserId: req.user!.id,
    });
    const queuePosition = await getSupportQueuePosition(created.id);
    res.status(201).json({ ...created, queuePosition });
  } catch (error) {
    res.status(403).json({ error: error instanceof Error ? error.message : 'Support is not available.' });
  }
});

creatorSupportRouter.get('/cases', async (req: AuthRequest, res: Response) => {
  const page = Math.min(100, Math.max(1, Number(req.query.page) || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
  try {
    const where = { creatorOrUserId: req.user!.id };
    const [cases, total] = await Promise.all([
      db.supportCase.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        include: {
          assignedAdmin: { select: { id: true, email: true } },
          _count: { select: { notes: true, activities: true } },
        },
      }),
      db.supportCase.count({ where }),
    ]);
    res.json({ cases, total, page, limit, totalPages: Math.ceil(total / limit) || 1 });
  } catch {
    res.status(503).json({ error: 'Support cases are temporarily unavailable.' });
  }
});

creatorSupportRouter.get('/cases/:id', async (req: AuthRequest, res: Response) => {
  try {
    const supportCase = await db.supportCase.findFirst({
      where: { id: req.params.id, creatorOrUserId: req.user!.id },
      include: {
        assignedAdmin: { select: { id: true, email: true } },
        notes: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, email: true, role: true } } },
        },
        activities: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: { id: true, email: true } } },
        },
      },
    });
    if (!supportCase) {
      res.status(404).json({ error: 'Support case not found.' });
      return;
    }
    const queuePosition = await getSupportQueuePosition(supportCase.id);
    const notes = await Promise.all(supportCase.notes.map(async (note) => ({
      ...note,
      attachmentUrl: note.attachmentUrl
        ? await resolveSupportAttachmentUrl(note.attachmentUrl)
        : null,
    })));
    res.json({
      case: { ...supportCase, queuePosition },
      notes,
      activities: supportCase.activities,
    });
  } catch {
    res.status(503).json({ error: 'Support case is temporarily unavailable.' });
  }
});

creatorSupportRouter.post('/cases/:id/messages', parseSupportAttachment, async (req: AuthRequest, res: Response) => {
  const attachment = (req as express.Request & { file?: Express.Multer.File }).file;
  const body = attachment
    ? { content: typeof req.body?.content === 'string' ? req.body.content : '' }
    : req.body;
  const parsed = supportMessageSchema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid support message or attachment.' });
    return;
  }
  if (!parsed.data.content?.trim() && !attachment) {
    res.status(400).json({ error: 'Message content or attachment is required.' });
    return;
  }
  try {
    const access = await assertSupportMessageAccess(
      req.params.id,
      { id: req.user!.id, role: req.user!.role },
    );
    if (attachment && !validateAttachmentMagic(attachment)) {
      res.status(400).json({ error: 'Attachment content does not match its declared type.' });
      return;
    }
    let attachmentMetadata:
      | { attachmentUrl: string; attachmentName: string; attachmentType: string; attachmentSize: number }
      | undefined;
    if (attachment) {
      const stored = await storeSupportAttachment({
        userId: req.user!.id,
        caseId: req.params.id,
        contentType: attachment.mimetype,
        fileName: attachment.originalname,
        bytes: attachment.buffer,
      });
      attachmentMetadata = {
        attachmentUrl: stored.storageKey,
        attachmentName: attachment.originalname.slice(0, 255),
        attachmentType: attachment.mimetype,
        attachmentSize: attachment.size,
      };
    }
    const note = await sendSupportCaseMessage(
      req.params.id,
      {
        content: parsed.data.content?.trim() || (attachment ? 'Attachment provided.' : ''),
        isInternal: false,
        ...attachmentMetadata,
      },
      { id: req.user!.id, role: req.user!.role },
    );
    await notifySupportUser({
      userId: access.assignedAdminId && access.assignedAdminId !== req.user!.id ? access.assignedAdminId : null,
      type: 'SUPPORT_MESSAGE_RECEIVED',
      title: 'New message on a support case',
      message: `A creator replied on support case ${access.caseReference}.`,
      metadata: { caseId: req.params.id, caseReference: access.caseReference },
    });
    const responseNote = attachmentMetadata
      ? {
          ...note,
          attachmentUrl: await resolveSupportAttachmentUrl(attachmentMetadata.attachmentUrl),
        }
      : note;
    res.status(201).json(responseNote);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Message could not be sent.' });
  }
});

// List support cases: requires creator_support.view
router.get('/', requirePermission('creator_support.view'), async (req: AuthRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 25;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const assignedAdminId = typeof req.query.assignedAdminId === 'string' ? req.query.assignedAdminId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const result = await listSupportCases({
      page,
      limit,
      status,
      priority,
      category,
      assignedAdminId,
      search,
    });

    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Internal error' });
  }
});

const createCaseSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(5),
  category: z.enum([
    'ONBOARDING',
    'CHANNEL_ISSUE',
    'STUDIO_SUPPORT',
    'UPLOAD_ISSUE',
    'PROCESSING_FAILURE',
    'METADATA_THUMBNAIL',
    'SUBSCRIPTION_INQUIRY',
    'MONETIZATION_SUPPORT',
    'USER_COMPLAINT',
    'CONTENT_REPORT',
    'PAYOUT_STATUS',
    'OTHER',
  ]).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  channelId: z.string().uuid().optional().nullable(),
  videoId: z.string().uuid().optional().nullable(),
  creatorOrUserId: z.string().uuid().optional().nullable(),
  reporterEmail: z.string().email().optional().nullable(),
  assignedAdminId: z.string().uuid().optional().nullable(),
  assignedPositionNumber: z.number().int().min(1).max(3).optional().nullable(),
});

// Create a support case: requires creator_support.manage
router.post('/', requirePermission('creator_support.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createCaseSchema.parse(req.body);
    const created = await createSupportCase(parsed, {
      id: req.user!.id,
      role: req.user!.role,
    });
    res.status(201).json(created);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid support case parameters.' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create case.' });
  }
});

// Get case details by ID: requires creator_support.view
router.get('/:id', requirePermission('creator_support.view'), async (req: AuthRequest, res: Response) => {
  try {
    const supportCase = await getSupportCaseById(req.params.id);
    if (!supportCase) {
      res.status(404).json({ error: 'Support case not found.' });
      return;
    }
    const notes = await Promise.all(supportCase.notes.map(async (note) => ({
      ...note,
      attachmentUrl: note.attachmentUrl
        ? await resolveSupportAttachmentUrl(note.attachmentUrl)
        : null,
    })));
    res.status(200).json({ ...supportCase, notes });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Internal error' });
  }
});

const assignSchema = z.object({
  assignedAdminId: z.string().uuid(),
  assignedPositionNumber: z.number().int().min(1).max(3).optional(),
});

// Assign or reassign case: requires creator_support.assign
router.post('/:id/assign', requirePermission('creator_support.assign'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = assignSchema.parse(req.body);
    const updated = await assignSupportCase(
      req.params.id,
      parsed,
      { id: req.user!.id, role: req.user!.role },
    );
    const assignedCreatorId = (updated as { creatorOrUserId?: string | null }).creatorOrUserId
      ?? (await db.supportCase.findUnique({
        where: { id: req.params.id },
        select: { creatorOrUserId: true },
      }).catch(() => null))?.creatorOrUserId;
    await notifySupportUser({
      userId: assignedCreatorId,
      type: 'SUPPORT_CASE_ASSIGNED',
      title: 'Your support request was assigned',
      message: `A support partner is now assigned to ${updated.caseReference}.`,
      metadata: { caseId: updated.id, caseReference: updated.caseReference },
    });
    await notifySupportUser({
      userId: updated.assignedAdminId && updated.assignedAdminId !== req.user!.id ? updated.assignedAdminId : null,
      type: 'SUPPORT_CASE_ASSIGNED',
      title: 'Support case assigned to you',
      message: `Support case ${updated.caseReference} was assigned to you.`,
      metadata: { caseId: updated.id, caseReference: updated.caseReference },
    });
    res.status(200).json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid assignment parameters.' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to assign case.' });
  }
});

router.post('/:id/accept', requirePermission('creator_support.assign'), async (req: AuthRequest, res: Response) => {
  try {
    const updated = await acceptSupportCase(req.params.id, {
      id: req.user!.id,
      role: req.user!.role,
    });
    const creatorId = (updated as any).creatorOrUserId as string | null;
    await notifySupportUser({
      userId: creatorId,
      type: 'SUPPORT_CASE_ACCEPTED',
      title: 'Your support request was accepted',
      message: `A WatchTube support partner is now handling ${updated.caseReference}.`,
      metadata: { caseId: updated.id, caseReference: updated.caseReference },
    });
    res.status(200).json(updated);
  } catch (error) {
    res.status(409).json({ error: error instanceof Error ? error.message : 'The support case could not be accepted.' });
  }
});

const statusSchema = z.object({
  status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_USER', 'ESCALATED', 'RESOLVED', 'CLOSED']),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  resolutionNotes: z.string().optional(),
});

// Update case status / resolve: requires creator_support.resolve
router.patch('/:id/status', requirePermission('creator_support.resolve'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = statusSchema.parse(req.body);
    const updated = await updateSupportCaseStatus(
      req.params.id,
      parsed,
      { id: req.user!.id, role: req.user!.role },
    );
    if (parsed.status === 'RESOLVED' || parsed.status === 'CLOSED') {
      await notifySupportUser({
        userId: (updated as { creatorOrUserId?: string | null }).creatorOrUserId,
        type: 'SUPPORT_CASE_RESOLVED',
        title: 'Your support request was resolved',
        message: `Support case ${updated.caseReference} was marked ${parsed.status === 'RESOLVED' ? 'resolved' : 'closed'}.`,
        metadata: { caseId: updated.id, caseReference: updated.caseReference, status: parsed.status },
      });
    }
    res.status(200).json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid status update parameters.' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to update case status.' });
  }
});

const escalateSchema = z.object({
  escalationReason: z.string().min(5),
});

// Escalate case to SUPER_ADMIN: requires creator_support.manage
router.post('/:id/escalate', requirePermission('creator_support.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = escalateSchema.parse(req.body);
    const updated = await escalateSupportCase(
      req.params.id,
      parsed,
      { id: req.user!.id, role: req.user!.role },
    );
    await notifySuperAdmins({
      type: 'SUPPORT_CASE_ESCALATED',
      title: 'Support case escalated to you',
      message: `Support case ${updated.caseReference} was escalated for founder review.`,
      metadata: { caseId: updated.id, caseReference: updated.caseReference },
      excludeUserId: req.user!.id,
    });
    res.status(200).json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Escalation reason must be at least 5 characters.' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to escalate case.' });
  }
});

const noteSchema = z.object({
  content: z.string().min(1),
  isInternal: z.boolean().optional(),
});

router.post('/:id/messages', requirePermission('creator_support.manage'), parseSupportAttachment, async (req: AuthRequest, res: Response) => {
  const attachment = (req as express.Request & { file?: Express.Multer.File }).file;
  const body = attachment
    ? { content: typeof req.body?.content === 'string' ? req.body.content : '' }
    : req.body;
  const parsed = supportMessageSchema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid support message or attachment.' });
    return;
  }
  if (!parsed.data.content?.trim() && !attachment) {
    res.status(400).json({ error: 'Message content or attachment is required.' });
    return;
  }
  try {
    const access = await assertSupportMessageAccess(
      req.params.id,
      { id: req.user!.id, role: req.user!.role },
    );
    if (attachment && !validateAttachmentMagic(attachment)) {
      res.status(400).json({ error: 'Attachment content does not match its declared type.' });
      return;
    }
    let attachmentMetadata:
      | { attachmentUrl: string; attachmentName: string; attachmentType: string; attachmentSize: number }
      | undefined;
    if (attachment) {
      const stored = await storeSupportAttachment({
        userId: req.user!.id,
        caseId: req.params.id,
        contentType: attachment.mimetype,
        fileName: attachment.originalname,
        bytes: attachment.buffer,
      });
      attachmentMetadata = {
        attachmentUrl: stored.storageKey,
        attachmentName: attachment.originalname.slice(0, 255),
        attachmentType: attachment.mimetype,
        attachmentSize: attachment.size,
      };
    }
    const note = await sendSupportCaseMessage(
      req.params.id,
      {
        content: parsed.data.content?.trim() || (attachment ? 'Attachment provided.' : ''),
        isInternal: false,
        ...attachmentMetadata,
      },
      { id: req.user!.id, role: req.user!.role },
    );
    await notifySupportUser({
      userId: access.creatorOrUserId,
      type: 'SUPPORT_MESSAGE_RECEIVED',
      title: 'New reply on your support case',
      message: `WatchTube support replied on case ${access.caseReference}.`,
      metadata: { caseId: req.params.id, caseReference: access.caseReference },
    });
    const responseNote = attachmentMetadata
      ? {
          ...note,
          attachmentUrl: await resolveSupportAttachmentUrl(attachmentMetadata.attachmentUrl),
        }
      : note;
    res.status(201).json(responseNote);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Message could not be sent.' });
  }
});

// Add note to case: requires creator_support.manage
router.post('/:id/notes', requirePermission('creator_support.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = noteSchema.parse(req.body);
    const note = await addCaseNote(
      req.params.id,
      parsed,
      { id: req.user!.id, role: req.user!.role },
    );
    if (parsed.isInternal === false) {
      const supportCase = await db.supportCase.findUnique({
        where: { id: req.params.id },
        select: { creatorOrUserId: true, caseReference: true },
      }).catch(() => null);
      await notifySupportUser({
        userId: supportCase?.creatorOrUserId,
        type: 'SUPPORT_MESSAGE_RECEIVED',
        title: 'New reply on your support case',
        message: `WatchTube support replied on case ${supportCase?.caseReference ?? ''}.`.trim(),
        metadata: { caseId: req.params.id, caseReference: supportCase?.caseReference },
      });
    }
    res.status(201).json(note);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Note content cannot be empty.' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to add note.' });
  }
});

export const supportCasesRouter = router;
