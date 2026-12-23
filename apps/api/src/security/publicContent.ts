import type { Prisma } from '@watchtube/database';

export const publicVideoSelect = {
  id: true,
  isShort: true,
  title: true,
  description: true,
  thumbnailUrl: true,
  duration: true,
  viewsCount: true,
  createdAt: true,
  publishedAt: true,
  channel: {
    select: { name: true, handle: true, avatarUrl: true, isVerified: true },
  },
} satisfies Prisma.VideoSelect;

export function publicVideoAccessWhere(): Prisma.VideoWhereInput {
  return {
    status: 'PUBLISHED',
    publishedAt: { not: null },
    visibility: { in: ['PUBLIC', 'UNLISTED'] },
    copyrightReviewStatus: { not: 'BLOCKED' },
    variants: { some: { playlistUrl: { startsWith: 'https://' } } },
    copyrightClaims: {
      none: { status: { in: ['OPEN', 'UNDER_REVIEW', 'APPROVED_TAKEDOWN', 'DISPUTED'] } },
    },
    channel: { user: { status: { notIn: ['RESTRICTED', 'SUSPENDED'] } } },
  };
}

export const publicDiscoveryVideoWhere = {
  ...publicVideoAccessWhere(),
  visibility: 'PUBLIC',
  isShort: false,
} satisfies Prisma.VideoWhereInput;

export const publicShortDiscoveryVideoWhere = {
  ...publicVideoAccessWhere(),
  visibility: 'PUBLIC',
  isShort: true,
  duration: { gt: 0, lte: 180 },
} satisfies Prisma.VideoWhereInput;

export function publicVideoWhere(videoId: string): Prisma.VideoWhereInput {
  return {
    id: videoId,
    ...publicVideoAccessWhere(),
  };
}

export function publicTopLevelCommentsWhere(videoId: string): Prisma.CommentWhereInput {
  return {
    videoId,
    parentId: null,
    video: { is: publicVideoAccessWhere() },
  };
}

export function publicRepliesWhere(parentId: string): Prisma.CommentWhereInput {
  const videoAccess = publicVideoAccessWhere();
  return {
    parentId,
    video: { is: videoAccess },
    parent: { is: { video: { is: videoAccess } } },
  };
}
