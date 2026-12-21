import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  Sparkles,
  Copy,
  Loader2,
  RefreshCw,
  Shield,
  CheckCircle,
  ExternalLink,
} from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/apiClient';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isStreaming?: boolean;
  metadata?: {
    source?: 'ai' | 'local' | 'verified' | 'unavailable';
    citations?: string[];
    suggestedActions?: string[];
  };
}

interface ChatCapabilities {
  enabled: boolean;
  configuredProvider: boolean;
  requiresConsent: boolean;
  messagesAreEphemeral: boolean;
  conversationPersistence?: string;
}

interface CapabilityResponse {
  chatAssistant: ChatCapabilities;
}

const CONSENT_COPY = 'I agree to send this conversation to WatchTube\'s operator-configured AI inference service. Messages are saved to your account so you can return to this conversation, and you can delete them at any time with Clear conversation.';

const MAX_HISTORY_LENGTH = 50;
const CHAT_REQUEST_TIMEOUT_MS = 9000;

export function WatchTubeAssistantPage() {
  const navigate = useNavigate();
  const [capability, setCapability] = useState<ChatCapabilities | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, pending]);

  useEffect(() => () => {
    if (requestTimeoutRef.current) clearTimeout(requestTimeoutRef.current);
    abortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<CapabilityResponse>('/api/v1/ai/capabilities', { signal: controller.signal })
      .then(({ data }) => setCapability(data.chatAssistant))
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setError(getApiErrorMessage(requestError, 'WatchTube AI availability could not be checked.'));
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!capability?.enabled) return;
    const controller = new AbortController();
    apiClient.get<{
      conversations?: Array<{
        id: string;
        messages?: Array<{ id: string; role: string; content: string; createdAt?: string }>;
      }>;
    }>('/api/v1/ai/chat/history', { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const latest = data.conversations?.[0];
        if (!latest?.messages?.length) return;
        setConversationId(latest.id);
        setMessages(latest.messages.map((message) => ({
          id: message.id,
          role: message.role === 'ASSISTANT' ? 'assistant' as const : 'user' as const,
          content: message.content,
          timestamp: message.createdAt ? new Date(message.createdAt) : new Date(),
          ...(message.role === 'ASSISTANT' ? { metadata: { source: 'ai' as const } } : {}),
        })));
        setShowSuggestions(false);
      })
      .catch(() => {
        // History is best-effort on load; sending surfaces persistence errors explicitly.
      });
    return () => controller.abort();
  }, [capability?.enabled]);

  const sendMessage = useCallback(async (content: string, isRetry = false, retryTargetId?: string) => {
    if (!content.trim() || (pending && !isRetry)) return;
    if (!capability?.enabled || !consent) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: content.trim(),
      timestamp: new Date(),
    };

    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isStreaming: true,
    };

    const previousMessages = isRetry && retryTargetId
      ? messages.filter((message) => message.id !== retryTargetId)
      : messages;
    if (isRetry && retryTargetId) {
      setMessages((prev) => [
        ...prev.filter((message) => message.id !== retryTargetId),
        assistantMessage,
      ]);
    } else {
      setMessages((prev) => [...prev.slice(-MAX_HISTORY_LENGTH + 1), userMessage, assistantMessage]);
    }
    setDraft('');
    setPending(true);
    setError('');
    setShowSuggestions(false);

    abortControllerRef.current = new AbortController();
    requestTimeoutRef.current = setTimeout(() => {
      abortControllerRef.current?.abort();
    }, CHAT_REQUEST_TIMEOUT_MS);

    try {
      const { data } = await apiClient.post<{
        status: 'complete';
        source: 'ai';
        text: string;
        conversationId?: string;
      }>('/api/v1/ai/chat', {
        messages: (isRetry ? previousMessages : [...previousMessages, userMessage])
          .filter((message) => message.content.trim())
          .slice(-8)
          .map(({ role, content: messageContent }) => ({ role, content: messageContent })),
        ...(conversationId ? { conversationId } : {}),
        consentToExternalProcessing: consent,
      }, { signal: abortControllerRef.current.signal });
      if (data.status !== 'complete' || data.source !== 'ai' || !data.text.trim()) {
        throw new Error('The assistant returned an invalid response.');
      }
      if (data.conversationId) setConversationId(data.conversationId);
      setMessages((prev) => {
        const completed = {
          ...assistantMessage,
          content: data.text,
          isStreaming: false,
          metadata: { source: 'ai' as const },
        };
        const exists = prev.some((message) => message.id === assistantMessage.id);
        return exists
          ? prev.map((message) => message.id === assistantMessage.id ? completed : message)
          : [...prev.slice(-MAX_HISTORY_LENGTH), completed];
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev.filter((message) => message.id !== assistantMessage.id),
        {
          ...assistantMessage,
          content: 'No response was generated. Please try again.',
          isStreaming: false,
          metadata: { source: 'unavailable' },
        },
      ]);
      if (abortControllerRef.current?.signal.aborted) {
        setError('Request timed out. Please try again.');
      } else {
        setError(getApiErrorMessage(err, 'WatchTube AI is unavailable. No response was generated.'));
      }
    } finally {
      if (requestTimeoutRef.current) clearTimeout(requestTimeoutRef.current);
      requestTimeoutRef.current = null;
      abortControllerRef.current = null;
      setPending(false);
    }
  }, [capability?.enabled, consent, messages, pending, conversationId]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() && capability?.enabled && consent) {
      sendMessage(draft);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit(event as unknown as FormEvent);
    }
  };

  const handleRetry = (messageId: string) => {
    const messageIndex = messages.findIndex((entry) => entry.id === messageId);
    const message = messages[messageIndex];
    if (message?.role === 'assistant') {
      const userMessage = messages[messageIndex - 1];
      if (userMessage) {
        sendMessage(userMessage.content, true, messageId);
      }
    }
  };

  const handleHumanSupport = useCallback(() => {
    const aiContext = {
      conversation: messages.filter((m) => m.content.trim()).slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) })),
      source: capability?.enabled ? 'ai' : 'local',
      transferredAt: new Date().toISOString(),
    };
    try {
      sessionStorage.setItem('watchtube_ai_support_context', JSON.stringify(aiContext));
    } catch {
      // sessionStorage unavailable; proceed without context transfer
    }
    navigate('/support');
  }, [messages, capability?.enabled, navigate]);

  const handleClearConversation = useCallback(async () => {
    try {
      await apiClient.delete('/api/v1/ai/chat/history');
    } catch (clearError) {
      setError(getApiErrorMessage(clearError, 'Saved conversation could not be deleted. Your messages are still shown.'));
      return;
    }
    setMessages([]);
    setConversationId(null);
    setError('');
    setShowSuggestions(true);
  }, []);

  const handleCopy = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      // Ignore copy errors
    }
  };

  const suggestedPrompts = [
    'How do recommendations work on WatchTube?',
    'What are Shorts and how do I watch them?',
    'How do I report inappropriate content?',
    'How can I support my favorite creators?',
    'What is the monetization review process?',
  ];

  return (
    <section className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
      <header className="border-b border-border pb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Sparkles className="h-6 w-6 text-brand-primary" aria-hidden="true" />
          WatchTube AI Assistant
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          Optional conversational help. It cannot access your account, watch history, or video contents and cannot take actions.
        </p>
        {capability && !capability.enabled && (
          <p role="status" className="mt-4 rounded-control border border-border p-3 text-sm text-text-muted">
            WatchTube AI is not currently configured. No message has been sent.
          </p>
        )}
        {capability?.enabled && (
          <p className="mt-3 text-xs text-text-muted">
            Messages are sent only after you opt in, are saved to your account so you can resume this conversation, and may be inaccurate.
          </p>
        )}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto py-5" aria-live="polite">
        {messages.length === 0 && showSuggestions && (
          <div className="space-y-3" role="status">
            <p className="text-center text-sm text-text-muted">
              Ask a general question. For video-specific information, use the video's available title, description, or captions directly; this assistant cannot inspect media.
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={pending || !capability?.enabled || !consent}
                  className="rounded-full border border-border bg-surface-subtle px-3 py-1.5 text-xs font-medium transition hover:bg-surface-hover hover:border-brand-dark disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <article
            key={message.id}
            className={`max-w-[90%] whitespace-pre-wrap rounded-card border border-border p-4 text-sm ${
              message.role === 'user'
                ? 'ml-auto bg-surface-subtle text-text-primary'
                : 'mr-auto bg-surface-light text-text-primary dark:bg-surface-dark'
            }`}
            aria-label={message.role === 'user' ? 'Your message' : 'WatchTube AI response'}
          >
            <p className="whitespace-pre-wrap">{message.content}</p>
            {message.isStreaming && (
              <span className="inline-flex items-center gap-1 text-xs opacity-60 animate-pulse">
                <Loader2 className="h-3 w-3 animate-spin" />
                Generating…
              </span>
            )}
            {message.role === 'assistant' && !message.isStreaming && (
              <div className="mt-2 flex items-center justify-end gap-2">
                {message.metadata?.source === 'verified' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-success/20 px-2 py-0.5 text-[10px] font-medium text-status-success">
                    <CheckCircle className="h-3 w-3" />
                    Verified fact
                  </span>
                )}
                {message.metadata?.source === 'local' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-text-muted/20 px-2 py-0.5 text-[10px] font-medium text-text-muted">
                    Local response
                  </span>
                )}
                {message.metadata?.source === 'ai' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/20 px-2 py-0.5 text-[10px] font-medium text-brand-primary">
                    <Sparkles className="h-3 w-3" />
                    AI generated
                  </span>
                )}
                {message.metadata?.source === 'unavailable' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-warning/20 px-2 py-0.5 text-[10px] font-medium text-status-warning">
                    <AlertCircle className="h-3 w-3" />
                    Unavailable
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(message.content)}
                  className="p-1 rounded hover:bg-white/10 dark:hover:bg-black/10 transition"
                  aria-label="Copy message"
                >
                  <Copy className="h-3.5 w-3.5 text-text-muted" />
                </button>
                {message.metadata?.suggestedActions?.length && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {message.metadata.suggestedActions.map((action, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(action)}
                        disabled={pending || !capability?.enabled || !consent}
                        className="rounded-full border border-border bg-transparent px-2 py-0.5 text-xs font-medium transition hover:bg-surface-hover disabled:opacity-50"
                      >
                        {action}
                      </button>
                    ))}
                  </div>
                )}
                {error && (
                  <button
                    type="button"
                    onClick={() => handleRetry(message.id)}
                    className="mt-2 inline-flex items-center gap-1 rounded-control border border-status-warning bg-transparent px-2 py-1 text-xs font-medium text-status-warning transition hover:bg-status-warning/10"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            )}
          </article>
        ))}

        {pending && <p role="status" className="text-center text-sm text-text-muted">Waiting for the configured AI service…</p>}
        <div ref={endRef} />
      </div>

      {(error || messages.some((m) => m.metadata?.source === 'unavailable')) && (
        <p role="alert" className="mb-3 rounded-control border border-status-warning bg-status-warning/10 p-3 text-sm text-status-warning">
          {error || 'The AI service returned an unavailable response. Please try again.'}
        </p>
      )}

      {capability?.enabled ? (
        <form onSubmit={handleSubmit} className="space-y-3 border-t border-border pt-4">
          <label className="flex items-start gap-2 text-xs text-text-muted">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span>{CONSENT_COPY}</span>
          </label>
          <div className="flex items-end gap-2">
            <label htmlFor="assistant-message" className="sr-only">Message WatchTube AI</label>
            <textarea
              id="assistant-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={2000}
              rows={2}
              disabled={pending}
              placeholder="Ask a general question"
              className="min-h-12 flex-1 resize-y rounded-control border border-border bg-surface-light p-3 text-sm text-text-primary placeholder:text-text-muted dark:bg-surface-dark"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={pending || !consent || !draft.trim()}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full bg-brand-action text-brand-foreground transition hover:bg-brand-action-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
            </button>
          </div>
          <div className="flex items-center justify-between">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => { void handleClearConversation(); }}
                className="text-xs font-medium text-text-muted underline underline-offset-2"
              >
                Clear conversation
              </button>
            )}
            <div className="flex items-center gap-2">
<button
  type="button"
  onClick={handleHumanSupport}
  className="inline-flex items-center gap-1.5 rounded-control border border-border px-3 text-sm font-medium transition hover:bg-surface-hover"
>
                <Shield className="h-4 w-4" />
                Human Support
              </button>
              <ExternalLink className="h-4 w-4 text-text-muted" />
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-3 border-t border-border pt-4">
          <p className="text-sm text-text-muted">
            You can still browse WatchTube. Visit <Link to="/search" className="text-brand-dark underline">Search</Link> to find videos and channels.
          </p>
          <button
            type="button"
            onClick={handleHumanSupport}
            className="inline-flex items-center gap-1.5 rounded-control border border-border px-3 text-sm font-medium transition hover:bg-surface-hover"
          >
            <Shield className="h-4 w-4" />
            Human Support
            <ExternalLink className="h-4 w-4 text-text-muted" />
          </button>
        </div>
      )}
    </section>
  );
}