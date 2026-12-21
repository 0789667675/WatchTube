import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ClipboardCopy, Sparkles } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../../api/apiClient';
import { WatchTubeAssistantPage } from '../WatchTubeAssistantPage';
import type { CreatorAssistantResult } from '@watchtube/ai/contracts';

interface OwnedVideoOption {
  id: string;
  title: string;
  status: string;
}

interface ContentAnalysisResult {
  status: 'complete';
  source: 'ai';
  basedOn: 'creator-supplied-transcript';
  requiresReview: true;
  summary: string;
  topics: string[];
  chapters: Array<{ timestamp: string; title: string }>;
}

interface AiCapabilities {
  contentUnderstanding?: { enabled?: boolean };
}

function parseTags(value: string): string[] {
  return [...new Set(value.split(',').map((tag) => tag.trim()).filter(Boolean))].slice(0, 20);
}

export function AssistantPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<CreatorAssistantResult | null>(null);
  const [editedTitles, setEditedTitles] = useState<string[]>([]);
  const [editedDescription, setEditedDescription] = useState('');
  const [copied, setCopied] = useState('');
  const [contentUnderstandingEnabled, setContentUnderstandingEnabled] = useState<boolean | null>(null);
  const [ownedVideos, setOwnedVideos] = useState<OwnedVideoOption[]>([]);
  const [videosLoading, setVideosLoading] = useState(false);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [transcript, setTranscript] = useState('');
  const [transcriptConsent, setTranscriptConsent] = useState(false);
  const [analysisPending, setAnalysisPending] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisResult, setAnalysisResult] = useState<ContentAnalysisResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<AiCapabilities>('/api/v1/ai/capabilities', { signal: controller.signal })
      .then(({ data }) => setContentUnderstandingEnabled(data.contentUnderstanding?.enabled === true))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setAnalysisError(getApiErrorMessage(error, 'AI capability status could not be loaded.'));
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!contentUnderstandingEnabled) return;
    const controller = new AbortController();
    setVideosLoading(true);
    apiClient.get<{ videos: OwnedVideoOption[] }>('/api/v1/videos/mine?page=1&limit=50', { signal: controller.signal })
      .then(({ data }) => setOwnedVideos(data.videos))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAnalysisError(getApiErrorMessage(error, 'Your videos could not be loaded.'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setVideosLoading(false);
      });
    return () => controller.abort();
  }, [contentUnderstandingEnabled]);

  const suggestions = result?.status === 'suggestions' ? result.suggestions : null;
  const sourceLabel = useMemo(() => {
    if (!result || result.status !== 'suggestions') return '';
    return result.source === 'local'
      ? 'Local deterministic draft — no external AI provider was called'
      : 'AI-generated draft — review every line before use';
  }, [result]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage('');
    setResult(null);
    setSuggestions(null);
    try {
      const { data } = await apiClient.post<CreatorAssistantResult>('/api/v1/ai/creator-assistant', {
        title: title.trim(),
        description: description.trim(),
        tags: parseTags(tags),
        consentToExternalProcessing: consent,
      });
      setResult(data);
      if (data.status === 'unavailable') {
        setMessage('Suggestions are not available for this request. Your content has not changed.');
      } else {
        setEditedTitles(data.suggestions.titles);
        setEditedDescription(data.suggestions.description);
      }
    } catch (error) {
      setMessage(getApiErrorMessage(error, 'Creator assistance is unavailable.'));
    } finally {
      setPending(false);
    }
  }

  async function submitContentAnalysis(event: FormEvent) {
    event.preventDefault();
    setAnalysisPending(true);
    setAnalysisError('');
    setAnalysisResult(null);
    try {
      const { data } = await apiClient.post<ContentAnalysisResult>('/api/v1/ai/content-understanding', {
        videoId: selectedVideoId,
        transcript: transcript.trim(),
        consentToExternalProcessing: transcriptConsent,
      });
      setAnalysisResult(data);
    } catch (error) {
      setAnalysisError(getApiErrorMessage(error, 'Transcript analysis is temporarily unavailable.'));
    } finally {
      setAnalysisPending(false);
    }
  }

  function setSuggestions(value: { titles: string[]; description: string } | null) {
    setEditedTitles(value?.titles ?? []);
    setEditedDescription(value?.description ?? '');
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setMessage('Copying to the clipboard was blocked by the browser. Select the text and copy it manually.');
    }
  }

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Sparkles className="h-6 w-6 text-brand-primary" aria-hidden="true" /> AI Assistant
      </h1>
      <p className="mt-2 text-sm text-text-muted">
        Ask questions about uploads, titles, descriptions, tags, thumbnails, planning, analytics and monetization, or
        draft them with the creator tools below. The assistant only suggests — it never publishes or changes your
        channel, and consequential actions always need your confirmation in Studio itself.
      </p>

      <div className="mt-6">
        <WatchTubeAssistantPage />
      </div>

      <h2 className="mt-10 text-lg font-bold">Creator writing tools</h2>
      <p className="mt-2 text-sm text-text-muted">
        Draft editable titles, descriptions and tags. WatchTube can draft locally with deterministic rules, or use an
        approved configured provider if the operator has enabled one. Suggestions never publish or change your channel.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block text-sm font-medium">
          Current or working title
          <input
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
          />
        </label>
        <label className="block text-sm font-medium">
          Description
          <textarea
            maxLength={4000}
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
          />
        </label>
        <label className="block text-sm font-medium">
          Tags
          <input
            maxLength={600}
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="paper craft, tutorial, beginner"
            className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
          />
          <span className="mt-1 block text-xs font-normal text-text-muted">Comma-separated, up to 20 tags.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-4 w-4" />
          <span>
            Send this title, description and tags to an approved external AI provider when one is configured. Leave
            unchecked to use the local deterministic draft only. Do not include private information.
          </span>
        </label>
        <button
          disabled={pending || !title.trim()}
          className="min-h-11 rounded-control bg-brand-action px-5 font-semibold text-brand-foreground transition hover:bg-brand-action-hover disabled:opacity-50"
        >
          {pending ? 'Drafting…' : 'Draft suggestions'}
        </button>
      </form>

      {message && <p role="status" className="mt-4 rounded-control border border-border p-3 text-sm">{message}</p>}

      {suggestions && (
        <section className="mt-8 space-y-5" aria-labelledby="suggestion-heading">
          <div>
            <h2 id="suggestion-heading" className="text-lg font-bold">Draft suggestions — review required</h2>
            <p className={`mt-1 text-sm ${result?.status === 'suggestions' && result.source === 'local' ? 'text-text-muted' : 'text-brand-dark'}`}>
              {sourceLabel}
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="font-semibold">Title options</h3>
            {editedTitles.map((suggestion, index) => (
              <div key={index} className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-xs text-text-muted">
                  Option {index + 1}
                  <input
                    value={suggestion}
                    maxLength={160}
                    onChange={(event) => setEditedTitles((current) => current.map((value, position) => position === index ? event.target.value : value))}
                    className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-sm text-text-primary dark:bg-surface-dark"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void copy(`title-${index}`, suggestion)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 text-xs font-semibold hover:bg-surface-hover"
                >
                  {copied === `title-${index}` ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                  Copy
                </button>
              </div>
            ))}
          </div>

          <label className="block text-sm font-medium">
            Description draft
            <textarea
              value={editedDescription}
              maxLength={4000}
              rows={7}
              onChange={(event) => setEditedDescription(event.target.value)}
              className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copy('description', editedDescription)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border px-3 text-sm font-semibold hover:bg-surface-hover"
            >
              {copied === 'description' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />} Copy description
            </button>
            <button
              type="button"
              onClick={() => void copy('tags', suggestions.tags.join(', '))}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border px-3 text-sm font-semibold hover:bg-surface-hover"
            >
              {copied === 'tags' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />} Copy tags
            </button>
          </div>

          <div>
            <h3 className="font-semibold">Suggested tags</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestions.tags.length === 0
                ? <p className="text-sm text-text-muted">No tags were derived from the supplied text.</p>
                : suggestions.tags.map((tag) => (
                  <span key={tag} className="rounded-full border border-border px-3 py-1 text-xs">{tag}</span>
                ))}
            </div>
          </div>

          <div>
            <h3 className="font-semibold">Accessibility checklist</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-text-secondary">
              {suggestions.accessibilityNotes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          </div>

          <p className="text-sm text-text-muted">
            Copy the parts you want into the video editor. Nothing here is saved or published automatically.
          </p>
        </section>
      )}

      {contentUnderstandingEnabled === false && (
        <section className="mt-10 rounded-control border border-border p-4" aria-labelledby="transcript-analysis-heading">
          <h2 id="transcript-analysis-heading" className="font-semibold">Video transcript understanding</h2>
          <p className="mt-2 text-sm text-text-muted">
            This capability is not enabled by the operator. No transcript is sent or analyzed.
          </p>
        </section>
      )}

      {contentUnderstandingEnabled === null && analysisError && (
        <p role="alert" className="mt-10 text-sm text-red-600">{analysisError}</p>
      )}

      {contentUnderstandingEnabled && (
        <section className="mt-10 space-y-4 rounded-control border border-border p-4" aria-labelledby="transcript-analysis-heading">
          <div>
            <h2 id="transcript-analysis-heading" className="font-semibold">Understand a video transcript</h2>
            <p className="mt-2 text-sm text-text-muted">
              This analyzes only the transcript you provide; it does not process video or audio. Suggestions are not saved
              to the video. Review all claims and timestamps before using them.
            </p>
          </div>
          {analysisError && <p role="alert" className="text-sm text-red-600">{analysisError}</p>}
          {videosLoading && <p role="status" className="text-sm text-text-muted">Loading your videos…</p>}
          {!videosLoading && ownedVideos.length === 0 && !analysisError && (
            <p className="text-sm text-text-muted">No videos are available in your channel yet.</p>
          )}
          {ownedVideos.length > 0 && (
            <form onSubmit={submitContentAnalysis} className="space-y-4">
              <label className="block text-sm font-medium">
                Your video
                <select
                  required
                  value={selectedVideoId}
                  onChange={(event) => setSelectedVideoId(event.target.value)}
                  className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
                >
                  <option value="">Select one of your videos</option>
                  {ownedVideos.map((video) => (
                    <option key={video.id} value={video.id}>{video.title} ({video.status})</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium">
                Transcript
                <textarea
                  required
                  maxLength={16000}
                  rows={8}
                  value={transcript}
                  onChange={(event) => setTranscript(event.target.value)}
                  className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 text-text-primary dark:bg-surface-dark"
                />
                <span className="mt-1 block text-xs font-normal text-text-muted">Up to 16,000 characters. Timestamps are used only when present verbatim.</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={transcriptConsent}
                  onChange={(event) => setTranscriptConsent(event.target.checked)}
                  className="mt-1 h-4 w-4"
                />
                <span>
                  I consent to sending this transcript and the selected video title to the operator-approved AI provider
                  for analysis. Do not include private information.
                </span>
              </label>
              <button
                disabled={analysisPending || !selectedVideoId || !transcript.trim() || !transcriptConsent}
                className="min-h-11 rounded-control bg-brand-action px-5 font-semibold text-brand-foreground transition hover:bg-brand-action-hover disabled:opacity-50"
              >
                {analysisPending ? 'Analyzing transcript…' : 'Analyze transcript'}
              </button>
            </form>
          )}
          {analysisResult && (
            <div className="space-y-3 border-t border-border pt-4" aria-live="polite">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">AI draft — human review required</p>
              <div>
                <h3 className="font-semibold">Summary</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm">{analysisResult.summary}</p>
              </div>
              <div>
                <h3 className="font-semibold">Topics</h3>
                {analysisResult.topics.length > 0
                  ? <ul className="mt-1 list-disc pl-5 text-sm">{analysisResult.topics.map((topic) => <li key={topic}>{topic}</li>)}</ul>
                  : <p className="mt-1 text-sm text-text-muted">No topics were identified.</p>}
              </div>
              <div>
                <h3 className="font-semibold">Chapter suggestions</h3>
                {analysisResult.chapters.length > 0
                  ? <ul className="mt-1 list-disc pl-5 text-sm">{analysisResult.chapters.map((chapter) => <li key={`${chapter.timestamp}-${chapter.title}`}>{chapter.timestamp} — {chapter.title}</li>)}</ul>
                  : <p className="mt-1 text-sm text-text-muted">No source timestamps were found for chapter suggestions.</p>}
              </div>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
