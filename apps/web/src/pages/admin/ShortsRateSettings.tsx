import { useEffect, useState } from 'react';
import { apiClient, getApiErrorMessage } from '../../api/apiClient';

interface ShortsRateChange {
  id: string;
  actorId: string;
  previousRatePercent: string;
  newRatePercent: string;
  changedAt: string;
}

interface ShortsRateSettings {
  ratePercent: string;
  fixedOwnerPolicy: boolean;
  updatedAt: string;
  updatedById: string | null;
  history: ShortsRateChange[];
}

const RATE_PERCENT_PATTERN = /^(?:100(?:\.0{1,2})?|(?:0|[1-9]\d?)(?:\.\d{1,2})?)$/;

function isRateChange(value: unknown): value is ShortsRateChange {
  if (!value || typeof value !== 'object') return false;
  const change = value as Record<string, unknown>;
  return typeof change.id === 'string'
    && typeof change.actorId === 'string'
    && typeof change.previousRatePercent === 'string'
    && RATE_PERCENT_PATTERN.test(change.previousRatePercent)
    && typeof change.newRatePercent === 'string'
    && RATE_PERCENT_PATTERN.test(change.newRatePercent)
    && typeof change.changedAt === 'string'
    && Number.isFinite(Date.parse(change.changedAt));
}

function isRateSettings(value: unknown): value is ShortsRateSettings {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Record<string, unknown>;
  return typeof settings.ratePercent === 'string'
    && RATE_PERCENT_PATTERN.test(settings.ratePercent)
    && settings.fixedOwnerPolicy === true
    && typeof settings.updatedAt === 'string'
    && Number.isFinite(Date.parse(settings.updatedAt))
    && (typeof settings.updatedById === 'string' || settings.updatedById === null)
    && Array.isArray(settings.history)
    && settings.history.every(isRateChange);
}

export function ShortsRateSettingsCard() {
  const [settings, setSettings] = useState<ShortsRateSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCurrent = true;
    apiClient.get<unknown>('/api/v1/admin/monetization/shorts-rate')
      .then(({ data }) => {
        if (!isCurrent) return;
        if (!isRateSettings(data)) {
          setLoadError('Shorts monetization settings returned an invalid response.');
          return;
        }
        setSettings(data);
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setLoadError(getApiErrorMessage(error, 'Shorts monetization settings are unavailable.'));
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  return (
    <section
      className="rounded-xl border border-border-light bg-surface-light p-6 shadow-sm dark:border-border-dark dark:bg-surface-dark"
      data-shorts-fixed-policy="true"
    >
      <h2 className="text-xl font-bold">Shorts Monetization Rate</h2>
      <p className="mt-2 text-sm text-text-muted">
        The Shorts creator pool is fixed by the owner revenue policy and is read-only in the admin portal. Creator
        earnings are the standard creator earnings multiplied by this rate. Only eligible, attributed revenue qualifies;
        views alone do not generate earnings.
      </p>

      {isLoading && <p role="status" className="mt-4 text-sm text-text-muted">Loading current Shorts rate…</p>}
      {loadError && <p role="alert" className="mt-4 text-sm text-red-600">{loadError}</p>}

      {settings && (
        <>
          <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-medium text-text-muted">Current fixed rate</p>
              <p className="mt-1 text-3xl font-bold">{settings.ratePercent}%</p>
              <p className="mt-1 text-xs text-text-muted">
                Updated {new Date(settings.updatedAt).toLocaleString()}
                {settings.updatedById ? ` by administrator ${settings.updatedById}` : ' (system default)'}
              </p>
            </div>
            <div className="rounded-control bg-surface-subtle p-4 text-sm text-text-muted">
              <p className="font-medium text-text-primary">Fixed owner policy</p>
              <p className="mt-1">
                This rate cannot be edited. Requests to change it are rejected by the API so the approved revenue split
                stays consistent.
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-border-light pt-4 dark:border-border-dark">
            <h3 className="font-semibold">Rate change audit history</h3>
            {settings.history.length === 0 ? (
              <p className="mt-2 text-sm text-text-muted">No administrator changes recorded.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {settings.history.map((change) => (
                  <li key={change.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                    <span>
                      {change.previousRatePercent}% → {change.newRatePercent}% by administrator {change.actorId}
                    </span>
                    <time dateTime={change.changedAt} className="text-text-muted">
                      {new Date(change.changedAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
