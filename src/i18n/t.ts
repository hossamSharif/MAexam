// Translation helper shared by Astro pages and the Preact island.
// This module must not import the JSON dictionaries, so the island only ships the strings it is given.

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
export type PluralMessage = Partial<Record<PluralCategory, string>> & { other: string };
export type Message = string | PluralMessage;
export type Dict = Record<string, Message>;
export type Vars = Record<string, string | number>;

const interpolate = (s: string, vars?: Vars): string =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;

/**
 * Creates a `t(key, vars)` function for one locale.
 * Plural messages pick their form from `vars.count` using the locale's CLDR plural rules
 * (Arabic: zero/one/two/few/many/other). Numbers are always Western digits.
 */
export function createT<K extends string>(locale: string, dict: Record<K, Message>) {
  const rules = new Intl.PluralRules(locale);
  return function t(key: K, vars?: Vars): string {
    const msg = dict[key];
    if (msg === undefined) return key;
    if (typeof msg === 'string') return interpolate(msg, vars);
    const count = Number(vars?.count ?? 0);
    const cat = rules.select(count) as PluralCategory;
    return interpolate(msg[cat] ?? msg.other, vars);
  };
}

export type TFunction<K extends string = string> = (key: K, vars?: Vars) => string;
