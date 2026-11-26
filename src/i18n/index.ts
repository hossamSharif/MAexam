// Locale registry. To add a language: add `xx.json` with the same keys as ar.json,
// register it below, and add the locale to `i18n.locales` in astro.config.mjs.
import ar from './ar.json';
import en from './en.json';
import { createT, type Message, type TFunction } from './t';

export type MessageKey = keyof typeof ar;
export type Messages = Record<MessageKey, Message>;

export const locales = ['ar', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'ar';

interface LocaleMeta {
  dir: 'rtl' | 'ltr';
  /** BCP 47 tag used for Intl and hreflang. */
  hreflang: string;
  ogLocale: string;
  /** Name of the language, written in that language (used by the switcher). */
  nativeName: string;
}

export const localeMeta: Record<Locale, LocaleMeta> = {
  ar: { dir: 'rtl', hreflang: 'ar', ogLocale: 'ar_SY', nativeName: 'العربية' },
  en: { dir: 'ltr', hreflang: 'en', ogLocale: 'en_US', nativeName: 'English' },
};

export const dictionaries: Record<Locale, Messages> = {
  ar,
  en: en satisfies Messages,
};

export function useTranslations(locale: Locale): TFunction<MessageKey> {
  return createT<MessageKey>(locale, dictionaries[locale]);
}

/** Only the strings the exam island needs (keys starting with "p.", "r." or "count."), to keep its props small. */
export function playerMessages(locale: Locale): Record<string, Message> {
  const d = dictionaries[locale] as Record<string, Message>;
  return Object.fromEntries(Object.entries(d).filter(([k]) => /^(p|r|count)\./.test(k)));
}

/** Path of `path` (written for the default locale, e.g. "/exams/exam-01") in `locale`. */
export function localizePath(locale: Locale, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === defaultLocale) return clean;
  return clean === '/' ? `/${locale}/` : `/${locale}${clean}`;
}

/** Locale-independent path (strips a locale prefix). */
export function basePath(pathname: string): string {
  for (const l of locales) {
    if (l === defaultLocale) continue;
    if (pathname === `/${l}` || pathname === `/${l}/`) return '/';
    if (pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1);
  }
  return pathname || '/';
}

export const twoDigits = (n: number): string => String(n).padStart(2, '0');
