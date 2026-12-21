import { db as prisma, Prisma } from '@watchtube/database';
import { recordAuditEvent } from './audit.service';

export interface CreateSupportCaseInput {
  title: string;
  description: string;
  category?: string;
  priority?: string;
  channelId?: string | null;
  videoId?: string | null;
  reporterEmail?: string | null;
  creatorOrUserId?: string | null;
  createdById?: string | null;
  assignedAdminId?: string | null;
  assignedPositionNumber?: number | null;
  aiContext?: Record<string, unknown>;
}

/**
 * Escalated, resolved, and closed cases are Founder-controlled. Partner ADMINs may add
 * context notes but cannot silently reassign or change the state of those cases.
 */
export function isCaseLockedForActor(status: string, role: string): boolean {
  return role !== 'SUPER_ADMIN' && ['ESCALATED', 'RESOLVED', 'CLOSED'].includes(status);
}

export function sanitizeAiContext(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const rawMessages = Array.isArray(record.conversation) ? record.conversation : [];
  const conversation = rawMessages.slice(-8).flatMap((message) => {
    if (!message || typeof message !== 'object') return [];
    const entry = message as Record<string, unknown>;
    const role = entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : null;
    const content = typeof entry.content === 'string' ? entry.content.slice(0, 2000) : '';
    return role && content ? [{ role, content }] : [];
  });
  const sanitized: Record<string, unknown> = { conversation };
  if (typeof record.source === 'string') sanitized.source = record.source.slice(0, 64);
  if (typeof record.transferredAt === 'string') sanitized.transferredAt = record.transferredAt.slice(0, 64);
  return sanitized;
}

async function validateAssignee(
  assignedAdminId: string,
  assignedPositionNumber?: number | null,
): Promise<number | null> {
  const assignee = await prisma.user.findUnique({
    where: { id: assignedAdminId },
    select: {
      id: true,
      role: true,
      status: true,
      adminPosition: { select: { positionNumber: true, status: true } },
    },
  });
  if (!assignee || (assignee.role !== 'ADMIN' && assignee.role !== 'SUPER_ADMIN')) {
    throw new Error('Assigned user must be an ADMIN or SUPER_ADMIN.');
  }
  if (assignee.status === 'SUSPENDED' || assignee.status === 'RESTRICTED') {
    throw new Error('Assigned user account is not active.');
  }
  if (assignee.role === 'ADMIN' && assignee.adminPosition?.status !== 'OCCUPIED') {
    throw new Error('Assigned partner ADMIN must have an active Admin position.');
  }
  const positionNumber = assignee.role === 'ADMIN'
    ? assignee.adminPosition?.positionNumber ?? null
    : null;
  if (
    assignedPositionNumber != null
    && assignee.role === 'ADMIN'
    && positionNumber !== assignedPositionNumber
  ) {
    throw new Error('Assigned position number does not match the selected partner account.');
  }
  return positionNumber;
}

export interface ListCasesOptions {
  status?: string;
  priority?: string;
  category?: string;
  assignedAdminId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface SupportEligibility {
  eligible: boolean;
  channelId?: string;
  reason?: string;
}

export async function getCreatorSupportEligibility(userId: string): Promise<SupportEligibility> {
  const channel = await prisma.channel.findFirst({
    where: {
      userId,
      isMonetized: true,
      user: { status: { notIn: ['RESTRICTED', 'SUSPENDED'] } },
    },
    select: { id: true },
  });
  if (!channel) {
    return {
      eligible: false,
      reason: 'Human support requires an active monetized channel. Monetization, advertising, and support eligibility are evaluated independently.',
    };
  }
  return { eligible: true, channelId: channel.id };
}

export async function createCreatorSupportCase(
  input: Omit<CreateSupportCaseInput, 'creatorOrUserId' | 'createdById' | 'assignedAdminId' | 'assignedPositionNumber'> & {
    aiContext?: Record<string, unknown>;
  },
  actor: { id: string; role: string },
) {
  const eligibility = await getCreatorSupportEligibility(actor.id);
  if (!eligibility.eligible) throw new Error(eligibility.reason || 'Creator support eligibility was not satisfied.');

  return createSupportCase({
    ...input,
    aiContext: sanitizeAiContext(input.aiContext) ?? undefined,
    channelId: input.channelId ?? eligibility.channelId,
    creatorOrUserId: actor.id,
  }, actor);
}

export async function acceptSupportCase(
  caseId: string,
  actor: { id: string; role: string },
) {
  const admin = await prisma.user.findUnique({
    where: { id: actor.id },
    select: {
      role: true,
      status: true,
      adminPosition: { select: { positionNumber: true, status: true } },
    },
  });
  const isSuperAdmin = actor.role === 'SUPER_ADMIN' && admin?.role === 'SUPER_ADMIN' && admin.status === 'GOOD_STANDING';
  const isPartnerAdmin = actor.role === 'ADMIN'
    && admin?.role === 'ADMIN'
    && admin.status === 'GOOD_STANDING'
    && admin.adminPosition?.status === 'OCCUPIED'
    && admin.adminPosition.positionNumber >= 1
    && admin.adminPosition.positionNumber <= 3;
  if (!admin || (!isSuperAdmin && !isPartnerAdmin)) {
    throw new Error('Only an active partner ADMIN position (1-3) or the SUPER_ADMIN may accept support cases.');
  }
  const positionNumber = isSuperAdmin ? null : admin.adminPosition!.positionNumber;

  const updated = await prisma.$transaction(async (tx) => {
    const accepted = await tx.supportCase.updateMany({
      where: { id: caseId, status: 'OPEN', assignedAdminId: null },
      data: {
        assignedAdminId: actor.id,
        assignedPositionNumber: positionNumber,
        status: 'ASSIGNED',
      },
    });
    if (accepted.count !== 1) {
      throw new Error('Support case is no longer available for acceptance.');
    }

    const current = await tx.supportCase.findUnique({
      where: { id: caseId },
      include: {
        assignedAdmin: { select: { id: true, email: true } },
        creatorOrUser: { select: { id: true, email: true } },
      },
    });
    if (!current) throw new Error('Support case not found.');

    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'ACCEPTED',
        details: positionNumber === null
          ? 'Case accepted by SUPER_ADMIN.'
          : `Case accepted by partner ADMIN position ${positionNumber}.`,
        previousValue: 'OPEN',
        newValue: 'ASSIGNED',
      },
    });
    return current;
  });

  await recordAuditEvent({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CASE_ACCEPTED',
    targetResource: 'SUPPORT_CASE',
    targetId: caseId,
    metadata: {
      assignedPositionNumber: positionNumber,
    },
  });
  return updated;
}

export async function getSupportQueuePosition(caseId: string): Promise<number | null> {
  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
    select: { id: true, status: true, priority: true, createdAt: true },
  });
  if (!current || current.status !== 'OPEN') return null;

  const rank: Record<string, number> = { URGENT: 4, HIGH: 3, NORMAL: 2, LOW: 1 };
  const queued = await prisma.supportCase.findMany({
    where: { status: 'OPEN' },
    select: { id: true, priority: true, createdAt: true },
  });
  queued.sort((left, right) => (
    (rank[right.priority] ?? 0) - (rank[left.priority] ?? 0)
    || left.createdAt.getTime() - right.createdAt.getTime()
    || left.id.localeCompare(right.id)
  ));
  const position = queued.findIndex((item) => item.id === caseId);
  return position >= 0 ? position + 1 : null;
}

export async function assertSupportMessageAccess(
  caseId: string,
  actor: { id: string; role: string },
): Promise<{ creatorOrUserId: string | null; assignedAdminId: string | null; status: string; caseReference: string }> {
  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
    select: {
      creatorOrUserId: true,
      assignedAdminId: true,
      status: true,
      caseReference: true,
    },
  });
  if (!current) throw new Error('Support case not found.');

  const isCreator = current.creatorOrUserId === actor.id;
  const isAssignedAdmin = current.assignedAdminId === actor.id;
  const isSuperAdmin = actor.role === 'SUPER_ADMIN';
  if (!isCreator && !isSuperAdmin && !(isAssignedAdmin && actor.role === 'ADMIN')) {
    throw new Error('You do not have access to this support conversation.');
  }
  if (current.status === 'CLOSED') throw new Error('Closed support cases must be reopened before messages can be sent.');
  return current;
}

export async function sendSupportCaseMessage(
  caseId: string,
  input: { content: string; isInternal?: boolean; attachmentUrl?: string; attachmentName?: string; attachmentType?: string; attachmentSize?: number },
  actor: { id: string; role: string },
) {
  if (!input.content.trim()) throw new Error('Message content cannot be empty.');
  if (input.content.length > 4000) throw new Error('Message content is too long.');

  await assertSupportMessageAccess(caseId, actor);

  return prisma.$transaction(async (tx) => {
    const note = await tx.supportCaseNote.create({
      data: {
        caseId,
        authorId: actor.id,
        content: input.content.trim(),
        isInternal: input.isInternal === true,
        attachmentUrl: input.attachmentUrl?.trim() || null,
        attachmentName: input.attachmentName?.trim() || null,
        attachmentType: input.attachmentType?.trim() || null,
        attachmentSize: input.attachmentSize,
      },
      include: { author: { select: { id: true, email: true, role: true } } },
    });
    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'MESSAGE_SENT',
        details: input.attachmentUrl ? 'Public conversation message with attachment sent.' : 'Public conversation message sent.',
      },
    });
    return note;
  });
}

/**
 * Generates an auditable, human-friendly case reference code.
 * Example: CASE-202611-1042
 */
export async function generateCaseReference(): Promise<string> {
  const date = new Date();
  const yearMonth = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `CASE-${yearMonth}-${randomSuffix}`;
}

export async function listSupportCases(options: ListCasesOptions = {}) {
  const {
    status,
    priority,
    category,
    assignedAdminId,
    search,
    page = 1,
    limit = 25,
  } = options;

  const skip = (Math.max(1, page) - 1) * Math.min(limit, 100);
  const take = Math.min(limit, 100);

  const where: any = {};
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (category) where.category = category;
  if (assignedAdminId) where.assignedAdminId = assignedAdminId;

  if (search?.trim()) {
    const q = search.trim();
    where.OR = [
      { caseReference: { contains: q, mode: 'insensitive' } },
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { reporterEmail: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [cases, total] = await Promise.all([
    prisma.supportCase.findMany({
      where,
      skip,
      take,
      orderBy: [
        { priority: 'desc' },
        { createdAt: 'desc' },
      ],
      include: {
        assignedAdmin: {
          select: { id: true, email: true },
        },
        creatorOrUser: {
          select: { id: true, email: true },
        },
        channel: {
          select: { id: true, name: true, handle: true },
        },
        video: {
          select: { id: true, title: true },
        },
        _count: {
          select: { notes: true, activities: true },
        },
      },
    }),
    prisma.supportCase.count({ where }),
  ]);

  return {
    cases,
    total,
    page,
    limit: take,
    totalPages: Math.ceil(total / take) || 1,
  };
}

export async function getSupportCaseById(id: string) {
  const supportCase = await prisma.supportCase.findUnique({
    where: { id },
    include: {
      assignedAdmin: {
        select: { id: true, email: true },
      },
      creatorOrUser: {
        select: { id: true, email: true },
      },
      channel: {
        select: { id: true, name: true, handle: true, avatarUrl: true },
      },
      video: {
        select: { id: true, title: true, status: true, thumbnailUrl: true },
      },
      notes: {
        orderBy: { createdAt: 'asc' },
        include: {
          author: {
            select: { id: true, email: true, role: true },
          },
        },
      },
      activities: {
        orderBy: { createdAt: 'asc' },
        include: {
          actor: {
            select: { id: true, email: true },
          },
        },
      },
    },
  });

  return supportCase;
}

export async function createSupportCase(input: CreateSupportCaseInput, actor: { id: string; role: string }) {
  if (!input.title?.trim() || !input.description?.trim()) {
    throw new Error('Title and description are required.');
  }

  const assignedPositionNumber = input.assignedAdminId
    ? await validateAssignee(input.assignedAdminId, input.assignedPositionNumber)
    : null;
  const sanitizedAiContext = sanitizeAiContext(input.aiContext) ?? undefined;

  let lastReferenceError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const caseReference = await generateCaseReference();
    try {
      const supportCase = await prisma.$transaction(async (tx) => {
        const created = await tx.supportCase.create({
          data: {
            caseReference,
            title: input.title.trim(),
            description: input.description.trim(),
            category: (input.category as any) || 'OTHER',
            priority: (input.priority as any) || 'NORMAL',
            status: input.assignedAdminId ? 'ASSIGNED' : 'OPEN',
            channelId: input.channelId ?? null,
            videoId: input.videoId ?? null,
            reporterEmail: input.reporterEmail?.trim() ?? null,
            creatorOrUserId: input.creatorOrUserId ?? null,
            createdById: actor.id,
            assignedAdminId: input.assignedAdminId ?? null,
            assignedPositionNumber,
            aiContext: sanitizedAiContext
              ? (sanitizedAiContext as unknown as Prisma.JsonObject)
              : undefined,
          },
          include: {
            assignedAdmin: { select: { id: true, email: true } },
            channel: { select: { id: true, name: true, handle: true } },
          },
        });

        await tx.supportCaseActivity.create({
          data: {
            caseId: created.id,
            actorId: actor.id,
            action: 'CREATED',
            details: `Case opened with priority ${created.priority} and category ${created.category}.`,
            newValue: created.status,
          },
        });

        return created;
      });

      await recordAuditEvent({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'CASE_CREATED',
        targetResource: 'SUPPORT_CASE',
        targetId: supportCase.id,
        metadata: {
          caseReference: supportCase.caseReference,
          category: supportCase.category,
          priority: supportCase.priority,
        },
      });

      return supportCase;
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      const target = (error as { meta?: { target?: unknown } } | null)?.meta?.target;
      const targetText = Array.isArray(target) ? target.join(',') : String(target ?? '');
      if (code !== 'P2002' || !targetText.includes('caseReference')) throw error;
      lastReferenceError = error;
    }
  }
  throw lastReferenceError instanceof Error
    ? lastReferenceError
    : new Error('Could not allocate a unique support case reference.');
}

export async function assignSupportCase(
  caseId: string,
  input: { assignedAdminId: string; assignedPositionNumber?: number },
  actor: { id: string; role: string },
) {
  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
    include: { assignedAdmin: true },
  });

  if (!current) {
    throw new Error('Support case not found.');
  }

  if (isCaseLockedForActor(current.status, actor.role)) {
    throw new Error('Only the SUPER_ADMIN can reassign an escalated, resolved, or closed case.');
  }

  const newAdmin = await prisma.user.findUnique({
    where: { id: input.assignedAdminId },
    select: {
      id: true,
      email: true,
      role: true,
      status: true,
      adminPosition: {
        select: { positionNumber: true, status: true },
      },
    },
  });

  if (!newAdmin || (newAdmin.role !== 'ADMIN' && newAdmin.role !== 'SUPER_ADMIN')) {
    throw new Error('Assigned user must be an ADMIN or SUPER_ADMIN.');
  }
  if (newAdmin.status === 'SUSPENDED' || newAdmin.status === 'RESTRICTED') {
    throw new Error('Assigned user account is not active.');
  }
  if (newAdmin.role === 'ADMIN' && newAdmin.adminPosition?.status !== 'OCCUPIED') {
    throw new Error('Assigned partner ADMIN must have an active Admin position.');
  }
  if (
    input.assignedPositionNumber
    && newAdmin.role === 'ADMIN'
    && newAdmin.adminPosition?.positionNumber !== input.assignedPositionNumber
  ) {
    throw new Error('Assigned position number does not match the selected partner account.');
  }

  const previousAdminEmail = current.assignedAdmin?.email || 'Unassigned';
  const newStatus = current.status === 'OPEN' ? 'ASSIGNED' : current.status;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.supportCase.update({
      where: { id: caseId },
      data: {
        assignedAdminId: input.assignedAdminId,
        assignedPositionNumber: input.assignedPositionNumber
          ?? (newAdmin.role === 'ADMIN' ? newAdmin.adminPosition?.positionNumber ?? null : null),
        status: newStatus,
      },
      include: {
        assignedAdmin: { select: { id: true, email: true } },
      },
    });

    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'ASSIGNED',
        details: `Reassigned from ${previousAdminEmail} to ${newAdmin.email}.`,
        previousValue: previousAdminEmail,
        newValue: newAdmin.email,
      },
    });

    return res;
  });

  await recordAuditEvent({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CASE_ASSIGNED',
    targetResource: 'SUPPORT_CASE',
    targetId: caseId,
    metadata: {
      caseReference: current.caseReference,
      previousAdmin: previousAdminEmail,
      assignedAdmin: newAdmin.email,
    },
  });

  return updated;
}

export async function updateSupportCaseStatus(
  caseId: string,
  input: { status: string; priority?: string; resolutionNotes?: string },
  actor: { id: string; role: string },
) {
  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
  });

  if (!current) {
    throw new Error('Support case not found.');
  }

  if (isCaseLockedForActor(current.status, actor.role)) {
    throw new Error('Only the SUPER_ADMIN can modify an escalated, resolved, or closed case.');
  }

  if (input.status === 'ESCALATED' && actor.role !== 'SUPER_ADMIN') {
    throw new Error('Use the case escalation endpoint so escalation reason and audit context are recorded.');
  }

  const isResolving = input.status === 'RESOLVED' || input.status === 'CLOSED';
  if (isResolving && !input.resolutionNotes?.trim() && !current.resolutionNotes) {
    throw new Error('Resolution notes are required when resolving or closing a support case.');
  }

  const updateData: any = {
    status: input.status,
  };

  if (input.priority) {
    updateData.priority = input.priority;
  }

  if (isResolving) {
    updateData.resolvedAt = new Date();
    updateData.resolvedById = actor.id;
    if (input.resolutionNotes?.trim()) {
      updateData.resolutionNotes = input.resolutionNotes.trim();
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.supportCase.update({
      where: { id: caseId },
      data: updateData,
      include: {
        assignedAdmin: { select: { id: true, email: true } },
      },
    });

    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'STATUS_CHANGED',
        details: `Status updated from ${current.status} to ${input.status}.${input.resolutionNotes ? ` Resolution: ${input.resolutionNotes}` : ''}`,
        previousValue: current.status,
        newValue: input.status,
      },
    });

    return res;
  });

  await recordAuditEvent({
    actorId: actor.id,
    actorRole: actor.role,
    action: isResolving ? 'CASE_RESOLVED' : 'CASE_STATUS_UPDATED',
    targetResource: 'SUPPORT_CASE',
    targetId: caseId,
    metadata: {
      caseReference: current.caseReference,
      previousStatus: current.status,
      newStatus: input.status,
      resolutionNotes: input.resolutionNotes,
    },
  });

  return updated;
}

export async function escalateSupportCase(
  caseId: string,
  input: { escalationReason: string },
  actor: { id: string; role: string },
) {
  if (!input.escalationReason?.trim()) {
    throw new Error('An escalation reason is required.');
  }

  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
  });

  if (!current) {
    throw new Error('Support case not found.');
  }

  if (current.status === 'RESOLVED' || current.status === 'CLOSED') {
    throw new Error('Resolved or closed cases must be reopened by the SUPER_ADMIN before escalation.');
  }
  if (current.status === 'ESCALATED') {
    throw new Error('This case has already been escalated to the SUPER_ADMIN.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.supportCase.update({
      where: { id: caseId },
      data: {
        status: 'ESCALATED',
        priority: 'URGENT',
        escalatedAt: new Date(),
        escalationReason: input.escalationReason.trim(),
      },
      include: {
        assignedAdmin: { select: { id: true, email: true } },
      },
    });

    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'ESCALATED',
        details: `Escalated to SUPER_ADMIN/Senior review: ${input.escalationReason.trim()}`,
        previousValue: current.status,
        newValue: 'ESCALATED',
      },
    });

    return res;
  });

  await recordAuditEvent({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'CASE_ESCALATED',
    targetResource: 'SUPPORT_CASE',
    targetId: caseId,
    metadata: {
      caseReference: current.caseReference,
      reason: input.escalationReason.trim(),
    },
  });

  return updated;
}

export async function addCaseNote(
  caseId: string,
  input: { content: string; isInternal?: boolean },
  actor: { id: string; role: string },
) {
  if (!input.content?.trim()) {
    throw new Error('Note content cannot be empty.');
  }

  const current = await prisma.supportCase.findUnique({
    where: { id: caseId },
    select: { status: true },
  });
  if (!current) throw new Error('Support case not found.');
  if (isCaseLockedForActor(current.status, actor.role)) {
    throw new Error('Only the SUPER_ADMIN can add notes to an escalated, resolved, or closed case.');
  }

  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.supportCaseNote.create({
      data: {
        caseId,
        authorId: actor.id,
        content: input.content.trim(),
        isInternal: input.isInternal !== false, // Default to true (internal staff note)
      },
      include: {
        author: { select: { id: true, email: true, role: true } },
      },
    });

    await tx.supportCaseActivity.create({
      data: {
        caseId,
        actorId: actor.id,
        action: 'NOTE_ADDED',
        details: created.isInternal ? 'Internal note added.' : 'Public response added.',
      },
    });

    return created;
  });

  return note;
}
