import { monthOf, parseDate, type Day } from '../core/dates';
import { en, type StringKey } from './en';
import { glossaryEn, type TermKey } from './glossary.en';
import { glossaryHi } from './glossary.hi';
import { hi } from './hi';

export type Lang = 'en' | 'hi';
export type Params = Record<string, string | number>;
export type T = (key: StringKey, params?: Params) => string;

const strings: Record<Lang, Record<StringKey, string>> = { en, hi };
const glossaries = { en: glossaryEn, hi: glossaryHi };

export const translator = (lang: Lang): T => (key, params = {}) => {
  const single = `${key}_one`;
  const isOne = params.n === 1 || params.total === 1;
  const text = isOne && single in strings[lang] ? strings[lang][single as StringKey] : strings[lang][key];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole));
};

export const term = (lang: Lang, key: TermKey) => {
  const [label, meaning] = glossaries[lang][key];
  return { label, meaning };
};

const locale = (lang: Lang) => (lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN');
/** "28 October 2026". A value that is not a date is shown as it stands. */
export function longDate(lang: Lang, date: string | Day | null): string {
  const day = typeof date === 'number' ? date : parseDate(date);
  if (day === null) return String(date ?? '–');
  return new Date(day * 86_400_000).toLocaleDateString(locale(lang),
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export function monthLabel(lang: Lang, key: string): string {
  return new Date(`${key}-01T00:00:00Z`).toLocaleDateString(locale(lang),
    { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export const monthInitial = (lang: Lang, key: string): string =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString(locale(lang), { month: 'narrow', timeZone: 'UTC' });
export const money = (n: number): string => `Rs\u00a0${n.toLocaleString('en-IN')}`;
export { monthOf };
