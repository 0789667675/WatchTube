import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient, getApiErrorMessage } from '../api/apiClient';
import { VideoCard } from '../components/video/VideoCard';
import { EmptyState, ErrorState, LoadingState } from '../components/video/ViewerState';
import { SignInLink } from '../components/account/SignInLink';
import { useAuth } from '../auth/useAuth';
import type { ViewerVideo } from '../components/video/videoTypes';

interface ForYouResponse {
  videos: ViewerVideo[];
  pagination: {
    page: number;
    limit: number;
    hasMore: boolean;
  };
  strategy: 'personalized' | 'discovery';
  aiRerank?: { status: 'applied' | 'fallback'; reason?: string };
}

interface ForYouContentProps {
  page: number;
  videos: ViewerVideo[];
  hasMore: boolean;
  strategy: 'personalized' | 'discovery';
  aiConsent?: boolean;
  aiRerank?: { status: 'applied' | 'fallback'; reason?: string };
  onAiConsentChange?: (consent: boolean) => void;
  error: string | null;
  isLoading: boolean;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
  authenticated: boolean;
}

export function ForYouContent({
  page,
  videos,
  hasMore,
  strategy,
  aiConsent = false,
  aiRerank,
  onAiConsentChange,
  error,
  isLoading,
  onRetry,
  onPageChange,
  onRefresh,
  authenticated,
}: ForYouContentProps) {
  return (
    <section className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">For You</h1>
          <p className="mt-1 text-sm text-text-muted">
            {aiRerank?.status === 'applied'
              ? 'AI re-ranked your personalized public-video candidates'
              : aiRerank?.status === 'fallback'
                ? `AI re-ranking unavailable (${aiRerank.reason ?? 'unknown'}); showing standard recommendations`
                : strategy === 'personalized' ? 'Personalized recommendations based on your activity' : 'Discovering new content for you'}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:items-end">
          {authenticated ? (
            <label className="flex max-w-xl items-start gap-2 text-xs text-text-muted">
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(event) => onAiConsentChange?.(event.target.checked)}
                className="mt-0.5 accent-cyan-500"
              />
              <span>Opt in to send selected public video titles, descriptions, and creator names — plus your top interest categories and tags derived from your own activity — to the configured AI provider for re-ranking.</span>
            </label>
          ) : (
            <p className="text-xs text-text-muted">
              <SignInLink className="text-brand-dark underline">Sign in</SignInLink> to opt in to AI-assisted recommendations.
            </p>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="min-h-11 rounded-control border border-border px-4 py-2 text-sm font-semibold transition hover:bg-surface-hover disabled:opacity-50"
          >
            Refresh recommendations
          </button>
        </div>
      </header>

      {isLoading ? (
        <LoadingState label="Loading For You recommendations…" layout="grid" />
      ) : error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : videos.length === 0 ? (
        <div className="space-y-4">
          <EmptyState title="No recommendations yet" />
          {page > 1 && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => onPageChange(page - 1)}
                className="min-h-11 rounded-control border border-border px-4 py-2 text-sm font-semibold"
              >
                Previous page
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {videos.map((video) => <VideoCard key={video.id} video={video} />)}
          </div>
          {(page > 1 || hasMore) && (
            <nav aria-label="For You pages" className="flex items-center justify-center gap-3">
              {page > 1 && (
                <button
                  type="button"
                  onClick={() => onPageChange(page - 1)}
                  className="min-h-11 rounded-control border border-border px-4 py-2 text-sm font-semibold"
                >
                  Previous
                </button>
              )}
              <span className="text-sm text-text-muted">Page {page}</span>
              {hasMore && (
                <button
                  type="button"
                  onClick={() => onPageChange(page + 1)}
                  className="min-h-11 rounded-control border border-border px-4 py-2 text-sm font-semibold"
                >
                  Next
                </button>
              )}
            </nav>
          )}
        </div>
      )}
    </section>
  );
}

export function ForYouPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: authState } = useAuth();
  const parsedPage = Number(searchParams.get('page') ?? '1');
  const page = Number.isSafeInteger(parsedPage) && parsedPage >= 1 && parsedPage <= 1000 ? parsedPage : 1;
  const [requestNumber, setRequestNumber] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    videos: ViewerVideo[];
    hasMore: boolean;
    strategy: 'personalized' | 'discovery';
    aiRerank?: ForYouResponse['aiRerank'];
    error: string | null;
  }>();
  const [aiConsent, setAiConsent] = useState(false);
  const authenticated = authState.status === 'authenticated';
  const requestKey = `${page}:${requestNumber}:${aiConsent}`;
  const resultIsCurrent = result?.key === requestKey;

  useEffect(() => {
    const controller = new AbortController();
    const key = `${page}:${requestNumber}:${aiConsent}`;
    apiClient.get<ForYouResponse>('/api/v1/feed/for-you', {
      params: {
        page,
        aiRerank: authenticated && aiConsent ? 'true' : 'false',
        consentToExternalProcessing: authenticated && aiConsent ? 'true' : 'false',
      },
      signal: controller.signal,
    })
      .then(({ data }) => setResult({
        key,
        videos: data.videos,
        hasMore: data.pagination.hasMore,
        strategy: data.strategy,
        aiRerank: data.aiRerank,
        error: null,
      }))
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key,
            videos: [],
            hasMore: false,
            strategy: 'discovery',
            aiRerank: undefined,
            error: getApiErrorMessage(requestError, 'Please try again in a moment.'),
          });
        }
      });
    return () => controller.abort();
  }, [page, requestNumber, aiConsent, authenticated]);

  const goToPage = (nextPage: number) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextPage === 1) next.delete('page');
      else next.set('page', String(nextPage));
      return next;
    });
  };

  return (
    <ForYouContent
      page={page}
      videos={resultIsCurrent ? result.videos : []}
      hasMore={resultIsCurrent && result.hasMore}
      strategy={resultIsCurrent ? result.strategy : 'discovery'}
      aiConsent={aiConsent}
      aiRerank={resultIsCurrent ? result.aiRerank : undefined}
      onAiConsentChange={setAiConsent}
      error={resultIsCurrent ? result.error : null}
      isLoading={!resultIsCurrent}
      onRetry={() => setRequestNumber((number) => number + 1)}
      onPageChange={goToPage}
      onRefresh={() => setRequestNumber((number) => number + 1)}
      authenticated={authenticated}
    />
  );
}