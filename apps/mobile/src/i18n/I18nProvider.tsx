import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import {
  isLocale,
  localeNames,
  supportedLocales,
  translate,
  type Locale,
  type MessageKey,
} from '@/i18n/messages';

const LOCALE_FILE_NAME = 'watchtube-locale.txt';
const WEB_STORAGE_KEY = 'watchtube.locale';

interface I18nContextValue {
  locale: Locale;
  localeName: string;
  availableLocales: { code: Locale; name: string }[];
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
  formatNumber: (value: number) => string;
  formatDateTime: (value: string | number | Date) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function intlLocale(locale: Locale): string {
  return locale === 'rw' ? 'rw-RW' : 'en-US';
}

function detectDeviceLocale(): Locale {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale?.toLowerCase() ?? 'en';
    return tag.startsWith('rw') ? 'rw' : 'en';
  } catch {
    return 'en';
  }
}

async function readStoredLocale(): Promise<Locale | null> {
  if (Platform.OS === 'web') {
    try {
      const value = globalThis.localStorage?.getItem(WEB_STORAGE_KEY);
      return isLocale(value) ? value : null;
    } catch {
      return null;
    }
  }

  try {
    const file = new File(Paths.document, LOCALE_FILE_NAME);
    if (!file.exists) return null;
    const value = (await file.text()).trim();
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

async function persistLocale(locale: Locale): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(WEB_STORAGE_KEY, locale);
    } catch {
      // Persistence is best-effort; the in-memory locale still applies.
    }
    return;
  }

  try {
    const file = new File(Paths.document, LOCALE_FILE_NAME);
    await file.write(locale);
  } catch {
    // Persistence is best-effort; the in-memory locale still applies.
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => detectDeviceLocale());

  useEffect(() => {
    let active = true;
    void readStoredLocale().then((stored) => {
      if (active && stored) setLocaleState(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    void persistLocale(next);
  }, []);

  const t = useCallback(
    (key: MessageKey, values?: Record<string, string | number>) =>
      translate(locale, key, values),
    [locale],
  );

  const formatNumber = useCallback((value: number) => {
    try {
      return new Intl.NumberFormat(intlLocale(locale)).format(value);
    } catch {
      return new Intl.NumberFormat('en-US').format(value);
    }
  }, [locale]);

  const formatDateTime = useCallback((value: string | number | Date) => {
    const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return '';
    try {
      return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' }).format(timestamp);
    } catch {
      return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(timestamp);
    }
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => ({
    locale,
    localeName: localeNames[locale],
    availableLocales: supportedLocales.map((code) => ({ code, name: localeNames[code] })),
    setLocale,
    t,
    formatNumber,
    formatDateTime,
  }), [formatDateTime, formatNumber, locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used inside I18nProvider.');
  }
  return context;
}

export type { Locale, MessageKey };
