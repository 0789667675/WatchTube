import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { CheckCircle2, Home, Lock, LogOut, RefreshCw, Shield, Sparkles, X } from 'lucide-react';
import { apiClient } from '../../api/apiClient';
import { ApertureLogo } from '../../components/brand/ApertureLogo';
import { ThemeToggle } from '../../components/theme/ThemeToggle';

interface AssignedReport {
  id: string;
  targetType: 'VIDEO' | 'COMMENT' | 'CHANNEL';
  targetId: string;
  reason: string;
  details: string | null;
  status: 'OPEN' | 'UNDER_REVIEW';
  createdAt: string;
}

interface ModerationAssistance {
  reason: string;
  confidence: number | null;
  evidence: Array<{ reference: string }>;
  uncertainty: string;
  requiresHumanReview: true;
  enforcement: 'none';
  reviewStatus: 'pending';
  promptVersion: string;
  source: 'ai' | 'local-rules';
  aiFallbackReason?: string;
}

interface ModeratorNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

interface ModerationHistoryEntry {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: 'ACTION_TAKEN' | 'DISMISSED';
  resolvedAt: string | null;
  createdAt: string;
}

interface ModeratorAuditEntry {
  id: string;
  action: string;
  targetResource: string;
  targetId: string;
  createdAt: string;
}

export const ModeratorPortal: React.FC = () => {
  const { state, logout } = useAuth();
  const user = state.status === 'authenticated' ? state.user : null;
  const [reports, setReports] = useState<AssignedReport[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [assistance, setAssistance] = useState<Record<string, ModerationAssistance | 'loading'>>({});
  const [externalAiConsent, setExternalAiConsent] = useState<Record<string, boolean>>({});
  const [notifications, setNotifications] = useState<ModeratorNotification[]>([]);
  const [notificationsError, setNotificationsError] = useState('');
  const [historyReports, setHistoryReports] = useState<ModerationHistoryEntry[]>([]);
  const [auditEntries, setAuditEntries] = useState<ModeratorAuditEntry[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [escalateNotes, setEscalateNotes] = useState<Record<string, string>>({});
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const canViewReports = user?.permissions?.includes('moderation.reports.view') ?? false;
  const canResolveReports = user?.permissions?.includes('moderation.reports.resolve') ?? false;

  const loadReports = useCallback(async () => {
    if (!canViewReports) return;
    setIsLoading(true);
    setError('');
    try {
      const response = await apiClient.get<AssignedReport[]>('/api/v1/admin/moderation/reports');
      setReports(response.data);
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || 'Unable to load reports assigned to your queue.');
    } finally {
      setIsLoading(false);
    }
  }, [canViewReports]);

  useEffect(() => {
    void loadReports();
  }, [loadReports, refreshKey]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiClient.get<{ notifications: ModeratorNotification[] }>('/api/v1/notifications')
      .then(({ data }) => { if (!cancelled) setNotifications(data.notifications ?? []); })
      .catch(() => { if (!cancelled) setNotificationsError('Notifications could not be loaded.'); });
    return () => { cancelled = true; };
  }, [user, refreshKey]);

  useEffect(() => {
    if (!canViewReports) return;
    let cancelled = false;
    apiClient.get<{ reports: ModerationHistoryEntry[]; audit: ModeratorAuditEntry[] }>('/api/v1/admin/moderation/history')
      .then(({ data }) => {
        if (cancelled) return;
        setHistoryReports(data.reports ?? []);
        setAuditEntries(data.audit ?? []);
      })
      .catch(() => { if (!cancelled) setHistoryError('Review history could not be loaded.'); });
    return () => { cancelled = true; };
  }, [canViewReports, refreshKey]);

  const markNotificationsRead = async () => {
    try {
      await apiClient.post('/api/v1/notifications/read-all');
      setNotifications((current) => current.map((entry) => ({ ...entry, readAt: entry.readAt ?? new Date().toISOString() })));
    } catch {
      setNotificationsError('Notifications could not be marked as read.');
    }
  };

  const escalateReport = async (reportId: string) => {
    const note = (escalateNotes[reportId] ?? '').trim();
    if (note.length < 5) {
      setError('Write an escalation note of at least 5 characters explaining the concern.');
      return;
    }
    if (!window.confirm('Escalate this report to the Founder for review? The report stays in your queue until it is reassigned or resolved.')) return;
    setEscalatingId(reportId);
    setError('');
    try {
      await apiClient.post(`/api/v1/admin/moderation/reports/${reportId}/escalate`, { note });
      setNotice('Report escalated. The Founder can review it in approval requests.');
      setEscalateNotes((current) => ({ ...current, [reportId]: '' }));
      setRefreshKey((key) => key + 1);
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || 'This report could not be escalated.');
    } finally {
      setEscalatingId(null);
    }
  };

  if (state.status === 'authenticated' && user?.role !== 'MODERATOR') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas-light p-6 text-text-primary dark:bg-canvas-obsidian">
        <section role="alert" className="max-w-md rounded-card border border-border bg-surface-light p-6 text-center dark:bg-surface-dark">
          <h1 className="text-lg font-bold">Moderator Access Restricted</h1>
          <p className="mt-2 text-sm text-text-muted">This portal is available only to active MODERATOR accounts.</p>
        </section>
      </main>
    );
  }

  const requestAssistance = async (report: AssignedReport, useAi: boolean) => {
    setAssistance((current) => ({ ...current, [report.id]: 'loading' }));
    try {
      const response = await apiClient.post<ModerationAssistance>('/api/v1/ai/moderation-assistance', {
        subjectId: report.id,
        targetType: report.targetType,
        reason: report.reason,
        details: report.details ?? undefined,
        consentToExternalProcessing: useAi,
      });
      setAssistance((current) => ({ ...current, [report.id]: response.data }));
    } catch (requestError: any) {
      setAssistance((current) => {
        const next = { ...current };
        delete next[report.id];
        return next;
      });
      setError(requestError.response?.data?.error || 'Moderation assistance is unavailable.');
    }
  };

  const resolveReport = async (reportId: string, status: 'ACTION_TAKEN' | 'DISMISSED') => {
    const confirmation = status === 'ACTION_TAKEN'
      ? 'Mark this report as action taken?'
      : 'Dismiss this report without further action?';
    if (!window.confirm(confirmation)) return;

    setError('');
    setNotice('');
    setPendingAction(reportId);
    try {
      await apiClient.patch(`/api/v1/admin/moderation/reports/${reportId}`, { status });
      setNotice(status === 'ACTION_TAKEN' ? 'Report marked as action taken.' : 'Report dismissed.');
      setRefreshKey((key) => key + 1);
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || 'Unable to update this assigned report.');
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light text-text-primary dark:bg-canvas-obsidian">
      <header className="sticky top-0 z-30 border-b border-border-light bg-surface-raised px-6 py-4 dark:border-border-dark">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" aria-label="WatchTube home" className="shrink-0">
              <ApertureLogo className="h-7 w-7 text-brand-primary" />
            </Link>
            <div>
              <h1 className="text-base font-bold">WatchTube Moderator Portal</h1>
              <p className="text-xs text-text-muted">Only assigned moderation responsibilities and reports are available here.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-control border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface-subtle"
            >
              <Home className="h-3.5 w-3.5" /> Home
            </Link>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-control border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-500/20 dark:text-red-300"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 p-6">
        <section className="rounded-card border border-border-light bg-surface-raised p-5 dark:border-border-dark">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-brand-primary" />
            <h2 className="font-semibold">Your moderation assignment</h2>
          </div>
          <p className="mt-2 text-sm">{user?.assignment || 'No assignment description is available.'}</p>
          <p className="mt-1 text-xs text-text-muted">
            Responsibilities: {user?.responsibilities?.join(', ') || 'None specified'}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Permissions: {user?.permissions?.join(', ') || 'No moderation permissions are assigned.'}
          </p>
        </section>

        {error && <div role="alert" className="flex items-center justify-between rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600">
          {error}
          <button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>}

        {notice && (
          <div role="status" className="flex items-center justify-between rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {notice}</span>
            <button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}><X className="h-4 w-4" /></button>
          </div>
        )}

        {canViewReports ? (
          <section className="space-y-4 rounded-card border border-border-light bg-surface-raised p-5 dark:border-border-dark">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Reports assigned to you</h2>
              <button
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={isLoading}
                className="inline-flex items-center gap-1 rounded border border-border px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
            {isLoading ? <p className="py-8 text-center text-sm text-text-muted">Loading assigned reports…</p>
              : reports.length === 0 ? <p className="py-8 text-center text-sm text-text-muted">There are no open reports assigned to your queue.</p>
                : reports.map((report) => (
                  <article key={report.id} className="space-y-2 border-t border-border-light py-4 dark:border-border-dark">
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong>{report.targetType} report · {report.reason}</strong>
                      <span className="text-xs text-text-muted">{new Date(report.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="break-all font-mono text-xs text-text-muted">Target: {report.targetId}</p>
                    {report.details && <p className="whitespace-pre-wrap text-sm">{report.details}</p>}
                    <div className="rounded border border-border-light p-3 dark:border-border-dark">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-2 text-xs font-semibold">
                          <Sparkles className="h-3.5 w-3.5 text-brand-primary" /> Assistance (advisory only)
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void requestAssistance(report, false)}
                            disabled={assistance[report.id] === 'loading'}
                            className="rounded border border-border px-2.5 py-1 text-xs hover:bg-surface-subtle disabled:opacity-50"
                          >
                            {assistance[report.id] === 'loading' ? 'Checking…' : 'Check local signals'}
                          </button>
                          <label className="inline-flex items-center gap-1.5 text-xs text-text-muted">
                            <input
                              type="checkbox"
                              checked={externalAiConsent[report.id] ?? false}
                              onChange={(event) => setExternalAiConsent((current) => ({
                                ...current,
                                [report.id]: event.target.checked,
                              }))}
                            />
                            Send report details to configured AI provider
                          </label>
                          <button
                            type="button"
                            onClick={() => void requestAssistance(report, true)}
                            disabled={assistance[report.id] === 'loading' || !externalAiConsent[report.id]}
                            className="rounded border border-border px-2.5 py-1 text-xs hover:bg-surface-subtle disabled:opacity-50"
                          >
                            Analyze with AI
                          </button>
                        </div>
                      </div>
                      {assistance[report.id] && assistance[report.id] !== 'loading' && (() => {
                        const item = assistance[report.id] as ModerationAssistance;
                        return (
                          <div className="mt-2 space-y-1 text-xs">
                            <p><span className="font-semibold">Source:</span> {item.source === 'ai' ? 'AI advisory' : 'Local rule signals'}</p>
                            <p><span className="font-semibold">Suggested reason:</span> {item.reason.replace('possible-', '')}</p>
                            <p>
                              <span className="font-semibold">Confidence:</span>{' '}
                              {item.confidence === null ? 'Unavailable' : `${Math.round(item.confidence * 100)}%`}
                              {item.source === 'ai' ? ' (uncalibrated model estimate, not proof)' : ' (heuristic, not proof)'}
                            </p>
                            <p><span className="font-semibold">Evidence refs:</span> {item.evidence.map((entry) => entry.reference).join(', ')}</p>
                            <p className="text-text-muted">{item.uncertainty}</p>
                            {item.aiFallbackReason && <p className="text-text-muted">AI unavailable ({item.aiFallbackReason}); local signals are shown.</p>}
                            <p className="text-text-muted">Human review required. No enforcement was applied automatically.</p>
                          </div>
                        );
                      })()}
                    </div>
                    {canResolveReports && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void resolveReport(report.id, 'ACTION_TAKEN')}
                          disabled={pendingAction !== null}
                          className="rounded bg-brand-action px-3 py-1.5 text-xs font-semibold text-brand-foreground disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {pendingAction === report.id ? 'Updating…' : 'Take action'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void resolveReport(report.id, 'DISMISSED')}
                          disabled={pendingAction !== null}
                          className="rounded border border-border px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Dismiss report
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="min-w-0 flex-1 text-xs font-medium text-text-muted">
                        Escalation note for the Founder
                        <input
                          value={escalateNotes[report.id] ?? ''}
                          onChange={(event) => setEscalateNotes((current) => ({ ...current, [report.id]: event.target.value }))}
                          maxLength={1000}
                          placeholder="Why does this need Founder review?"
                          className="mt-1 min-h-10 w-full rounded border border-border bg-surface-light px-3 py-2 text-sm text-text-primary dark:bg-surface-dark"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void escalateReport(report.id)}
                        disabled={escalatingId === report.id}
                        className="min-h-10 rounded border border-border px-3 py-1.5 text-xs font-semibold hover:bg-surface-subtle disabled:opacity-50"
                      >
                        {escalatingId === report.id ? 'Escalating…' : 'Escalate to Founder'}
                      </button>
                    </div>
                  </article>
                ))}
          </section>
        ) : (
          <section className="rounded-card border border-border-light bg-surface-raised p-6 text-center dark:border-border-dark">
            <Lock className="mx-auto h-6 w-6 text-text-muted" />
            <h2 className="mt-2 font-semibold">No report queue permission</h2>
            <p className="mt-1 text-sm text-text-muted">The Founder must assign report-view responsibility before reports appear here.</p>
          </section>
        )}

        <section className="space-y-3 rounded-card border border-border-light bg-surface-raised p-5 dark:border-border-dark" aria-label="Moderator notifications">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Notifications</h2>
            <button
              type="button"
              onClick={() => void markNotificationsRead()}
              disabled={notifications.length === 0}
              className="rounded border border-border px-3 py-1.5 text-xs disabled:opacity-50"
            >
              Mark all read
            </button>
          </div>
          {notificationsError && <p role="alert" className="text-sm text-red-600">{notificationsError}</p>}
          {notifications.length === 0 && !notificationsError ? (
            <p className="py-4 text-center text-sm text-text-muted">No notifications yet. Assignment and moderation updates will appear here.</p>
          ) : (
            <ul className="divide-y divide-border-light dark:divide-border-dark">
              {notifications.map((entry) => (
                <li key={entry.id} className="py-3">
                  <p className={entry.readAt ? 'text-sm font-medium' : 'text-sm font-bold'}>{entry.title}</p>
                  <p className="mt-0.5 text-sm text-text-muted">{entry.message}</p>
                  <p className="mt-0.5 text-xs text-text-muted">{new Date(entry.createdAt).toLocaleString()}{entry.readAt ? ' · Read' : ' · Unread'}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {canViewReports && (
          <section className="space-y-4 rounded-card border border-border-light bg-surface-raised p-5 dark:border-border-dark" aria-label="Moderation review history">
            <h2 className="font-semibold">Your review history</h2>
            {historyError && <p role="alert" className="text-sm text-red-600">{historyError}</p>}
            {historyReports.length === 0 ? (
              <p className="py-4 text-center text-sm text-text-muted">No resolved reports yet. Decisions you take will be listed here with their dates.</p>
            ) : (
              <ul className="divide-y divide-border-light dark:divide-border-dark">
                {historyReports.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <span><strong>{entry.targetType} report · {entry.reason}</strong> <span className="text-text-muted">({entry.status === 'ACTION_TAKEN' ? 'Action taken' : 'Dismissed'})</span></span>
                    <span className="text-xs text-text-muted">{entry.resolvedAt ? new Date(entry.resolvedAt).toLocaleString() : new Date(entry.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="pt-2 font-semibold">Your moderation audit activity</h3>
            {auditEntries.length === 0 ? (
              <p className="py-2 text-sm text-text-muted">No moderation audit entries yet.</p>
            ) : (
              <ul className="divide-y divide-border-light dark:divide-border-dark">
                {auditEntries.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="font-mono text-xs">{entry.action}</span>
                    <span className="text-xs text-text-muted">{new Date(entry.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
