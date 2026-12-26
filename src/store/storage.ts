// localStorage holds the cases and settings. sessionStorage holds the report being worked on.
import type { Case } from '../core/cases';

export const DATA_VERSION = 2;
const KEY = 'crda:data';
const NEXT = 'crda:data:next';
/** An unreadable tracker is set aside here, so a later save cannot destroy it. */
const DAMAGED = 'crda:data:damaged';
const SESSION = 'crda:session';

export interface Saved {
  version: number;
  lang: 'en' | 'hi';
  /** Random, and tied to nobody. The backend uses it to count report reads per browser. */
  visitor: string;
  cases: Case[];
  /** How many days each sample's clock has been moved ahead. */
  jump: Record<string, number>;
  /** Set while an upload is unfinished, so a return visit can say it was not kept. */
  unfinishedUpload: boolean;
}

export const empty = (): Saved => ({
  version: DATA_VERSION, lang: 'en', visitor: crypto.randomUUID(), cases: [], jump: {}, unfinishedUpload: false,
});

/** Version 1 had no `claim` or `jump`, and early version 2 no `claimedOn`. Anything newer than this app is left alone, not guessed at. */
export function migrate(raw: unknown): Saved | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<Saved>;
  if (typeof d.version !== 'number' || d.version > DATA_VERSION || !Array.isArray(d.cases)) return null;
  const good = d.cases.every((c) => c && typeof c === 'object' && typeof c.id === 'string'
    && Number.isInteger(c.filed) && typeof c.errorType === 'string' && !!c.letters && Array.isArray(c.evidence));
  if (!good) return null;
  return {
    ...empty(), ...d, version: DATA_VERSION, lang: d.lang === 'hi' ? 'hi' : 'en', jump: d.jump ?? {},
    cases: d.cases.map((c) => ({ ...c, fixedOn: c.fixedOn ?? null, claim: c.claim ?? null, claimedOn: c.claimedOn ?? null })),
  };
}

const parse = (text: string | null): Saved | null => {
  if (text === null) return null;
  try {
    return migrate(JSON.parse(text));
  } catch {
    return null;
  }
};

export interface Loaded {
  data: Saved;
  /** False when the browser will not keep anything (private browsing, storage full or blocked). */
  persistent: boolean;
  /** The raw text of a tracker that could not be read, for the borrower to download. */
  damaged: string | null;
}

export function load(store: () => Storage): Loaded {
  let main: string | null;
  let next: string | null;
  try {
    main = store().getItem(KEY);
    next = store().getItem(NEXT);
  } catch {
    return { data: empty(), persistent: false, damaged: null };
  }
  // A leftover "next" copy means the last save was interrupted. It is only used if the main copy is bad.
  const data = parse(main) ?? parse(next);
  if (data) {
    let damaged: string | null = null;
    try {
      damaged = store().getItem(DAMAGED);
    } catch { /* nothing set aside */ }
    return { data, persistent: true, damaged };
  }
  let damaged = main;
  try {
    if (main !== null) store().setItem(DAMAGED, main);
    else damaged = store().getItem(DAMAGED);
  } catch { /* the text is still offered for download below */ }
  const fresh = empty();
  return { data: fresh, persistent: main !== null || save(store, fresh), damaged };
}

/** Writes the new copy before replacing the old one. False when it could not be saved. */
export function save(store: () => Storage, data: Saved): boolean {
  try {
    const s = store();
    const text = JSON.stringify(data);
    s.setItem(NEXT, text);
    s.setItem(KEY, text);
    s.removeItem(NEXT);
    return true;
  } catch {
    return false;
  }
}

export function discardDamaged(): void {
  try {
    localStorage.removeItem(DAMAGED);
    // Cases saved since then are good and stay. Only an unreadable main copy goes.
    if (!parse(localStorage.getItem(KEY))) localStorage.removeItem(KEY);
  } catch { /* nothing to remove */ }
}

export const isOurs = (key: string | null): boolean => key === null || key === KEY;

export function wipe(): void {
  for (const store of [() => localStorage, () => sessionStorage]) {
    try {
      for (const key of [KEY, NEXT, DAMAGED, SESSION]) store().removeItem(key);
    } catch { /* nothing was stored */ }
  }
}

export function loadSession<T>(): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
export function saveSession(value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(SESSION);
    else sessionStorage.setItem(SESSION, JSON.stringify(value));
  } catch { /* the report stays in memory */ }
}
