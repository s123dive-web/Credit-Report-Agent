import { createContext, useContext } from 'react';
import type { Analysis, Answer, Progress } from '../core/flow';
import type { Day } from '../core/dates';
import type { Wording } from '../core/letters';
import type { Lang, T } from '../i18n';
import type { TermKey } from '../i18n/glossary.en';
import type { Saved } from '../store/storage';

/** The report being worked on. Lives in memory and sessionStorage only. */
export interface Session extends Progress {
  /** Names this run, so its cases are told apart from another report's. */
  run: string;
  sample: number | null;
  readConfirmed: boolean;
  drafts: Record<string, { lender?: string; bureau?: string }>;
  /** Wording from the AI, or 'failed' when the template has to do. */
  wording: Record<string, Wording | 'failed'>;
  aiDown: boolean;
  /** Not one AI call worked, or the borrower skipped it: letters use the template without asking. */
  aiOff: boolean;
  /** How many fields the AI filled. */
  repaired: number;
  /** Fields filled by the AI, per account. */
  repairedFields: Record<string, string[]>;
}

/** Whether every entry was read in full, so the borrower does not have to check the reading first. */
export const readsClean = (s: Session): boolean => s.report.accounts.length > 0
  && s.report.accounts.every((a) => !a.unread?.length) && !Object.values(s.repairedFields).flat().length;

export type Route =
  | { name: 'home' | 'samples' | 'upload' | 'check' | 'report' | 'result' | 'tracker' }
  /** `question` is the report, opened at one finding. */
  | { name: 'question' | 'letter'; id: string };

export interface AppState {
  lang: Lang;
  t: T;
  saved: Saved;
  persistent: boolean;
  update(change: (s: Saved) => Saved): void;
  session: Session | null;
  analysis: Analysis | null;
  setSession(change: (s: Session) => Session): void;
  startSession(s: Session): void;
  answer(id: string, a: Answer, change?: (s: Session) => Session): void;
  /** Today for this report: the real date in India, or the sample's own clock. */
  today(sample: number | null): Day;
  route: Route;
  /** `sent` is the finding whose letter was just marked as sent; the next screen says so. */
  go: (r: Route, replace?: boolean, sent?: string) => void;
  justSent: string | null;
  explain(term: TermKey): void;
  deleteAll(): void;
}
export const AppContext = createContext<AppState | null>(null);
export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error('App context is missing');
  return app;
}

export function omit<T extends object, K extends keyof T>(from: T, key: K): Omit<T, K> {
  const copy = { ...from };
  delete copy[key];
  return copy;
}

export const newSession = (part: Pick<Session, 'report' | 'sample' | 'input'>): Session => ({
  run: part.sample ? `s${part.sample}` : crypto.randomUUID(),
  answers: {}, months: {}, aiNotes: {}, readConfirmed: false, drafts: {}, wording: {},
  aiDown: false, aiOff: false, repaired: 0, repairedFields: {}, ...part,
});

export function readRoute(hash: string): Route | null {
  const [name, ...rest] = (hash.replace(/^#\/?/, '') || 'home').split('/');
  if ((name === 'question' || name === 'letter') && rest.length) {
    try {
      return { name, id: decodeURIComponent(rest.join('/')) };
    } catch {
      return null;
    }
  }
  const plain = ['home', 'samples', 'upload', 'check', 'report', 'result', 'tracker'] as const;
  const found = plain.find((p) => p === name);
  return found ? { name: found } : null;
}
export const writeRoute = (r: Route): string =>
  `#/${r.name}${'id' in r ? `/${encodeURIComponent(r.id)}` : ''}`;
