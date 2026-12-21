import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { notificationsApi } from '../../api/notificationsApi';

export function NotificationBell() {
  const { state } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (state.status !== 'authenticated') {
      setUnreadCount(0);
      return undefined;
    }
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = () => {
      notificationsApi.unreadCount()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => { /* The notification badge never blocks navigation. */ });
    };
    refresh();
    timer = setInterval(refresh, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [state.status]);

  if (state.status !== 'authenticated') return null;

  return (
    <Link
      to="/notifications"
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
      className="relative flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-brand-action px-1 text-[10px] font-bold leading-4 text-brand-foreground"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Link>
  );
}
