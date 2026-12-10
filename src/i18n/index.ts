import * as React from 'react';

/**
 * Lightweight i18n layer.
 *
 * Spanish (es-ES) is the source language of the product, so the `es` catalog is
 * empty and `t()` returns its input unchanged. To add a language, add its code
 * to `LOCALES`, create a catalog that maps the Spanish source string to the new
 * text, and register it in `catalogs`. Components already call `t()` where the
 * copy is dynamic, so no component changes are needed.
 */
export type Locale = 'es';

export const LOCALES: { value: Locale; label: string }[] = [{ value: 'es', label: 'Español' }];

const STORAGE_KEY = 'nexus.locale';
const DEFAULT_LOCALE: Locale = 'es';

/** Message catalogs. `es` is the source language; other locales are added here. */
const catalogs: Record<Locale, Record<string, string>> = {
  es: {},
};

let current: Locale = DEFAULT_LOCALE;
try {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  if (saved && saved in catalogs) current = saved as Locale;
} catch {
  /* storage may be unavailable; keep the default */
}

const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
  listeners.forEach((listener) => listener());
}

/**
 * Translate a source string. `vars` fills `{name}` placeholders so word order
 * can change between languages without changing the call site.
 */
export function t(source: string, vars?: Record<string, string | number>): string {
  const template = catalogs[current][source] ?? source;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

export function useI18n() {
  const locale = React.useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLocale,
    getLocale,
  );
  return { locale, setLocale, t };
}
