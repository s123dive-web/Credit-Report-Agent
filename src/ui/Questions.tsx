// One question at a time. Each choice says what it does, and every answer can be changed.
import { useState } from 'react';
import { isStale } from '../core/clock';
import { parseDate } from '../core/dates';
import { analyse, disputeAnswer, isAnswered, lateMonths, needsMonths, type Answer, type Question } from '../core/flow';
import type { BorrowerInput, Flag } from '../core/types';
import { longDate, monthLabel, term } from '../i18n';
import type { StringKey } from '../i18n/en';
import type { TermKey } from '../i18n/glossary.en';
import { omit, useApp, type Session } from './app';
import { BackLink } from './Home';
import { EvidenceTable, Icon, kind, PaymentStrip, reasonFor, Term, Title, whoFor, type IconName } from './parts';

const MEANING: Record<Flag['error_type'], TermKey> = {
  balance_after_closure: 'current_balance', late_mark_after_closure: 'payment_history',
  closing_date_before_opening_date: 'date_closed', duplicate_entry: 'duplicate', wrong_personal_details: 'name',
  closed_still_open: 'date_closed', late_update_after_repayment: 'payment_history',
  wrong_overdue_mark: 'payment_history', wrong_status: 'credit_facility_status', not_your_loan: 'member_name',
};

export function reportIsStale(s: Session, now: number): boolean {
  const day = parseDate(s.report.report_date);
  return day !== null && isStale(day, now);
}

type Outcome = 'dispute' | 'keep' | 'later';
/** What an answered question leads to, in the same words wherever it is shown. */
function outcomeOf(q: Question, s: Session): Outcome | null {
  if (!isAnswered(q, s)) return null;
  const of = q.kind === 'you' ? [s.answers.details, s.answers.yours] : [s.answers[q.id]];
  if (q.kind === 'flag') return of[0] === 'unsure' ? 'later' : of[0] === disputeAnswer(q.flag.error_type) ? 'dispute' : 'keep';
  if (q.kind === 'enquiry') return of[0] === 'yes' ? 'keep' : 'later';
  return of.includes('no') ? 'dispute' : of.includes('unsure') ? 'later' : 'keep';
}
const OUTCOME_ICON: Record<Outcome, IconName> = { dispute: 'letter', keep: 'check', later: 'clock' };

export function Questions({ id }: { id: string }) {
  const { t, go, session, analysis, answer, today } = useApp();
  const s = session!;
  const { questions } = analysis!;
  const index = questions.findIndex((q) => q.id === id);
  const q = questions[index];
  if (!q || reportIsStale(s, today(s.sample))) {
    return (
      <>
        <BackLink onBack={() => go({ name: 'report' })} />
        <Title>{t('report.title')}</Title>
        <button type="button" className="button primary" onClick={() => go({ name: 'report' })}>{t('app.back')}</button>
      </>
    );
  }
  const submit = (a: Answer, change: (x: Session) => Session = (x) => x) => {
    answer(q.id, a, change);
    // The same change, worked out here to know where to go: an answer can add or remove questions.
    const next = change({ ...s, answers: { ...s.answers, [q.id]: a } });
    const list = analyse(next).questions;
    const at = list.findIndex((x) => x.id === q.id);
    const open = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((x) => !isAnswered(x, next));
    go(open ? { name: 'question', id: open.id } : { name: 'result' });
  };
  const back = questions[index - 1];
  const left = questions.length - index - 1;
  const nameOf = (x: Question) => (x.kind === 'you' ? t('q.youShort')
    : x.kind === 'enquiry' ? x.item.enquiry.member_name ?? '–'
      : whoFor(t, s.report.accounts.find((a) => a.ref === x.flag.account)));
  const last = back && outcomeOf(back, s);
  return (
    <>
      <div className="track">
        <div className="where">
          <BackLink onBack={() => go(back ? { name: 'question', id: back.id } : { name: 'report' })} />
          <p className="quiet progress">
            {t('q.progress', { n: index + 1, of: questions.length })}{left > 0 && <span> · {t('q.left', { n: left })}</span>}
          </p>
        </div>
        <div className="segs" aria-hidden="true">
          {questions.map((x, i) => <i key={x.id} className={i === index ? 'now' : outcomeOf(x, s) ? 'done' : ''} />)}
        </div>
        {last && <p className="saved" role="status"><Icon name={OUTCOME_ICON[last]} /><span><b>{nameOf(back)}:</b> {t(`q.out.${last}`)}</span></p>}
      </div>
      <div className="qbody">
        <div className="qmain"><Body q={q} submit={submit} /></div>
        <nav className="trail" aria-label={t('q.trail')}>
          <h2>{t('q.trail')}</h2>
          <ol>
            {questions.map((x, i) => {
              const out = outcomeOf(x, s);
              return (
                <li key={x.id}>
                  <button type="button" aria-current={x.id === id ? 'step' : undefined} onClick={() => go({ name: 'question', id: x.id })}>
                    <span className={`num ${out ?? ''}`} aria-hidden="true">{out ? <Icon name={OUTCOME_ICON[out]} /> : i + 1}</span>
                    <span><b>{nameOf(x)}</b><small>{out ? t(`q.out.${out}`) : x.kind === 'flag' ? t(`err.${x.flag.error_type}`) : t('q.out.open')}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </>
  );
}

type Submit = (a: Answer, change?: (x: Session) => Session) => void;

function Body({ q, submit }: { q: Question; submit: Submit }) {
  switch (q.kind) {
    case 'you': return <You submit={submit} />;
    case 'enquiry': return <EnquiryQ q={q} submit={submit} />;
    case 'flag': return <FlagQ flag={q.flag} id={q.id} submit={submit} />;
  }
}

/** One answer as a full-width card: what the borrower is saying, then what the app will do about it. */
function Choice({ value, kind: look, label, then, id, demo, onPick }: {
  value: Answer; kind: Outcome; label: string; then: string; id: string; demo?: boolean; onPick: () => void;
}) {
  const { t, session } = useApp();
  const given = session!.answers[id] === value;
  return (
    <button type="button" className={`choice ${look}`} data-answer={value} aria-pressed={given} onClick={onPick}>
      <span className="mark"><Icon name={OUTCOME_ICON[look]} /></span>
      <span><b>{label}</b><small>{then}</small>
        {given ? <em>{t('q.given')}</em> : demo && <em className="demo">{t('q.demo')}</em>}</span>
      <Icon name="next" />
    </button>
  );
}
const Meaning = ({ k }: { k: TermKey }) => <Term k={k}>{useApp().t('q.what')}</Term>;

function FlagQ({ flag, id, submit }: { flag: Flag; id: string; submit: Submit }) {
  const { t, lang, session } = useApp();
  const s = session!;
  const account = s.report.accounts.find((a) => a.ref === flag.account);
  const months = lateMonths(flag);
  const [picked, setPicked] = useState<string[]>(s.months[id] ?? (s.sample ? months : []));
  const many = needsMonths(flag);
  const type = kind(lang, account);
  const dispute = disputeAnswer(flag.error_type);
  const mark = months.length ? account!.payment_history[months[0]!]! : '';
  const byClass = flag.error_type === 'wrong_overdue_mark' && !/^\d+$/.test(mark);
  const title = (() => {
    switch (flag.error_type) {
      case 'closed_still_open': return t('q.closed_still_open', { type });
      case 'late_update_after_repayment':
        return t('q.late_update_after_repayment', { type, paid: longDate(lang, account!.date_of_last_payment) });
      case 'wrong_status': return t('q.wrong_status', { type, status: account!.credit_facility_status! });
      case 'wrong_overdue_mark': {
        if (many) return t('q.wrong_overdue_markMany', { n: months.length });
        const month = monthLabel(lang, months[0]!);
        return byClass ? t('q.wrong_overdue_markClass', { type, mark, month })
          : t('q.wrong_overdue_mark', { days: Number(mark), month });
      }
      default: return t('q.auto');
    }
  })();
  const words = flag.detection === 'auto' ? 'auto' : byClass ? 'markClass' : flag.error_type;
  const say = (side: Outcome) => t(`q.say.${words}.${side}` as StringKey);
  const notMine = () => submit('unsure', (x) => ({
    ...x, answers: { ...omit(x.answers, id), yours: 'no' }, drafts: {}, wording: {},
    input: { ...x.input, notMine: [...new Set([...(x.input.notMine ?? []), flag.account!])] },
  }));
  return (
    <>
      <div className="asking">
        <p className="who"><b>{account?.member_name ?? '–'}</b>{account?.account_type && <span>{account.account_type}</span>}</p>
        <Title>{title}</Title>
        {(flag.detection === 'auto' || flag.error_type === 'closed_still_open') && <p className="lead">{reasonFor(t, lang, flag, account)}</p>}
        {months.length > 0 && account && !many && <PaymentStrip account={account} flagged={months} />}
        {many && (
          <ul className="months">
            {months.map((m) => {
              const on = picked.includes(m);
              return (
                <li key={m}><button type="button" aria-pressed={on}
                  onClick={() => setPicked(on ? picked.filter((x) => x !== m) : [...picked, m].sort())}>
                  {on && <Icon name="check" />}<b>{monthLabel(lang, m)}</b><span>{account!.payment_history[m]}</span>
                </button></li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="dock answers">
        {many ? (
          <button type="button" className="button primary" data-answer="no" disabled={!picked.length} onClick={() =>
            submit('no', (x) => ({ ...x, months: { ...x.months, [id]: picked } }))}>
            {picked.length ? t('q.monthsGo', { n: picked.length }) : t('q.monthsNone')}</button>
        ) : (
          <Choice id={id} value={dispute} kind="dispute" label={say('dispute')} then={t('q.then.dispute')}
            demo={s.sample !== null} onPick={() => submit(dispute)} />
        )}
        <Choice id={id} value={dispute === 'yes' ? 'no' : 'yes'} kind="keep" label={many ? t('q.monthsAll') : say('keep')}
          then={t('q.then.keep')} onPick={() => submit(dispute === 'yes' ? 'no' : 'yes')} />
        <div className="row aside">
          <button type="button" className="link" onClick={() => submit('unsure')}>{t('q.unsure')}</button>
          {flag.account && <button type="button" className="link" onClick={notMine}>{t('q.notMyAccount')}</button>}
        </div>
      </div>
      <div className="proof">
        <EvidenceTable evidence={flag.evidence} accounts={s.report.accounts} />
        <Meaning k={MEANING[flag.error_type]} />
      </div>
    </>
  );
}

function EnquiryQ({ q, submit }: { q: Extract<Question, { kind: 'enquiry' }>; submit: Submit }) {
  const { t, lang, session } = useApp();
  const { enquiry } = q.item;
  return (
    <>
      <div className="asking">
        <Title>{t('q.enquiry', { lender: enquiry.member_name ?? '–', date: longDate(lang, enquiry.date) })}</Title>
        <p>{t('q.enquiryHelp')}</p>
        <Meaning k="enquiry" />
      </div>
      <div className="dock answers">
        <Choice id={q.id} value="yes" kind="keep" label={t('q.enquiryYes')} then={t('q.enquiryYesThen')} onPick={() => submit('yes')} />
        <Choice id={q.id} value="no" kind="later" label={t('q.enquiryNo')} then={t('q.enquiryNoThen')}
          demo={session!.sample !== null} onPick={() => submit('no')} />
        <div className="row aside"><button type="button" className="link" onClick={() => submit('unsure')}>{t('q.unsure')}</button></div>
      </div>
    </>
  );
}

const DETAILS = ['name', 'date_of_birth', 'address'] as const;
type Detail = (typeof DETAILS)[number];

/** Details and accounts together. Everything counts as right until the borrower taps it. */
function You({ submit }: { submit: Submit }) {
  const { t, lang, session } = useApp();
  const s = session!;
  const { personal, contact } = s.report;
  const [draft, setDraft] = useState<Partial<Record<Detail, string>>>(s.input.corrections ?? {});
  const [picked, setPicked] = useState<string[]>(s.input.notMine ?? []);
  const [error, setError] = useState<string | null>(null);
  const reported: Record<Detail, string[]> = {
    name: [personal.name ?? t('app.blank')],
    date_of_birth: [personal.date_of_birth ?? t('app.blank')],
    address: contact.addresses.length ? contact.addresses.map((a) => a.address) : [t('app.blank')],
  };
  const changes = Object.keys(draft).length + picked.length;
  const save = () => {
    const corrections: NonNullable<BorrowerInput['corrections']> = {};
    for (const k of DETAILS) {
      const v = draft[k]?.trim();
      if (draft[k] === undefined) continue;
      if (!v || (reported[k].length === 1 && reported[k].includes(v))) return setError(t('q.detailsNeed', { field: term(lang, k).label }));
      if (!reported[k].includes(v)) corrections[k] = v;
    }
    if (corrections.date_of_birth && parseDate(corrections.date_of_birth) === null) return setError(t('q.detailsDate'));
    const wrong = Object.keys(corrections).length > 0;
    submit(wrong || picked.length ? 'no' : 'yes', (x) => ({
      ...x, answers: { ...x.answers, details: wrong ? 'no' : 'yes', yours: picked.length ? 'no' : 'yes' },
      input: { ...omit(omit(x.input, 'corrections'), 'notMine'), ...(wrong ? { corrections } : {}), ...(picked.length ? { notMine: picked } : {}) },
    }));
  };
  return (
    <>
      <div className="asking">
        <Title>{t('q.you')}</Title>
        <p>{t('q.youHelp')}</p>
        {s.sample !== null && changes > 0 && <p className="demo">{t('q.demoPicked')}</p>}
      </div>
      <section>
        <h2>{t('details.title')}</h2>
        <dl className="details">
          {DETAILS.map((k) => {
            const on = draft[k] !== undefined;
            return (
              <div key={k} className={on ? 'picked' : ''}>
                <dt><Term k={k} /></dt>
                {reported[k].map((v) => <dd key={v}>{v}</dd>)}
                <dd className="edit">
                  <button type="button" className="link" aria-pressed={on} aria-label={`${t(on ? 'q.detailsUndo' : 'q.detailsWrong')}: ${term(lang, k).label}`}
                    onClick={() => {
                      setError(null);
                      setDraft(on ? omit(draft, k) : { ...draft, [k]: '' });
                    }}>{t(on ? 'q.detailsUndo' : 'q.detailsWrong')}</button>
                </dd>
                {on && <dd className="fix"><label><span>{t('q.detailsShould', { field: term(lang, k).label })}</span>
                  <input value={draft[k]} autoComplete="off" inputMode={k === 'date_of_birth' ? 'numeric' : undefined}
                    placeholder={k === 'date_of_birth' ? 'DD/MM/YYYY' : undefined}
                    onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label></dd>}
              </div>
            );
          })}
        </dl>
      </section>
      {s.report.accounts.length > 0 && (
        <section>
          <h2>{t('dash.accounts')}</h2>
          <ul className="choices">
            {s.report.accounts.map((a) => {
              const on = picked.includes(a.ref);
              return (
                <li key={a.ref}>
                  <button type="button" aria-pressed={on}
                    onClick={() => setPicked(on ? picked.filter((r) => r !== a.ref) : [...picked, a.ref])}>
                    <span><b>{a.member_name ?? '–'}</b><span>{a.account_type ?? '–'} · {longDate(lang, a.date_opened)}</span></span>
                    <em className={on ? 'on' : ''}><Icon name={on ? 'cross' : 'check'} />{t(on ? 'q.notMine' : 'q.mine')}</em>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="dock">
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="button primary" onClick={save}>{changes ? t('q.youSome', { n: changes }) : t('q.youAll')}</button>
        <button type="button" className="link" onClick={() => submit('unsure', (x) => ({
          ...x, answers: { ...x.answers, details: 'unsure', yours: 'unsure' } }))}>{t('q.skip')}</button>
      </div>
    </>
  );
}
