import { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import { CheckCircle2, Play, MoreVertical, EyeOff, ThumbsDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../api/apiClient';
import { formatDuration, formatPublishedDate, formatViewCount, type ViewerVideo } from './videoTypes';
import { ReportModal } from '../modals/ReportModal';

interface VideoCardProps {
  video: ViewerVideo;
  layout?: 'grid' | 'horizontal';
  onFeedback?: (videoId: string, action: 'not_interested' | 'hide' | 'report') => void;
}

export function VideoCard({ video, layout = 'grid', onFeedback }: VideoCardProps) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [menuAction, setMenuAction] = useState<'idle' | 'not_interested' | 'hide' | 'report' | 'loading'>('idle');
  const [dismissed, setDismissed] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; type: 'VIDEO' | 'COMMENT' } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const duration = formatDuration(video.duration);
  const publishedDate = formatPublishedDate(video.publishedAt, video.createdAt);
  const channelUrl = `/channel/${encodeURIComponent(video.channel.handle)}`;
  const isHorizontal = layout === 'horizontal';

  const handleMenuAction = async (action: 'not_interested' | 'hide' | 'report') => {
    if (action === 'report') {
      setReportTarget({ id: video.id, type: 'VIDEO' });
      setShowMenu(false);
      return;
    }
    setMenuAction('loading');
    setShowMenu(false);
    setFeedbackError(null);
    try {
      await apiClient.post(`/api/v1/videos/${video.id}/feedback`, { action });
      onFeedback?.(video.id, action);
      setDismissed(true);
    } catch (err) {
      console.error('Feedback failed:', err);
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        setFeedbackError('Sign in to save this preference.');
      } else {
        setFeedbackError('This could not be saved. Please try again.');
      }
    } finally {
      setMenuAction('idle');
    }
  };

  const handleClickOutside = useCallback((event: globalThis.MouseEvent) => {
    if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
      setShowMenu(false);
    }
  }, []);

  const handleKeyDown = useCallback((event: globalThis.KeyboardEvent) => {
    if (event.key === 'Escape') {
      setShowMenu(false);
    }
  }, []);

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleClickOutside, handleKeyDown]);

  const isLoading = menuAction === 'loading';

  if (dismissed) return null;

  return (
    <article ref={menuRef} className={`group min-w-0 relative ${isHorizontal ? 'flex gap-3' : ''}`}>
      <Link
        to={`/watch/${video.id}`}
        aria-label={`Watch ${video.title}`}
        className={`block ${isHorizontal ? 'w-[42%] shrink-0' : ''}`}
      >
        <div className="relative aspect-video overflow-hidden rounded-card bg-surface-subtle">
          {video.thumbnailUrl && !thumbnailFailed ? (
            <img
              src={video.thumbnailUrl}
              alt=""
              loading="lazy"
              onError={() => setThumbnailFailed(true)}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-surface-subtle to-surface-raised text-text-muted">
              <Play aria-hidden="true" className="h-9 w-9" />
            </div>
          )}
          {duration && (
            <span className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
              {duration}
            </span>
          )}
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/15 group-hover:opacity-100 group-focus-within:opacity-100">
            <Play aria-hidden="true" className="h-8 w-8 drop-shadow" />
          </span>
        </div>
      </Link>

      <div className={`${isHorizontal ? 'min-w-0 flex-1' : 'mt-3 flex gap-3'}`}>
        {!isHorizontal && (
          <Link to={channelUrl} aria-label={`${video.channel.name} channel`} className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-subtle">
            {video.channel.avatarUrl ? (
              <img src={video.channel.avatarUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-text-muted">
                {video.channel.name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </Link>
        )}
        <div className="min-w-0 relative">
          <Link to={`/watch/${video.id}`} className="block">
            <h2 className={`line-clamp-2 font-semibold leading-snug text-text-primary transition group-hover:text-brand-dark ${isHorizontal ? 'text-sm' : ''} pr-10`}>
              {video.title}
            </h2>
          </Link>

          <div className="absolute top-0 right-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMenu(!showMenu)}
                aria-label="More options"
                aria-expanded={showMenu}
                aria-haspopup="menu"
                className="p-1.5 rounded-full hover:bg-surface-hover transition text-text-muted hover:text-text-primary"
              >
                <MoreVertical className="h-5 w-5" />
              </button>

              {showMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 z-20 min-w-[160px] rounded-lg border border-border bg-surface-light py-1 shadow-lg dark:bg-surface-dark"
                >
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => handleMenuAction('not_interested')}
                    disabled={isLoading}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50"
                  >
                    <ThumbsDown className="h-4 w-4" />
                    Not interested
                  </button>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => handleMenuAction('hide')}
                    disabled={isLoading}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50"
                  >
                    <EyeOff className="h-4 w-4" />
                    Hide from feed
                  </button>
                </div>
              )}
            </div>
          </div>

          <Link to={channelUrl} className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-sm text-text-muted transition hover:text-text-primary">
            <span className="truncate">{video.channel.name}</span>
            {video.channel.isVerified && <CheckCircle2 aria-label="Verified channel" className="h-3.5 w-3.5 shrink-0 text-brand-dark" />}
          </Link>
          <p className="text-xs text-text-muted sm:text-sm">
            {formatViewCount(video.viewsCount)}
            {publishedDate && <> · {publishedDate}</>}
          </p>
          {feedbackError && (
            <p role="alert" className="mt-1 text-xs text-status-danger">{feedbackError}</p>
          )}
        </div>
      </div>

      <ReportModal
        isOpen={reportTarget !== null}
        onClose={() => setReportTarget(null)}
        targetId={reportTarget?.id ?? ''}
        targetType={reportTarget?.type ?? 'VIDEO'}
      />
    </article>
  );
}