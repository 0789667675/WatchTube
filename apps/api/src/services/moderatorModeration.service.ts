import { db as prisma } from '@watchtube/database';
import { recordAuditEvent } from './audit.service';
import { MODERATOR_AUDIT_ACTIONS } from './moderatorManagement.service';

export function canModeratorResolveReport(input: {
  moderatorId: string;
  role: string;
  userStatus: string;
  profileStatus: string;
  permissions: string[];
  assignedModeratorId: string | null;
  reportStatus: string;
}): boolean {
  return input.role === 'MODERATOR'
    && input.userStatus !== 'RESTRICTED'
    && input.userStatus !== 'SUSPENDED'
    && input.profileStatus === 'ACTIVE'
    && input.permissions.includes('moderation.reports.resolve')
    && input.assignedModeratorId === input.moderatorId
    && (input.reportStatus === 'OPEN' || input.reportStatus === 'UNDER_REVIEW');
}

export async function listAssignedModeratorReports(userId: string) {
  return prisma.report.findMany({
    where: {
      assignedModeratorId: userId,
      status: { in: ['OPEN', 'UNDER_REVIEW'] },
    },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      targetType: true,
      targetId: true,
      reason: true,
      details: true,
      status: true,
      createdAt: true,
    },
  });
}

export async function resolveAssignedModeratorReport(
  input: { userId: string; reportId: string; status: 'ACTION_TAKEN' | 'DISMISSED'; actorRole: string },
) {
  const resolvedAt = new Date();
  const report = await prisma.$transaction(async (tx) => {
    const profile = await tx.moderatorProfile.findUnique({
      where: { userId: input.userId },
      select: { status: true, permissions: true },
    });
    const user = await tx.user.findUnique({
      where: { id: input.userId },
      select: { role: true, status: true },
    });
    const assignedReport = await tx.report.findUnique({
      where: { id: input.reportId },
      select: { assignedModeratorId: true, status: true },
    });
    if (
      !profile
      || !user
      || !assignedReport
      || !canModeratorResolveReport({
        moderatorId: input.userId,
        role: user.role,
        userStatus: user.status,
        profileStatus: profile.status,
        permissions: profile.permissions,
        assignedModeratorId: assignedReport.assignedModeratorId,
        reportStatus: assignedReport.status,
      })
    ) {
      throw new Error('Moderator access is inactive or this action is not assigned.');
    }

    const updated = await tx.report.updateMany({
      where: {
        id: input.reportId,
        assignedModeratorId: input.userId,
        status: { in: ['OPEN', 'UNDER_REVIEW'] },
      },
      data: { status: input.status, resolvedAt },
    });
    if (updated.count !== 1) {
      throw new Error('This report is not assigned to you or is no longer available.');
    }
    return tx.report.findUnique({
      where: { id: input.reportId },
      select: {
        id: true,
        targetType: true,
        targetId: true,
        reason: true,
        status: true,
        resolvedAt: true,
      },
    });
  });
  if (!report) throw new Error('Moderated report could not be loaded.');

  await recordAuditEvent({
    actorId: input.userId,
    actorRole: input.actorRole,
    action: MODERATOR_AUDIT_ACTIONS.reportResolved,
    targetResource: 'REPORT',
    targetId: input.reportId,
    metadata: { status: input.status, targetType: report.targetType },
  });
  return report;
}

export async function escalateAssignedModeratorReport(input: {
  userId: string;
  reportId: string;
  note: string;
  actorRole: string;
}) {
  const note = input.note.trim();
  if (note.length < 5) throw new Error('An escalation note explaining the concern is required.');

  const approvalRequest = await prisma.$transaction(async (tx) => {
    const profile = await tx.moderatorProfile.findUnique({
      where: { userId: input.userId },
      select: { status: true, permissions: true },
    });
    const user = await tx.user.findUnique({
      where: { id: input.userId },
      select: { role: true, status: true },
    });
    const report = await tx.report.findUnique({
      where: { id: input.reportId },
      select: { assignedModeratorId: true, status: true, targetType: true, targetId: true, reason: true },
    });
    const allowed = profile
      && user
      && report
      && user.role === 'MODERATOR'
      && user.status !== 'RESTRICTED'
      && user.status !== 'SUSPENDED'
      && profile.status === 'ACTIVE'
      && profile.permissions.includes('moderation.reports.view')
      && report.assignedModeratorId === input.userId
      && (report.status === 'OPEN' || report.status === 'UNDER_REVIEW');
    if (!allowed || !report) {
      throw new Error('Moderator access is inactive or this report is not assigned to you.');
    }
    return tx.approvalRequest.create({
      data: {
        requesterId: input.userId,
        type: 'OTHER',
        title: 'Escalated moderation report',
        description: note,
        payload: {
          reportId: input.reportId,
          targetType: report.targetType,
          targetId: report.targetId,
          reason: report.reason,
        },
      },
      select: { id: true },
    });
  });

  await recordAuditEvent({
    actorId: input.userId,
    actorRole: input.actorRole,
    action: MODERATOR_AUDIT_ACTIONS.reportEscalated,
    targetResource: 'REPORT',
    targetId: input.reportId,
    metadata: { approvalRequestId: approvalRequest.id },
  });
  return { approvalRequestId: approvalRequest.id, reportId: input.reportId };
}

export async function listModeratorReportHistory(userId: string) {
  return prisma.report.findMany({
    where: {
      assignedModeratorId: userId,
      status: { in: ['ACTION_TAKEN', 'DISMISSED'] },
    },
    orderBy: { resolvedAt: 'desc' },
    take: 50,
    select: {
      id: true,
      targetType: true,
      targetId: true,
      reason: true,
      status: true,
      resolvedAt: true,
      createdAt: true,
    },
  });
}

export async function listModeratorAuditHistory(userId: string) {
  return prisma.adminAuditLog.findMany({
    where: {
      actorId: userId,
      targetResource: { in: ['REPORT', 'MODERATOR_ACCOUNT'] },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      action: true,
      targetResource: true,
      targetId: true,
      metadata: true,
      createdAt: true,
    },
  });
}
