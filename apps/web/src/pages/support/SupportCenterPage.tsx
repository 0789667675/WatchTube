import axios from 'axios';
import { useEffect, useRef, useState, useCallback, type FormEvent } from 'react';import {
  Send,
  Loader2,
  MessageSquare,
  X,
  Copy,
  Paperclip,
  AlertCircle,
  Clock,
  User,
  Shield,
  ChevronUp,
  FileText,
  Image,
  ExternalLink,
} from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../../api/apiClient';

export interface SupportCase {
  id: string;
  caseReference: string;
  title: string;
  description: string;
  category: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'WAITING_FOR_USER' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
  channelId: string | null;
  videoId: string | null;
  assignedAdminId: string | null;
  assignedPositionNumber: number | null;
  creatorOrUserId: string | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  escalatedAt: string | null;
  escalationReason: string | null;
  createdAt: string;
  updatedAt: string;
  queuePosition: number | null;
  assignedAdmin?: { id: string; email: string } | null;
  channel?: { id: string; name: string; handle: string } | null;
  video?: { id: string; title: string } | null;
  _count?: { notes: number; activities: number };
}

export interface SupportCaseNote {
  id: string;
  caseId: string;
  authorId: string;
  content: string;
  isInternal: boolean;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentSize: number | null;
  createdAt: string;
  author?: { id: string; email: string; role: string };
}

export interface SupportCaseActivity {
  id: string;
  caseId: string;
  actorId: string;
  action: string;
  details: string | null;
  previousValue: string | null;
  newValue: string | null;
  createdAt: string;
  actor?: { id: string; email: string };
}

export interface EligibilityResult {
  eligible: boolean;
  channelId?: string;
  reason?: string;
}

interface SupportCenterPageProps {
  channelId?: string;
}

const POLL_INTERVAL_MS = 10000;
const MESSAGE_POLL_INTERVAL_MS = 3000;

export function SupportCenterPage({ channelId }: SupportCenterPageProps) {
  const [activeView, setActiveView] = useState<'list' | 'create' | 'detail'>('list');
  const [cases, setCases] = useState<SupportCase[]>([]);
  const [selectedCase, setSelectedCase] = useState<SupportCase | null>(null);
  const [notes, setNotes] = useState<SupportCaseNote[]>([]);
  const [activities, setActivities] = useState<SupportCaseActivity[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [pollInterval, setPollInterval] = useState<ReturnType<typeof setInterval> | null>(null);
  const [messagePollInterval, setMessagePollInterval] = useState<ReturnType<typeof setInterval> | null>(null);
  const [aiSupportContext, setAiSupportContext] = useState<Record<string, unknown> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [newCaseForm, setNewCaseForm] = useState({
    title: '',
    description: '',
    category: 'OTHER',
    priority: 'NORMAL' as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
    videoId: '',
  });
  const [messageInput, setMessageInput] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [showAttachmentPreview, setShowAttachmentPreview] = useState(false);

  const checkEligibility = useCallback(async () => {
    try {
      const { data } = await apiClient.get<EligibilityResult>('/api/v1/support/eligibility');
      setEligibility(data);
    } catch (err) {
      setEligibility({ eligible: false, reason: getApiErrorMessage(err, 'Unable to check eligibility.') });
    }
  }, []);

  const loadCases = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { data } = await apiClient.get<{ cases: SupportCase[] }>('/api/v1/support/cases');
      setCases(data.cases ?? []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load support cases.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    try {
      const { data } = await apiClient.get<{ case: SupportCase; notes: SupportCaseNote[]; activities: SupportCaseActivity[] }>(
        `/api/v1/support/cases/${caseId}`
      );
      setSelectedCase(data.case);
      setNotes(data.notes ?? []);
      setActivities(data.activities ?? []);
      setQueuePosition(data.case.queuePosition ?? null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load case details.'));
    }
  }, []);

  const startMessagePolling = useCallback((caseId: string) => {
    if (messagePollInterval) clearInterval(messagePollInterval);
    const interval = setInterval(() => {
      loadCaseDetail(caseId);
    }, MESSAGE_POLL_INTERVAL_MS);
    setMessagePollInterval(interval);
  }, [messagePollInterval, loadCaseDetail]);

  const stopMessagePolling = useCallback(() => {
    if (messagePollInterval) {
      clearInterval(messagePollInterval);
      setMessagePollInterval(null);
    }
  }, [messagePollInterval]);

  const startQueuePolling = useCallback(() => {
    if (pollInterval) clearInterval(pollInterval);
    const interval = setInterval(() => {
      if (selectedCase && selectedCase.status === 'OPEN') {
        loadCaseDetail(selectedCase.id);
      }
    }, POLL_INTERVAL_MS);
    setPollInterval(interval);
  }, [pollInterval, selectedCase, loadCaseDetail]);

  const stopQueuePolling = useCallback(() => {
    if (pollInterval) {
      clearInterval(pollInterval);
      setPollInterval(null);
    }
  }, [pollInterval]);

  useEffect(() => {
    checkEligibility();
    loadCases();
    try {
      const raw = sessionStorage.getItem('watchtube_ai_support_context');
      if (raw) {
        const parsed = JSON.parse(raw);
        setAiSupportContext(parsed);
        sessionStorage.removeItem('watchtube_ai_support_context');
        const conversation = Array.isArray(parsed?.conversation) ? parsed.conversation : [];
        const firstUserMessage = conversation.find(
          (entry: { role?: string; content?: unknown }) => entry?.role === 'user' && typeof entry.content === 'string',
        );
        const transcript = conversation
          .filter((entry: { content?: unknown }) => typeof entry?.content === 'string')
          .map((entry: { role?: string; content: string }) => `${entry.role === 'assistant' ? 'AI' : 'You'}: ${entry.content.slice(0, 2000)}`)
          .join('\n');
        if (transcript) {
          setNewCaseForm((prev) => ({
            ...prev,
            title: prev.title || (firstUserMessage?.content ? firstUserMessage.content.slice(0, 160) : prev.title),
            description: prev.description || `Continued from the WatchTube AI assistant:\n\n${transcript}`.slice(0, 4000),
          }));
        }
      }
    } catch {
      // Ignore malformed stored context
    }
    return () => {
      if (pollInterval) clearInterval(pollInterval);
      if (messagePollInterval) clearInterval(messagePollInterval);
    };
  }, [checkEligibility, loadCases, pollInterval, messagePollInterval]);

  useEffect(() => {
    if (activeView === 'detail' && selectedCase) {
      loadCaseDetail(selectedCase.id);
      startMessagePolling(selectedCase.id);
    } else {
      stopMessagePolling();
    }
    return () => stopMessagePolling();
  }, [activeView, selectedCase, loadCaseDetail, startMessagePolling, stopMessagePolling]);

  useEffect(() => {
    if (selectedCase?.status === 'OPEN') {
      startQueuePolling();
    } else {
      stopQueuePolling();
    }
    return () => stopQueuePolling();
  }, [selectedCase?.status, startQueuePolling, stopQueuePolling]);

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCaseForm.title.trim() || !newCaseForm.description.trim()) return;

    setIsCreating(true);
    setError(null);
    try {
      const { data } = await apiClient.post<SupportCase>('/api/v1/support/cases', {
        title: newCaseForm.title.trim(),
        description: newCaseForm.description.trim(),
        category: newCaseForm.category,
        priority: newCaseForm.priority,
        channelId,
        videoId: newCaseForm.videoId || undefined,
        aiContext: aiSupportContext,
      });
      setNewCaseForm({ title: '', description: '', category: 'OTHER', priority: 'NORMAL', videoId: '' });
      setSelectedCase(data);
      setActiveView('detail');
      await loadCases();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 403) {
        setError(err.response.data.error || 'You are not eligible for human support.');
      } else {
        setError(getApiErrorMessage(err, 'Failed to create support case.'));
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() && !attachment) return;
    if (!selectedCase) return;

    setIsSending(true);
    const content = messageInput.trim();
    const file = attachment;
    setMessageInput('');
    setAttachment(null);
    setShowAttachmentPreview(false);

    try {
      const formData = new FormData();
      formData.append('content', content);
      if (file) {
        formData.append('attachment', file);
      }

      const { data } = await apiClient.post<SupportCaseNote>(
        `/api/v1/support/cases/${selectedCase.id}/messages`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      setNotes((prev) => [...prev, data]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to send message.'));
    } finally {
      setIsSending(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      const maxSize = 10 * 1024 * 1024;
      if (!allowedTypes.includes(file.type)) {
        setError('Invalid file type. Allowed: JPEG, PNG, WebP, PDF');
        return;
      }
      if (file.size > maxSize) {
        setError('File too large. Maximum size: 10MB');
        return;
      }
      setAttachment(file);
      setShowAttachmentPreview(true);
    }
  };

  const getStatusBadge = (status: SupportCase['status']) => {
    const badges: Record<SupportCase['status'], { label: string; className: string }> = {
      OPEN: { label: 'Open', className: 'bg-blue-500/20 text-blue-400' },
      ASSIGNED: { label: 'Assigned', className: 'bg-purple-500/20 text-purple-400' },
      IN_PROGRESS: { label: 'In Progress', className: 'bg-yellow-500/20 text-yellow-400' },
      WAITING_FOR_USER: { label: 'Waiting for You', className: 'bg-orange-500/20 text-orange-400' },
      ESCALATED: { label: 'Escalated', className: 'bg-red-500/20 text-red-400' },
      RESOLVED: { label: 'Resolved', className: 'bg-green-500/20 text-green-400' },
      CLOSED: { label: 'Closed', className: 'bg-gray-500/20 text-gray-400' },
    };
    return badges[status] || { label: status, className: 'bg-gray-500/20 text-gray-400' };
  };

  const getPriorityBadge = (priority: SupportCase['priority']) => {
    const badges: Record<SupportCase['priority'], { label: string; className: string }> = {
      LOW: { label: 'Low', className: 'bg-gray-500/20 text-gray-400' },
      NORMAL: { label: 'Normal', className: 'bg-blue-500/20 text-blue-400' },
      HIGH: { label: 'High', className: 'bg-orange-500/20 text-orange-400' },
      URGENT: { label: 'Urgent', className: 'bg-red-500/20 text-red-400' },
    };
    return badges[priority];
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [notes]);

  if (activeView === 'list') {
    return (
      <div className="space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Support Center</h1>
            <p className="mt-1 text-sm text-text-muted">
              Manage your support requests and connect with WatchTube specialists.
            </p>
          </div>
          {eligibility?.eligible && (
            <button
              type="button"
              onClick={() => setActiveView('create')}
              className="min-h-11 rounded-control bg-brand-action px-4 font-semibold text-brand-foreground transition hover:bg-brand-action-hover"
            >
              Request Support
            </button>
          )}
        </header>

        {!eligibility?.eligible && (
          <div className="rounded-card border border-border/40 bg-status-warning/10 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-status-warning" />
              <div>
                <h3 className="font-semibold text-status-warning">Human support not available</h3>
                <p className="mt-1 text-sm text-text-muted">
                  {eligibility?.reason || 'Human support requires an active monetized channel in good standing.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-brand-primary" />
            <span className="sr-only">Loading cases…</span>
          </div>
        ) : error ? (
          <div className="rounded-card border border-border bg-surface-light p-6 text-center dark:bg-surface-dark">
            <p className="text-status-warning">{error}</p>
            <button
              type="button"
              onClick={loadCases}
              className="mt-3 min-h-11 rounded-control border border-border px-4 font-semibold text-text-primary hover:bg-surface-hover"
            >
              Try again
            </button>
          </div>
        ) : cases.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-light p-12 text-center dark:bg-surface-dark">
            <MessageSquare className="mx-auto h-12 w-12 text-text-muted" />
            <h3 className="mt-4 font-semibold">No support cases yet</h3>
            <p className="mt-2 text-sm text-text-muted">
              {eligibility?.eligible
                ? 'Your support requests will appear here.'
                : 'Create a monetized channel to access human support.'}
            </p>
            {eligibility?.eligible && (
              <button
                type="button"
                onClick={() => setActiveView('create')}
                className="mt-4 min-h-11 rounded-control bg-brand-action px-5 font-semibold text-brand-foreground transition hover:bg-brand-action-hover"
              >
                Create your first case
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {cases.map((supportCase) => (
              <button
                key={supportCase.id}
                type="button"
                onClick={() => { setSelectedCase(supportCase); setActiveView('detail'); }}
                className="w-full text-left rounded-card border border-border bg-surface-light p-4 transition hover:border-brand-dark hover:bg-surface-hover dark:bg-surface-dark"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium truncate">{supportCase.caseReference}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${getStatusBadge(supportCase.status).className}`}>
                        {getStatusBadge(supportCase.status).label}
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${getPriorityBadge(supportCase.priority).className}`}>
                        {getPriorityBadge(supportCase.priority).label}
                      </span>
                    </div>
                    <h3 className="mt-1 truncate text-sm font-semibold">{supportCase.title}</h3>
                    <p className="mt-1 line-clamp-2 text-sm text-text-muted">{supportCase.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-text-muted">
                      <span>{formatDate(supportCase.createdAt)}</span>
                      {supportCase.category !== 'OTHER' && (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5">{supportCase.category.replace(/_/g, ' ')}</span>
                      )}
                      {supportCase.assignedAdmin && (
                        <span className="flex items-center gap-1">
                          <Shield className="h-3 w-3" />
                          Assigned to position {supportCase.assignedPositionNumber}
                        </span>
                      )}
                    </div>
                  </div>
                  {supportCase.status === 'OPEN' && supportCase.queuePosition && (
                    <div className="shrink-0 text-right">
                      <div className="flex items-center gap-1 text-sm font-semibold text-brand-primary">
                        <Clock className="h-4 w-4" />
                        Queue: #{supportCase.queuePosition}
                      </div>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeView === 'create') {
    return (
      <div className="max-w-2xl">
        <header className="mb-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveView('list')}
            className="p-2 rounded-full hover:bg-surface-hover"
            aria-label="Back to cases"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Request Human Support</h1>
            <p className="mt-1 text-sm text-text-muted">
              Describe your issue and a WatchTube specialist will assist you.
            </p>
          </div>
        </header>

        {error && (
          <div className="mb-4 rounded-card border border-status-warning bg-status-warning/10 p-3 text-sm text-status-warning" role="alert">
            {error}
          </div>
        )}

        {aiSupportContext && (
          <p role="status" className="mb-4 rounded-card border border-border p-3 text-sm text-text-muted">
            Your AI conversation is attached to this request and prefilled above. Review and edit it before submitting — the support team can see the attached conversation.
          </p>
        )}

        <form onSubmit={handleCreateCase} className="space-y-4">
          <label className="block text-sm font-medium">
            Title
            <input
              required
              maxLength={160}
              value={newCaseForm.title}
              onChange={(e) => setNewCaseForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Brief summary of your issue"
              className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
            />
          </label>

          <label className="block text-sm font-medium">
            Description
            <textarea
              required
              maxLength={4000}
              rows={6}
              value={newCaseForm.description}
              onChange={(e) => setNewCaseForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Describe your issue in detail. Include steps to reproduce, expected behavior, and any error messages."
              className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Category
              <select
                value={newCaseForm.category}
                onChange={(e) => setNewCaseForm((prev) => ({ ...prev, category: e.target.value }))}
                className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
              >
                <option value="ONBOARDING">Onboarding</option>
                <option value="CHANNEL_ISSUE">Channel Issue</option>
                <option value="STUDIO_SUPPORT">Studio Support</option>
                <option value="UPLOAD_ISSUE">Upload Issue</option>
                <option value="PROCESSING_FAILURE">Processing Failure</option>
                <option value="METADATA_THUMBNAIL">Metadata / Thumbnail</option>
                <option value="SUBSCRIPTION_INQUIRY">Subscription Inquiry</option>
                <option value="MONETIZATION_SUPPORT">Monetization Support</option>
                <option value="USER_COMPLAINT">User Complaint</option>
                <option value="CONTENT_REPORT">Content Report</option>
                <option value="PAYOUT_STATUS">Payout Status</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Priority
              <select
                value={newCaseForm.priority}
                onChange={(e) => setNewCaseForm((prev) => ({ ...prev, priority: e.target.value as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' }))}
                className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
              >
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>
          </div>

          <label className="block text-sm font-medium">
            Related Video ID (optional)
            <input
              value={newCaseForm.videoId}
              onChange={(e) => setNewCaseForm((prev) => ({ ...prev, videoId: e.target.value }))}
              placeholder="Video UUID if this relates to a specific video"
              className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
            />
          </label>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => { setActiveView('list'); setNewCaseForm({ title: '', description: '', category: 'OTHER', priority: 'NORMAL', videoId: '' }); }}
              className="flex-1 min-h-11 rounded-control border border-border bg-transparent px-4 font-semibold text-text-primary transition hover:bg-surface-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !newCaseForm.title.trim() || !newCaseForm.description.trim()}
              className="flex-1 min-h-11 rounded-control bg-brand-action px-5 font-semibold text-brand-foreground transition hover:bg-brand-action-hover disabled:opacity-50"
            >
              {isCreating ? 'Submitting…' : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (activeView === 'detail' && selectedCase) {
    const statusBadge = getStatusBadge(selectedCase.status);
    const priorityBadge = getPriorityBadge(selectedCase.priority);
    const isResolved = ['RESOLVED', 'CLOSED'].includes(selectedCase.status);
    const canSendMessage = !isResolved;

    return (
      <div className="flex flex-col h-[calc(100vh-200px)] max-h-[calc(100vh-200px)]">
        <header className="flex items-start justify-between gap-4 border-b border-border p-4 bg-surface-light/50 dark:bg-surface-dark/50">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => { setActiveView('list'); setSelectedCase(null); }}
                className="p-2 rounded-full hover:bg-surface-hover"
                aria-label="Back to cases"
              >
                <ChevronUp className="h-5 w-5" />
              </button>
              <span className="font-mono text-sm font-semibold">{selectedCase.caseReference}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusBadge.className}`}>
                {statusBadge.label}
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityBadge.className}`}>
                {priorityBadge.label}
              </span>
            </div>
            <h2 className="mt-2 truncate text-lg font-semibold">{selectedCase.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-text-muted">
              <span>Created: {formatDate(selectedCase.createdAt)}</span>
              {selectedCase.category !== 'OTHER' && (
                <span className="rounded-full bg-surface-subtle px-2 py-0.5">{selectedCase.category.replace(/_/g, ' ')}</span>
              )}
              {selectedCase.assignedAdmin && (
                <span className="flex items-center gap-1">
                  <Shield className="h-3.5 w-3.5" />
                  Assigned to Partner Admin Position {selectedCase.assignedPositionNumber}
                </span>
              )}
              {selectedCase.status === 'OPEN' && queuePosition && (
                <span className="flex items-center gap-1 font-semibold text-brand-primary">
                  <Clock className="h-3.5 w-3.5" />
                  Queue position: #{queuePosition}
                </span>
              )}
            </div>
          </div>
          {selectedCase.status === 'ESCALATED' && (
            <div className="shrink-0 rounded-card border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-400">
              <div className="flex items-center gap-1">
                <AlertCircle className="h-4 w-4" />
                Escalated to senior review
              </div>
              {selectedCase.escalationReason && (
                <p className="mt-1">{selectedCase.escalationReason}</p>
              )}
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-4" role="log" aria-live="polite" aria-label="Support conversation">
          <div className="rounded-card border border-border bg-surface-light p-4 dark:bg-surface-dark">
            <h3 className="font-semibold">Your Request</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm text-text-secondary">{selectedCase.description}</p>
            {selectedCase.video && (
              <div className="mt-3 flex items-center gap-2 rounded border border-border bg-surface-subtle p-2">
                <FileText className="h-4 w-4 text-text-muted" />
                <span className="text-sm font-medium truncate">{selectedCase.video.title}</span>
                <span className="text-xs text-text-muted">({selectedCase.video.id.slice(0, 8)}…)</span>
              </div>
            )}
          </div>

          {notes.length === 0 && (
            <div className="text-center py-8 text-sm text-text-muted">
              {selectedCase.status === 'OPEN'
                ? 'Waiting for a support partner to accept your case…'
                : 'No messages yet. Start the conversation below.'}
            </div>
          )}

          {notes.map((note) => {
            const isCreator = note.author?.id === selectedCase.creatorOrUserId;
            return (
              <div
                key={note.id}
                className={`flex gap-3 ${isCreator ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                    isCreator ? 'bg-brand-action text-brand-foreground' : 'bg-surface-subtle text-brand-primary'
                  }`}
                  aria-hidden="true"
                >
                  {isCreator ? <User className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                </div>
                <div
                  className={`flex-1 min-w-0 max-w-[85%] ${
                    isCreator ? 'text-right' : 'text-left'
                  }`}
                >
                  <div
                    className={`inline-block max-w-full rounded-2xl p-3 ${
                      isCreator
                        ? 'bg-brand-action text-brand-foreground rounded-br-none'
                        : 'bg-surface-subtle text-text-primary rounded-bl-none'
                    }`}
                  >
                    {note.attachmentUrl && (
                      <div className="mb-2 flex items-center gap-2 rounded border border-border bg-surface-light p-2 dark:bg-surface-dark">
                        {note.attachmentType?.startsWith('image/') ? (
                          <Image className="h-4 w-4 text-text-muted" />
                        ) : (
                          <FileText className="h-4 w-4 text-text-muted" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{note.attachmentName}</p>
                          <p className="text-xs text-text-muted">
                            {note.attachmentType} • {(note.attachmentSize ?? 0) / 1024} KB
                          </p>
                        </div>
                        <a
                          href={note.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs font-medium text-brand-dark hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open
                        </a>
                      </div>
                    )}
                    <p className="whitespace-pre-wrap text-sm">{note.content}</p>
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-2">
                    <time className="text-[11px] text-text-muted">
                      {formatDate(note.createdAt)}
                    </time>
                    {isCreator && (
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(note.content)}
                        className="p-1 rounded hover:bg-white/10 dark:hover:bg-black/10 transition"
                        aria-label="Copy message"
                      >
                        <Copy className="h-3.5 w-3.5 text-text-muted" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {activities.map((activity) => (
            <div key={activity.id} className="text-center text-xs text-text-muted py-1">
              <span className="font-medium">{activity.actor?.email ?? 'System'}</span>
              {' '}{activity.action.toLowerCase().replace(/_/g, ' ')}
              {activity.details && <span> — {activity.details}</span>}
              <time className="ml-2">{formatDate(activity.createdAt)}</time>
            </div>
          ))}

          <div ref={messagesEndRef} />
        </div>

        {canSendMessage && (
          <form onSubmit={handleSendMessage} className="border-t border-border p-4 bg-surface-light/50 dark:bg-surface-dark/50">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => document.getElementById('support-attachment')?.click()}
                disabled={isSending}
                className="shrink-0 min-h-11 min-w-11 rounded-control border border-border bg-transparent px-3 transition hover:bg-surface-hover disabled:opacity-50"
                aria-label="Attach file"
              >
                <Paperclip className="h-5 w-5" />
              </button>
              <input
                type="file"
                id="support-attachment"
                onChange={handleFileSelect}
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
              />
              <textarea
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage(e as unknown as FormEvent);
                  }
                }}
                placeholder={selectedCase.status === 'OPEN' ? 'A support partner will join shortly…' : 'Type your message…'}
                rows={1}
                maxLength={4000}
                disabled={isSending || selectedCase.status === 'OPEN'}
                className="min-h-11 flex-1 rounded-control border border-border bg-surface-light p-3 text-text-primary placeholder:text-text-muted focus:border-focus focus:outline-none disabled:opacity-50 dark:bg-surface-dark resize-none"
                aria-label="Message"
              />
              <button
                type="submit"
                disabled={isSending || !messageInput.trim() || selectedCase.status === 'OPEN'}
                className="shrink-0 min-h-11 min-w-11 rounded-control bg-brand-action px-4 text-brand-foreground transition hover:bg-brand-action-hover disabled:opacity-50 disabled:cursor-not-allowed"
                aria-label="Send message"
              >
                {isSending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </button>
            </div>
            {showAttachmentPreview && attachment && (
              <div className="mt-2 flex items-center justify-between rounded border border-border bg-surface-light p-2 dark:bg-surface-dark">
                <div className="flex items-center gap-2">
                  {attachment.type.startsWith('image/') ? <Image className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  <span className="text-sm font-medium truncate max-w-[200px]">{attachment.name}</span>
                  <span className="text-xs text-text-muted">{(attachment.size / 1024).toFixed(1)} KB</span>
                </div>
                <button
                  type="button"
                  onClick={() => { setAttachment(null); setShowAttachmentPreview(false); }}
                  className="p-1 rounded hover:bg-white/10 dark:hover:bg-black/10 transition"
                  aria-label="Remove attachment"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <p className="mt-2 text-xs text-text-muted text-center">
              Attachments: JPEG, PNG, WebP, PDF (max 10MB).{' '}
              {selectedCase.status === 'OPEN' && 'Messages will be delivered once a support partner accepts the case.'}
            </p>
          </form>
        )}

        {isResolved && (
          <div className="border-t border-border p-4 bg-surface-light/50 dark:bg-surface-dark/50">
            {selectedCase.resolutionNotes && (
              <div className="rounded-card border border-border bg-surface-light p-4 dark:bg-surface-dark">
                <h3 className="font-semibold">Resolution</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-text-secondary">{selectedCase.resolutionNotes}</p>
              </div>
            )}
            <p className="mt-3 text-center text-sm text-text-muted">
              This case has been {selectedCase.status.toLowerCase()}.
              {selectedCase.resolvedAt && ` Resolved on ${formatDate(selectedCase.resolvedAt)}.`}
            </p>
          </div>
        )}
      </div>
    );
  }

  return null;
}