import { apiClient } from './apiClient';

export interface UserNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  notifications: UserNotification[];
  total: number;
  unreadCount: number;
}

export interface NotificationPreferences {
  emailSecurityAlerts: boolean;
  emailFinancialTransfers: boolean;
  emailWtppUpdates: boolean;
  emailVideoProcessing: boolean;
  emailPlatformAnnouncements: boolean;
  inAppFinancialAlerts: boolean;
  inAppVideoProcessing: boolean;
  inAppPlatformAnnouncements: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseNotification(value: unknown): UserNotification | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || typeof value.type !== 'string') return null;
  if (typeof value.title !== 'string' || typeof value.message !== 'string') return null;
  if (typeof value.isRead !== 'boolean') return null;
  if (typeof value.createdAt !== 'string' && !(value.createdAt instanceof Date)) return null;
  return {
    id: value.id,
    type: value.type,
    title: value.title,
    message: value.message,
    isRead: value.isRead,
    readAt: typeof value.readAt === 'string' ? value.readAt : null,
    createdAt: value.createdAt instanceof Date ? value.createdAt.toISOString() : value.createdAt,
  };
}

function parsePage(value: unknown): NotificationPage {
  if (!isRecord(value) || !Array.isArray(value.notifications)) {
    throw new Error('The notification list response was invalid.');
  }
  const notifications = value.notifications.map(parseNotification);
  if (notifications.some((entry) => entry === null)) {
    throw new Error('The notification list contained an invalid entry.');
  }
  if (typeof value.total !== 'number' || typeof value.unreadCount !== 'number') {
    throw new Error('The notification list response was invalid.');
  }
  return { notifications: notifications as UserNotification[], total: value.total, unreadCount: value.unreadCount };
}

function parsePreferences(value: unknown): NotificationPreferences {
  if (!isRecord(value)) throw new Error('The notification preferences response was invalid.');
  const keys: Array<keyof NotificationPreferences> = [
    'emailSecurityAlerts', 'emailFinancialTransfers', 'emailWtppUpdates', 'emailVideoProcessing',
    'emailPlatformAnnouncements', 'inAppFinancialAlerts', 'inAppVideoProcessing',
    'inAppPlatformAnnouncements',
  ];
  const result = {} as NotificationPreferences;
  for (const key of keys) {
    if (typeof value[key] !== 'boolean') {
      throw new Error('The notification preferences response was invalid.');
    }
    result[key] = value[key] as boolean;
  }
  return result;
}

export const notificationsApi = {
  async list(options: { limit?: number; offset?: number; unreadOnly?: boolean } = {}) {
    const params = new URLSearchParams();
    if (options.limit !== undefined) params.set('limit', String(options.limit));
    if (options.offset !== undefined) params.set('offset', String(options.offset));
    if (options.unreadOnly) params.set('unreadOnly', 'true');
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const { data } = await apiClient.get<unknown>(`/api/v1/notifications${suffix}`);
    return parsePage(data);
  },
  async unreadCount() {
    const { data } = await apiClient.get<unknown>('/api/v1/notifications/unread-count');
    if (!isRecord(data) || typeof data.unreadCount !== 'number' || data.unreadCount < 0) {
      throw new Error('The notification count response was invalid.');
    }
    return data.unreadCount;
  },
  async markRead(id: string) {
    await apiClient.patch(`/api/v1/notifications/${encodeURIComponent(id)}/read`);
  },
  async markAllRead() {
    const { data } = await apiClient.post<unknown>('/api/v1/notifications/read-all');
    if (!isRecord(data) || typeof data.updatedCount !== 'number') {
      throw new Error('The notification update response was invalid.');
    }
    return data.updatedCount;
  },
  async getPreferences() {
    const { data } = await apiClient.get<unknown>('/api/v1/notifications/preferences');
    return parsePreferences(data);
  },
  async updatePreferences(patch: Partial<NotificationPreferences>) {
    const { data } = await apiClient.patch<unknown>('/api/v1/notifications/preferences', patch);
    return parsePreferences(data);
  },
};
