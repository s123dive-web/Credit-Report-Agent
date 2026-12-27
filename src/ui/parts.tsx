// Small shared pieces.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isStale } from '../core/clock';
import { parseDate } from '../core/dates';
import { lateMonths, type AiNote, type CardState } from '../core/flow';
import { isLate, lastTwelve } from '../core/stats';
import type { Account, AccountField, Evidence, Flag, Report } from '../core/types';
import { longDate, money, monthInitial, monthLabel, term, type Lang, type T } from '../i18n';
import { glossaryEn, type TermKey } from '../i18n/glossary.en';
import { useApp, type AppState } from './app';

const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  ask: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 18h.01',
  partial: 'M6 12h12',
  back: 'M14.5 5.5L8 12l6.5 6.5',
  next: 'M9.5 5.5L16 12l-6.5 6.5',
  down: 'M5.5 9.5L12 16l6.5-6.5',
  out: 'M9 6h9v9M18 6L7 17',
  mail: 'M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6',
  letter: 'M6.5 3.5h7.5l4 4v13H6.5zM9.5 11.5h5.5M9.5 15.5h5.5',
  clock: 'M12 4a8 8 0 1 0 .01 0M12 8v4.5l3 2',
  shield: 'M12 3.5l7 2.8v5.2c0 4.3-2.9 7.3-7 9-4.1-1.7-7-4.7-7-9V6.3zM9 12l2.2 2.2L15.2 10',
  copy: 'M9 9h10.5v10.5H9zM5 15V4.5h10.5',
  person: 'M12 12a4 4 0 1 0-.01 0M4.5 20c1-3.6 4-5.2 7.5-5.2s6.5 1.6 7.5 5.2',
  rupee: 'M7 5h10M7 9h10M7 5c7.5 0 7.5 8.5 0 8.5l7 6',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
  file: 'M6.5 3.5h7.5l4 4v13H6.5zM12 17v-6M9.5 13.5L12 11l2.5 2.5',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
} as const;
export type IconName = keyof typeof PATHS;
/** A report with one line picked out. */
export const Logo = () => (
  <svg className="logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="9" /><path d="M9 10.5h14M9 21.5h7" /><path className="hit" d="M9 16h9M20.5 16.5l2 2 4-4.5" />
  </svg>
);
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
export const STATE_ICON: Record<CardState, keyof typeof PATHS> = {
  fine: 'check', wrong: 'cross', ask: 'ask', unread: 'partial',
};

/** The heading of a screen. Takes focus when the screen changes, so a screen reader starts there. */
export function Title({ children, id }: { children: ReactNode; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [id]);
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>;
}

/** A report term the borrower can tap for its meaning. */
export function Term({ k, children }: { k: TermKey; children?: ReactNode }) {
  const { lang, explain, t } = useApp();
  const { label } = term(lang, k);
  return (
    <button type="button" className="term" onClick={() => explain(k)}
      aria-label={typeof children === 'string' && !t('app.meaning', { term: label }).includes(children)
        // The spoken name must contain the words on screen, or voice control cannot find them.
        ? `${children} ${t('app.meaning', { term: label })}` : t('app.meaning', { term: label })}>
      <span>{children ?? label}</span>
    </button>
  );
}

const DATES = new Set(['date_opened', 'date_of_last_payment', 'date_closed', 'date_reported_and_certified']);
const MONEY = new Set(['current_balance', 'amount_overdue', 'sanctioned_amount', 'credit_limit', 'cash_limit',
  'emi_amount', 'actual_payment_amount', 'value_of_collateral', 'written_off_amount_total',
  'written_off_amount_principal', 'settlement_amount']);

export function showValue(t: T, lang: Lang, field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return t('app.blank');
  if (MONEY.has(field) && typeof value === 'number') return money(value);
  if (DATES.has(field)) return longDate(lang, String(value));
  return String(value);
}

export function termFor(field: string, account?: Account): TermKey {
  if (field.startsWith('payment_history')) return 'payment_history';
  if (field.startsWith('contact.addresses')) return 'address';
  if (field === 'sanctioned_amount' && account && account.credit_limit !== null) return 'high_credit';
  const key = field.replace('personal.', '');
  return key in glossaryEn ? (key as TermKey) : 'member_name';
}
const MARK_TERMS = ['XXX', 'STD', 'SMA', 'SUB', 'DBT', 'LSS'] as const;
/** The glossary entry for a value that is itself a report term, such as SUB or Settled. */
export function valueTerm(value: unknown): TermKey | null {
  if (typeof value !== 'string') return null;
  const mark = MARK_TERMS.find((m) => m === value.trim().toUpperCase());
  if (mark) return mark;
  return /settled/i.test(value) ? 'settled' : /writ(e|ten)[\s-]*off/i.test(value) ? 'written_off' : null;
}
/** A value as shown to the borrower. Report terms can be tapped for their meaning. */
export function Value({ field, value }: { field: string; value: unknown }) {
  const { t, lang } = useApp();
  const k = field.startsWith('payment_history') || field === 'credit_facility_status' ? valueTerm(value) : null;
  const text = showValue(t, lang, field, value);
  return k ? <Term k={k}>{text}</Term> : text;
}
export const fieldNames = (lang: Lang, fields: string[]): string =>
  [...new Set(fields.map((f) => term(lang, termFor(f)).label))].join(', ');

/**
 * What the AI review noticed. It writes in English only, so in any other language
 * the note names the fields to look at, in that language.
 */
export const noteText = (t: T, lang: Lang, note: AiNote): string =>
  (lang === 'en' ? t('card.check', { reason: note.reason }) : t('card.checkFields', { fields: fieldNames(lang, note.fields) }));

/** The exact fields a flag rests on. Two entries are shown side by side. Each term is explained in the full entry. */
export function Facts({ evidence, accounts }: { evidence: Evidence[]; accounts: Account[] }) {
  const { t, lang } = useApp();
  const refs = [...new Set(evidence.map((e) => e.account))];
  const account = accounts.find((a) => a.ref === refs[0]);
  return (
    <dl className={`facts2${refs.length > 1 ? ' two' : ''}`} aria-label={t('q.fromReport')}>
      {[...new Set(evidence.map((e) => e.field))].map((field) => (
        <div key={field}>
          <dt>{term(lang, termFor(field, account)).label}</dt>
          {refs.map((ref) => {
            const e = evidence.find((x) => x.account === ref && x.field === field);
            return <dd key={ref}>{e ? showValue(t, lang, field, e.value) : ''}</dd>;
          })}
        </div>
      ))}
    </dl>
  );
}

/** The last 12 months of the payment grid. */
export function PaymentStrip({ account, flagged = [] }: { account: Account; flagged?: string[] }) {
  const { t, lang } = useApp();
  const last = Object.keys(account.payment_history).sort().at(-1);
  if (!last) return <p className="quiet">{t('strip12.none')}</p>;
  const months = lastTwelve(last);
  const marks = months.map((m) => account.payment_history[m] ?? null);
  const late = marks.filter((m) => m !== null && isLate(m)).length;
  const none = marks.filter((m) => m === null || m === 'XXX').length;
  return (
    <div className="strip12" role="img" aria-label={t('strip12.label', { late, none, ok: 12 - late - none })}>
      {months.map((m, i) => {
        const mark = marks[i] ?? null;
        const kind = mark === null || mark === 'XXX' ? 'none' : isLate(mark) ? 'late' : 'ok';
        return (
          <span key={m} className={`cell ${kind}${flagged.includes(m) ? ' flagged' : ''}`}>
            <b>{kind === 'late' ? mark!.replace(/^0+/, '') : kind === 'ok' ? '✓' : '·'}</b>
            <small>{monthInitial(lang, m)}</small>
          </span>
        );
      })}
    </div>
  );
}
/** The classes used in those 12 months, each with its meaning one tap away. */
export function MarkTerms({ account }: { account: Account }) {
  const { t } = useApp();
  const last = Object.keys(account.payment_history).sort().at(-1);
  if (!last) return null;
  const terms = [...new Set(lastTwelve(last).flatMap((m) => valueTerm(account.payment_history[m]) ?? []))];
  if (!terms.length) return null;
  return <p className="marks">{t('strip12.marks')} {terms.map((k) => <Term key={k} k={k} />)}</p>;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useApp();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    setState(await copyText(text) ? 'copied' : 'failed');
  };
  return (
    <button type="button" className="button plain" onClick={copy}>
      {state === 'copied' && <Icon name="check" />}
      <span aria-live="polite">
        {state === 'copied' ? t('app.copied') : state === 'failed' ? t('app.copyFailed') : label ?? t('app.copy')}
      </span>
    </button>
  );
}

/** A destructive action asks for a second tap in place, instead of a pop-up. */
export function ConfirmButton({ label, sure, onConfirm }: { label: string; sure: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" className={`button ${armed ? 'danger' : 'plain'}`} onBlur={() => setArmed(false)}
      onClick={() => (armed ? onConfirm() : setArmed(true))}>
      <span aria-live="polite">{armed ? sure : label}</span>
    </button>
  );
}

export function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const Disclaimer = () => <p className="disclaimer">{useApp().t('app.disclaimer')}</p>;

/** "consumer loan" inside an English sentence. Hindi keeps the report's own words. */
export const kind = (lang: Lang, a: Pick<Account, 'account_type'> | undefined): string =>
  (lang === 'en' ? (a?.account_type ?? 'account').toLowerCase() : a?.account_type ?? 'खाता');

export function reasonFor(t: T, lang: Lang, flag: Flag, account: Account | undefined): string {
  return t(`reason.${flag.error_type}`, {
    closed: longDate(lang, account?.date_closed ?? null),
    paid: longDate(lang, account?.date_of_last_payment ?? null),
    months: lateMonths(flag).map((m) => monthLabel(lang, m)).join(', '),
    status: account?.credit_facility_status ?? '',
  });
}
/** Too old for CIBIL's online dispute route, so nothing is drafted from it. */
export function reportIsStale(report: Report, now: number): boolean {
  const day = parseDate(report.report_date);
  return day !== null && isStale(day, now);
}
/** Confirmed findings whose letter has not been marked as sent. A report too old to dispute has none. */
export function unsentFlags({ session, analysis, saved, today }: Pick<AppState, 'session' | 'analysis' | 'saved' | 'today'>) {
  if (!session || !analysis || reportIsStale(session.report, today(session.sample))) return [];
  return analysis.flags.filter((f) => f.state === 'disputed' && !saved.cases.some((c) => c.id === `${session.run}:${f.key}`));
}
/** Who a flag is about: the lender, or the borrower's own details. */
export const whoFor = (t: T, account: { member_name: string | null } | undefined): string =>
  account ? account.member_name ?? '–' : t('details.title');

/** "3 loans" and "1 card", for the two places that count them. */
export const countEntries = (t: T, accounts: Account[]) => {
  const cards = accounts.filter(isCard).length;
  return { loans: t('check.loans', { n: accounts.length - cards }), cards: t('check.cards', { n: cards }) };
};
/** Shares of a whole. The words beside it say the same, so it is hidden from screen readers. */
export function Donut({ parts, middle, note, dim }: {
  parts: { kind: string; n: number }[]; middle: ReactNode; note: ReactNode; dim?: string | null;
}) {
  const r = 48;
  const round = 2 * Math.PI * r;
  const shown = parts.filter((p) => p.n);
  const total = shown.reduce((n, p) => n + p.n, 0);
  const gap = shown.length > 1 ? 4 : 0;
  return (
    <div className="donut" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <g transform="rotate(-90 60 60)">
          <circle className="base" cx="60" cy="60" r={r} />
          {shown.map((p, i) => (
            <circle key={p.kind} className={`${p.kind}${dim && dim !== p.kind ? ' dim' : ''}`} cx="60" cy="60" r={r}
              strokeDasharray={`${(p.n / total) * round - gap} ${round}`}
              strokeDashoffset={-(shown.slice(0, i).reduce((n, x) => n + x.n, 0) / total) * round} />
          ))}
        </g>
      </svg>
      <span>{middle}<small>{note}</small></span>
    </div>
  );
}
export function Tile({ label, value, note }: { label: ReactNode; value: ReactNode; note?: ReactNode }) {
  return <div className="tile"><dt>{label}</dt>{/* A long amount may break after "Rs", never inside the number. */}
    <dd><b>{typeof value === 'string' ? value.replace(/\u00a0/g, ' ') : value}</b>{note && <small>{note}</small>}</dd></div>;
}

export const isCard = (a: Account) => a.credit_limit !== null;
export function openState(a: Account): 'open' | 'closed' | 'unknown' {
  if (a.unread?.includes('date_closed' satisfies AccountField)) return 'unknown';
  return a.date_closed !== null ? 'closed' : 'open';
}
