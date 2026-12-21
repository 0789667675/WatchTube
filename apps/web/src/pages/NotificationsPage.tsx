import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { getApiErrorMessage } from '../api/apiClient';
import {
  notificationsApi,
  type NotificationPreferences,
  type UserNotification,
} from '../api/notificationsApi';

const PAGE_SIZE = 20;

const preferenceGroups: Array<{
  heading: string;
  description: string;
  items: Array<{ key: keyof NotificationPreferences; label: string; locked?: boolean }>;
}> = [
  {
    heading: 'In-app notifications',
    description: 'Shown in the WatchTube notification centre.',
    items: [
      { key: 'inAppFinancialAlerts', label: 'Payments, withdrawals and revenue' },
      { key: 'inAppVideoProcessing', label: 'Video processing and publication' },
      { key: 'inAppPlatformAnnouncements', label: 'Platform announcements' },
    ],
  },
  {
    heading: 'Email notifications',
    description: 'Sent only when email delivery is configured by the operator.',
    items: [
      { key: 'emailSecurityAlerts', label: 'Security alerts (always on)', locked: true },
      { key: 'emailFinancialTransfers', label: 'Payments and withdrawals' },
      { key: 'emailWtppUpdates', label: 'Partner programme updates' },
      { key: 'emailVideoProcessing', label: 'Video processing' },
      { key: 'emailPlatformAnnouncements', label: 'Platform announcements' },
    ],
  },
];

function formatTimestamp(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
}

function NotificationRow({ notification, onRead }: { notification: UserNotification; onRead: (id: string) => void }) {
  return (
    <li
      className={`rounded-card border p-4 transition ${
        notification.isRead
          ? 'border-border bg-surface-light dark:bg-surface-dark'
          : 'border-brand-primary/50 bg-brand-primary/5'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{notification.title}</p>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-text-secondary">{notification.message}</p>
          <p className="mt-2 text-xs text-text-muted">{formatTimestamp(notification.createdAt)}</p>
        </div>
        {!notification.isRead && (
          <button
            type="button"
            onClick={() => onRead(notification.id)}
            className="rounded-control border border-border px-3 py-1.5 text-xs font-semibold hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Mark read
          </button>
        )}
      </div>
    </li>
  );
}

export function NotificationsPage() {
  const { state } = useAuth();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [preferencesError, setPreferencesError] = useState('');
  const [savingPreference, setSavingPreference] = useState<keyof NotificationPreferences | null>(null);
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const result = await notificationsApi.list({
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        unreadOnly,
      });
      if (version !== requestVersion.current) return;
      setNotifications(result.notifications);
      setTotal(result.total);
      setUnreadCount(result.unreadCount);
    } catch (err) {
      if (version === requestVersion.current) {
        setError(getApiErrorMessage(err, 'Notifications could not be loaded.'));
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [page, unreadOnly]);

  useEffect(() => {
    if (state.status !== 'authenticated') return;
    void load();
  }, [load, state.status]);

  useEffect(() => {
    if (state.status !== 'authenticated') return;
    let active = true;
    notificationsApi.getPreferences()
      .then((value) => {
        if (active) {
          setPreferences(value);
          setPreferencesError('');
        }
      })
      .catch((err) => {
        if (active) setPreferencesError(getApiErrorMessage(err, 'Notification preferences could not be loaded.'));
      });
    return () => {
      active = false;
    };
  }, [state.status]);

  const markRead = async (id: string) => {
    setNotifications((current) => current.map((entry) => (
      entry.id === id ? { ...entry, isRead: true, readAt: new Date().toISOString() } : entry
    )));
    setUnreadCount((current) => Math.max(0, current - 1));
    try {
      await notificationsApi.markRead(id);
    } catch (err) {
      setError(getApiErrorMessage(err, 'The notification could not be marked as read.'));
      void load();
    }
  };

  const markAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((current) => current.map((entry) => ({ ...entry, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Notifications could not be marked as read.'));
      void load();
    }
  };

  const togglePreference = async (key: keyof NotificationPreferences) => {
    if (!preferences || savingPreference) return;
    const nextValue = !preferences[key];
    setPreferences({ ...preferences, [key]: nextValue });
    setSavingPreference(key);
    setPreferencesError('');
    try {
      const updated = await notificationsApi.updatePreferences({ [key]: nextValue });
      setPreferences(updated);
    } catch (err) {
      setPreferences(preferences);
      setPreferencesError(getApiErrorMessage(err, 'The preference could not be saved.'));
    } finally {
      setSavingPreference(null);
    }
  };

  if (state.status === 'loading') {
    return <p className="mx-auto max-w-3xl px-4 py-10 text-sm text-text-muted">Checking your sessionÃ¢â‚¬Â¦</p>;
  }
  if (state.status !== 'authenticated') {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <p className="mt-3 text-sm text-text-muted">Sign in to see your WatchTube notifications and preferences.</p>
        <Link to="/auth/login" className="mt-5 inline-flex rounded-control bg-brand-action px-5 py-2.5 font-semibold text-brand-foreground hover:bg-brand-action-hover">
          Sign in
        </Link>
      </section>
    );
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Bell className="h-6 w-6 text-brand-primary" aria-hidden="true" /> Notifications
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            {unreadCount > 0 ? `${unreadCount} unread` : 'You are up to date.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setPage(1); setUnreadOnly((value) => !value); }}
            aria-pressed={unreadOnly}
            className="min-h-10 rounded-control border border-border px-4 text-sm font-semibold hover:bg-surface-hover"
          >
            {unreadOnly ? 'Showing unread' : 'Show unread only'}
          </button>
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={unreadCount === 0}
            className="inline-flex min-h-10 items-center gap-2 rounded-control bg-brand-action px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-action-hover disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark all read
          </button>
        </div>
      </header>

      {error && <p role="alert" className="mt-4 rounded-control border border-status-warning/40 p-3 text-sm text-status-warning flex items-center justify-between gap-3">{error}<button type="button" onClick={() => void load()} className="min-h-10 rounded-control border border-border px-4 text-sm font-semibold hover:bg-surface-hover">Retry</button></p>}

      <div className="mt-6">
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading notificationsÃ¢â‚¬Â¦</p>
        ) : notifications.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-light p-8 text-center dark:bg-surface-dark">
            <p className="font-semibold">No notifications {unreadOnly ? 'unread' : 'yet'}</p>
            <p className="mt-1 text-sm text-text-muted">
              Payment, processing, moderation and platform updates appear here.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {notifications.map((notification) => (
              <NotificationRow key={notification.id} notification={notification} onRead={(id) => void markRead(id)} />
            ))}
          </ul>
        )}
      </div>

      {pageCount > 1 && (
        <nav aria-label="Notification pages" className="mt-5 flex items-center justify-between gap-3 text-sm">
          <button
            type="button"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1 || loading}
            className="min-h-10 rounded-control border border-border px-4 font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-text-muted">Page {page} of {pageCount}</span>
          <button
            type="button"
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            disabled={page >= pageCount || loading}
            className="min-h-10 rounded-control border border-border px-4 font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}

      <section className="mt-10" aria-labelledby="notification-preferences-heading">
        <h2 id="notification-preferences-heading" className="text-xl font-bold">Preferences</h2>
        <p className="mt-1 text-sm text-text-muted">
          Security alerts are always delivered. Other emails depend on the operator configuring a mail transport.
        </p>
        {preferencesError && <p role="alert" className="mt-3 text-sm text-status-warning flex items-center justify-between gap-3">{preferencesError}<button type="button" onClick={() => { let active = true; notificationsApi.getPreferences().then((value) => { if (active) { setPreferences(value); setPreferencesError(''); } }).catch((err) => { if (active) setPreferencesError(getApiErrorMessage(err, 'Notification preferences could not be loaded.')); }); return () => { active = false; }; }} className="min-h-10 rounded-control border border-border px-4 text-sm font-semibold hover:bg-surface-hover">Retry</button></p>}
        {preferences ? (
          <div className="mt-5 space-y-6">
            {preferenceGroups.map((group) => (
              <fieldset key={group.heading} className="rounded-card border border-border bg-surface-light p-5 dark:bg-surface-dark">
                <legend className="px-1 font-semibold">{group.heading}</legend>
                <p className="mt-1 text-sm text-text-muted">{group.description}</p>
                <div className="mt-4 space-y-3">
                  {group.items.map((item) => (
                    <label key={item.key} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
                      <span className="text-sm">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={preferences[item.key]}
                        disabled={item.locked || savingPreference === item.key}
                        onChange={() => void togglePreference(item.key)}
                        className="h-5 w-5 accent-brand-primary"
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        ) : !preferencesError ? (
          <p className="mt-3 text-sm text-text-muted">Loading preferencesÃ¢â‚¬Â¦</p>
        ) : null}
      </section>
    </section>
  );
}
