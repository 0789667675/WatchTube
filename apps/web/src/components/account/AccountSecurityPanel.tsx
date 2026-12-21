import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClient, getApiErrorMessage } from '../../api/apiClient';
import { useAuth } from '../../auth/useAuth';

interface AccountSession {
  id: string;
  userAgent: string | null;
  lastUsedAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString();
}

export function AccountSecurityPanel() {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    setSessionError('');
    try {
      const response = await apiClient.get<{ sessions: AccountSession[] }>('/api/v1/auth/sessions');
      setSessions(response.data.sessions);
    } catch (error) {
      setSessionError(getApiErrorMessage(error, 'Active sessions could not be loaded.'));
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function revokeSession(sessionId: string, isCurrent: boolean) {
    setPendingSessionId(sessionId);
    setSessionError('');
    setNotice('');
    try {
      await apiClient.post(`/api/v1/auth/sessions/${sessionId}/revoke`);
      if (isCurrent) {
        await logout();
        window.location.assign('/auth/login');
        return;
      }
      setNotice('That session was revoked. The device will need to sign in again.');
      await loadSessions();
    } catch (error) {
      setSessionError(getApiErrorMessage(error, 'That session could not be revoked.'));
    } finally {
      setPendingSessionId(null);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError('');
    setNotice('');
    if (newPassword.length < 8) {
      setPasswordError('Use a new password of at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The new password confirmation does not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await apiClient.post('/api/v1/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      // The server revokes every session on password change, including this one.
      await logout().catch(() => undefined);
      window.location.assign('/auth/login');
    } catch (error) {
      setPasswordError(getApiErrorMessage(error, 'Your password could not be changed.'));
    } finally {
      setChangingPassword(false);
    }
  }

  return (
    <section className="mt-6 rounded-card border border-border bg-surface-light p-6 dark:bg-surface-dark" aria-labelledby="account-security-heading">
      <h2 id="account-security-heading" className="text-lg font-bold">Account security</h2>
      <p className="mt-2 text-sm text-text-muted">
        Review devices signed in to your account, revoke sessions you do not recognize, or change your password.
        Changing your password signs out every device.
      </p>

      {notice && <p role="status" className="mt-3 text-sm text-text-muted">{notice}</p>}
      {sessionError && <p role="alert" className="mt-3 text-sm text-status-warning">{sessionError}</p>}

      <h3 className="mt-5 text-sm font-semibold">Active sessions</h3>
      {loadingSessions ? (
        <p role="status" className="mt-2 text-sm text-text-muted">Loading active sessions…</p>
      ) : sessions.length === 0 ? (
        <div className="mt-2 flex items-center gap-2">
          <p className="text-sm text-text-muted">No active sessions are listed. If you are signed in here, refresh to try again.</p>
          <button
            type="button"
            onClick={() => void loadSessions()}
            className="min-h-10 rounded-control border border-border px-4 text-sm font-semibold hover:bg-surface-hover"
          >
            Retry
          </button>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border p-3">
              <span className="min-w-0 text-sm">
                <span className="block truncate font-medium">
                  {session.userAgent || 'Unknown device'}
                  {session.isCurrent && <span className="ml-2 text-xs font-semibold text-brand-dark">(this device)</span>}
                </span>
                <span className="mt-0.5 block text-xs text-text-muted">
                  Signed in {formatDate(session.createdAt)} · Last used {formatDate(session.lastUsedAt)} · Expires {formatDate(session.expiresAt)}
                </span>
              </span>
              <button
                type="button"
                disabled={pendingSessionId === session.id}
                onClick={() => void revokeSession(session.id, session.isCurrent)}
                className="min-h-10 shrink-0 rounded-control border border-border px-4 text-sm font-semibold hover:bg-surface-hover disabled:opacity-60"
              >
                {pendingSessionId === session.id ? 'Revoking…' : session.isCurrent ? 'Sign out here' : 'Revoke'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={changePassword} className="mt-6 space-y-3 border-t border-border pt-5">
        <h3 className="text-sm font-semibold">Change password</h3>
        {passwordError && <p role="alert" className="text-sm text-status-warning">{passwordError}</p>}
        <label className="block text-sm font-medium">
          Current password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark"
          />
        </label>
        <label className="block text-sm font-medium">
          New password
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark"
          />
        </label>
        <label className="block text-sm font-medium">
          Confirm new password
          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark"
          />
        </label>
        <button
          type="submit"
          disabled={changingPassword}
          className="min-h-11 rounded-control bg-brand-action px-5 py-2.5 font-semibold text-brand-foreground hover:bg-brand-action-hover disabled:opacity-60"
        >
          {changingPassword ? 'Changing…' : 'Change password and sign out everywhere'}
        </button>
      </form>
    </section>
  );
}
