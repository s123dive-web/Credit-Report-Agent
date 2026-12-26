// Yes or No, on the report itself. One tap settles a finding; the other button changes it.
import { useState, type ReactNode } from 'react';
import { parseDate } from '../core/dates';
import { plain } from '../core/engine';
import { disputeAnswer, lateMonths, needsMonths, type Answer, type FlagView, type UnknownEnquiry } from '../core/flow';
import type { Account, BorrowerInput, Flag } from '../core/types';
import { longDate, monthLabel, term, type Lang, type T } from '../i18n';
import type { StringKey } from '../i18n/en';
import type { TermKey } from '../i18n/glossary.en';
import { omit, useApp } from './app';
import { Facts, Icon, kind, PaymentStrip, reasonFor, Term } from './parts';

export const DETAILS_KEY = 'details:wrong_personal_details';
/** Where the page scrolls to for one finding. */
export const askId = (key: string) => `ask-${key}`;

const MEANING: Record<Flag['error_type'], TermKey> = {
  balance_after_closure: 'current_balance', late_mark_after_closure: 'payment_history',
  closing_date_before_opening_date: 'date_closed', duplicate_entry: 'duplicate', wrong_personal_details: 'name',
  closed_still_open: 'date_closed', late_update_after_repayment: 'payment_history',
  wrong_overdue_mark: 'payment_history', wrong_status: 'credit_facility_status', not_your_loan: 'member_name',
};

/** The question, and which set of answers fits it. */
function wording(t: T, lang: Lang, flag: Flag, account: Account | undefined): { title: string; words: string } {
  const months = lateMonths(flag);
  const type = kind(lang, account);
  const own = flag.error_type;
  switch (own) {
    case 'closed_still_open': return { title: t('q.closed_still_open', { type }), words: own };
    case 'late_update_after_repayment':
      return { title: t('q.late_update_after_repayment', { type, paid: longDate(lang, account!.date_of_last_payment) }), words: own };
    case 'wrong_status': return { title: t('q.wrong_status', { type, status: account!.credit_facility_status! }), words: own };
    case 'not_your_loan': return { title: t('q.not_your_loan', { type }), words: own };
    case 'wrong_overdue_mark': {
      if (months.length > 1) return { title: t('q.wrong_overdue_markMany', { n: months.length }), words: 'markMany' };
      const mark = account!.payment_history[months[0]!]!;
      const month = monthLabel(lang, months[0]!);
      return /^\d+$/.test(mark) ? { title: t('q.wrong_overdue_mark', { days: Number(mark), month }), words: own }
        : { title: t('q.wrong_overdue_markClass', { type, mark, month }), words: 'markClass' };
    }
    default: return { title: t('q.auto'), words: 'auto' };
  }
}

function Pick({ look, on, label, then, value, onPick }: {
  look: 'dispute' | 'keep'; on: boolean; label: string; then: string; value: Answer; onPick: () => void;
}) {
  return (
    <button type="button" className={`pick ${look}`} data-answer={value} aria-pressed={on} onClick={onPick}>
      <b>{on && <Icon name="check" />}{label}</b><small>{then}</small>
    </button>
  );
}

/** One finding: the question, what the report says, and the answers. */
export function Ask({ view, account, onNotMine }: { view: FlagView; account?: Account; onNotMine?: () => void }) {
  const { t, lang, session, answer } = useApp();
  const { key, flag, state } = view;
  const s = session!;
  const months = lateMonths(flag);
  const many = needsMonths(flag);
  const given = s.months[key] ?? [];
  const some = many && state === 'disputed' && given.length < months.length;
  const [choosing, setChoosing] = useState<string[] | null>(null);
  const { title, words } = wording(t, lang, flag, account);
  const say = (side: string) => t(`q.say.${words}.${side}` as StringKey);
  const dispute = disputeAnswer(flag.error_type);
  const keep: Answer = dispute === 'yes' ? 'no' : 'yes';
  const yes = (picked = months) => {
    setChoosing(null);
    answer(key, dispute, (x) => (many ? { ...x, months: { ...x.months, [key]: picked } } : x));
  };
  // An account that is the borrower's after all goes through the other checks again.
  const no = () => {
    setChoosing(null);
    answer(key, keep, flag.error_type !== 'not_your_loan' ? undefined : (x) => ({
      ...x, answers: omit(x.answers, key), input: { ...x.input, notMine: (x.input.notMine ?? []).filter((r) => r !== flag.account) },
    }));
  };
  const own = flag.error_type;
  // The question already says it for the rest.
  const reason = flag.detection === 'auto' || own === 'closed_still_open' || many;
  return (
    <div className="finding" id={askId(key)} tabIndex={-1} role="group" aria-label={title} data-testid={`ask-${key}`} data-state={state}>
      <div className="saying">
        <h4>{title}</h4>
        {reason && <p>{reasonFor(t, lang, flag, account)}</p>}
      </div>
      {own === 'wrong_personal_details' ? <Corrections flag={flag} />
        : months.length > 0 && account ? <PaymentStrip account={account} flagged={some ? given : months} />
          : <Facts evidence={flag.evidence} accounts={s.report.accounts} />}
      {choosing ? (
        <div className="choosing">
          <p>{t('q.monthsPick')}</p>
          <ul className="months">
            {months.map((m) => {
              const on = choosing.includes(m);
              return (
                <li key={m}><button type="button" aria-pressed={on}
                  onClick={() => setChoosing(on ? choosing.filter((x) => x !== m) : [...choosing, m].sort())}>
                  {on && <Icon name="check" />}<b>{monthLabel(lang, m)}</b><span>{account!.payment_history[m]}</span>
                </button></li>
              );
            })}
          </ul>
          <button type="button" className="button primary" disabled={!choosing.length} onClick={() => yes(choosing)}>
            {choosing.length ? t('q.monthsGo', { n: choosing.length }) : t('q.monthsNone')}</button>
        </div>
      ) : (
        <div className="picks2">
          <Pick look="dispute" value={dispute} on={state === 'disputed'} then={t(state === 'disputed' ? 'q.then.ready' : 'q.then.dispute')} onPick={() => yes()}
            label={some ? t('q.monthsGo', { n: given.length }) : say('dispute')} />
          <Pick look="keep" value={keep} on={state === 'correct'} label={say('keep')} then={t('q.then.keep')} onPick={no} />
        </div>
      )}
      <div className="extra">
        {many && <button type="button" className="link" aria-expanded={!!choosing}
          onClick={() => setChoosing(choosing ? null : given.length < months.length ? given : [])}>{t(choosing ? 'app.back' : 'q.monthsSome')}</button>}
        <button type="button" className="link" aria-pressed={state === 'parked'} onClick={() => answer(key, 'unsure')}>
          {state === 'parked' && <Icon name="check" />}{t('q.unsure')}</button>
        {onNotMine && own !== 'not_your_loan' && <button type="button" className="link" onClick={onNotMine}>{t('q.notMyAccount')}</button>}
        <Term k={MEANING[own]}>{t('q.what')}</Term>
      </div>
    </div>
  );
}

const DETAILS = ['name', 'date_of_birth', 'address'] as const;
type Detail = (typeof DETAILS)[number];

/** What the report says beside what the borrower says. */
function Corrections({ flag }: { flag: Flag }) {
  const { t, lang, session } = useApp();
  const right = session!.input.corrections ?? {};
  return (
    <dl className="versus">
      {DETAILS.filter((k) => right[k]).map((k) => (
        <div key={k}>
          <dt>{term(lang, k).label}</dt>
          <dd><small>{t('q.reportSays')}</small>
            {flag.evidence.filter((e) => e.field.includes(k)).map((e) => <s key={e.field}>{String(e.value ?? t('app.blank'))}</s>)}</dd>
          <dd><small>{t('q.shouldBe')}</small><b>{right[k]}</b></dd>
        </div>
      ))}
    </dl>
  );
}

/** Name, date of birth and address. Everything counts as right until it is tapped. */
export function DetailsForm({ onSaved }: { onSaved: () => void }) {
  const { t, lang, session, answer, setSession } = useApp();
  const s = session!;
  const { personal, contact } = s.report;
  const [draft, setDraft] = useState<Partial<Record<Detail, string>>>(s.input.corrections ?? {});
  const [error, setError] = useState<string | null>(null);
  const reported: Record<Detail, string[]> = {
    name: [personal.name ?? t('app.blank')],
    date_of_birth: [personal.date_of_birth ?? t('app.blank')],
    address: contact.addresses.length ? contact.addresses.map((a) => a.address) : [t('app.blank')],
  };
  const set = (next: typeof draft) => {
    setError(null);
    setDraft(next);
    // Nothing is marked wrong any more, so there is nothing to save or to dispute.
    if (!Object.keys(next).length && s.input.corrections) {
      setSession((x) => ({ ...x, answers: omit(x.answers, DETAILS_KEY), drafts: omit(x.drafts, DETAILS_KEY),
        wording: omit(x.wording, DETAILS_KEY), input: omit(x.input, 'corrections') }));
    }
  };
  const save = () => {
    const corrections: NonNullable<BorrowerInput['corrections']> = {};
    for (const k of DETAILS) {
      const v = draft[k]?.trim();
      if (draft[k] === undefined) continue;
      if (!v || reported[k].some((r) => plain(r) === plain(v) || (k === 'date_of_birth' && parseDate(r) !== null && parseDate(r) === parseDate(v)))) return setError(t('q.detailsNeed', { field: term(lang, k).label }));
      corrections[k] = v;
    }
    if (corrections.date_of_birth && parseDate(corrections.date_of_birth) === null) return setError(t('q.detailsDate'));
    answer(DETAILS_KEY, 'yes', (x) => ({ ...x, input: { ...x.input, corrections } }));
    onSaved();
  };
  return (
    <form className="inside" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <dl className="details">
        {DETAILS.map((k) => {
          const on = draft[k] !== undefined;
          return (
            <div key={k} className={on ? 'picked' : ''}>
              <dt><Term k={k} /></dt>
              {reported[k].map((v) => <dd key={v}>{v}</dd>)}
              {(k !== 'address' || contact.addresses.length > 0) && <dd className="edit">
                <button type="button" className="link" aria-pressed={on} aria-label={`${t(on ? 'q.detailsUndo' : 'q.detailsWrong')}: ${term(lang, k).label}`}
                  onClick={() => set(on ? omit(draft, k) : { ...draft, [k]: '' })}>{t(on ? 'q.detailsUndo' : 'q.detailsWrong')}</button>
              </dd>}
              {on && <dd className="fix"><label><span>{t('q.detailsShould', { field: term(lang, k).label })}</span>
                <input value={draft[k]} autoComplete="off" inputMode={k === 'date_of_birth' ? 'numeric' : undefined}
                  placeholder={k === 'date_of_birth' ? 'DD/MM/YYYY' : undefined}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label></dd>}
            </div>
          );
        })}
      </dl>
      {error && <p className="error" role="alert">{error}</p>}
      {Object.keys(draft).length > 0 && <button type="submit" className="button primary">{t('q.detailsSave')}</button>}
    </form>
  );
}

/** Enquiries no account explains. They never become a letter, so answering is optional. */
export function Enquiries({ list }: { list: UnknownEnquiry[] }): ReactNode {
  const { t, lang, session, answer } = useApp();
  if (!list.length) return null;
  return (
    <section className="panel enquiries">
      <h2><Term k="enquiry">{t('q.enquiries')}</Term></h2>
      <p>{t('q.enquiryHelp')}</p>
      <ul className="plainlist">
        {list.map(({ id, item: { enquiry } }) => {
          const title = t('q.enquiry', { lender: enquiry.member_name ?? '–', date: longDate(lang, enquiry.date) });
          const now = session!.answers[id];
          return (
            <li key={id} role="group" aria-label={title} data-testid={id}>
              <h3>{title}</h3>
              <div className="picks2">
                <Pick look="keep" value="yes" on={now === 'yes'} label={t('q.enquiryYes')} then={t('q.enquiryYesThen')} onPick={() => answer(id, 'yes')} />
                <Pick look="keep" value="no" on={now === 'no'} label={t('q.enquiryNo')} then={t('q.enquiryNoThen')} onPick={() => answer(id, 'no')} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
