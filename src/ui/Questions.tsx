// One question at a time. Every answer can be changed, and "Not sure" parks the item.
import { useState } from 'react';
import { isStale } from '../core/clock';
import { parseDate } from '../core/dates';
import { analyse, disputeAnswer, isAnswered, lateMonths, needsMonths, type Answer, type Question } from '../core/flow';
import type { BorrowerInput, Flag } from '../core/types';
import { longDate, monthLabel, term } from '../i18n';
import type { TermKey } from '../i18n/glossary.en';
import { omit, useApp, type Session } from './app';
import { BackLink } from './Home';
import { EvidenceTable, Icon, kind, PaymentStrip, reasonFor, Term, Title } from './parts';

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
  const given = s.answers[q.id];
  return (
    <>
      <BackLink onBack={() => go(back ? { name: 'question', id: back.id } : { name: 'report' })} />
      <p className="quiet progress">
        {t('q.progress', { n: index + 1, of: questions.length })}{left > 0 && ` · ${t('q.left', { n: left })}`}
      </p>
      <progress max={questions.length} value={index + 1} aria-hidden="true" />
      {given && (
        <p className="quiet">{t('q.current', { answer: t(given === 'yes' ? 'q.yes' : given === 'no' ? 'q.no' : 'q.unsure') })}</p>
      )}
      <Body q={q} submit={submit} />
    </>
  );
}

type Submit = (a: Answer, change?: (x: Session) => Session) => void;

function Body({ q, submit }: { q: Question; submit: Submit }) {
  switch (q.kind) {
    case 'details': return <Details submit={submit} />;
    case 'yours': return <Yours submit={submit} />;
    case 'enquiry': return <EnquiryQ q={q} submit={submit} />;
    case 'flag': return <FlagQ flag={q.flag} id={q.id} submit={submit} />;
  }
}

function YesNo({ submit, no, yes }: { submit: Submit; yes?: string; no?: string }) {
  const { t } = useApp();
  return (
    <div className="dock answers">
      <div className="row">
        <button type="button" className="button answer" onClick={() => submit('yes')}><Icon name="check" />{yes ?? t('q.yes')}</button>
        <button type="button" className="button answer" onClick={() => submit('no')}><Icon name="cross" />{no ?? t('q.no')}</button>
      </div>
      <button type="button" className="link" onClick={() => submit('unsure')}>{t('q.unsure')}</button>
    </div>
  );
}
const Meaning = ({ k }: { k: TermKey }) => <Term k={k}>{useApp().t('q.what')}</Term>;

function FlagQ({ flag, id, submit }: { flag: Flag; id: string; submit: Submit }) {
  const { t, lang, session } = useApp();
  const s = session!;
  const account = s.report.accounts.find((a) => a.ref === flag.account);
  const months = lateMonths(flag);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>(s.months[id] ?? (s.sample ? months : []));
  const type = kind(lang, account);
  const title = (() => {
    switch (flag.error_type) {
      case 'closed_still_open': return t('q.closed_still_open', { type });
      case 'late_update_after_repayment':
        return t('q.late_update_after_repayment', { type, paid: longDate(lang, account!.date_of_last_payment) });
      case 'wrong_status': return t('q.wrong_status', { type, status: account!.credit_facility_status! });
      case 'wrong_overdue_mark': {
        if (months.length > 1) return t('q.wrong_overdue_markMany', { n: months.length });
        const mark = account!.payment_history[months[0]!]!;
        const month = monthLabel(lang, months[0]!);
        return /^\d+$/.test(mark) ? t('q.wrong_overdue_mark', { days: Number(mark), month })
          : t('q.wrong_overdue_markClass', { type, mark, month });
      }
      default: return t('q.auto');
    }
  })();
  if (picking) {
    return (
      <>
        <Title id="months">{t('q.months')}</Title>
        <p>{t('q.monthsHelp')}</p>
        <ul className="choices">
          {months.map((m) => {
            const on = picked.includes(m);
            return (
              <li key={m}>
                <button type="button" aria-pressed={on}
                  onClick={() => setPicked(on ? picked.filter((x) => x !== m) : [...picked, m].sort())}>
                  <span><b>{monthLabel(lang, m)}</b><span>{account!.payment_history[m]}</span></span>
                  {on && <Icon name="check" />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="dock">
          <button type="button" className="button primary" disabled={!picked.length} onClick={() =>
            submit('no', (x) => ({ ...x, months: { ...x.months, [id]: picked } }))}>{t('q.next')}</button>
          <button type="button" className="button plain" onClick={() => setPicking(false)}>{t('app.back')}</button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="who">{account?.member_name ?? '–'}</p>
      <Title>{title}</Title>
      {flag.detection === 'auto' && <p className="lead">{reasonFor(t, lang, flag, account)}</p>}
      {s.sample !== null && (
        <p className="demo">{t('q.demo', { answer: t(disputeAnswer(flag.error_type) === 'yes' ? 'q.yes' : 'q.no') })}</p>
      )}
      <div className="proof">
        {months.length > 0 && account && <PaymentStrip account={account} flagged={months} />}
        <EvidenceTable evidence={flag.evidence} accounts={s.report.accounts} />
        <Meaning k={MEANING[flag.error_type]} />
      </div>
      <YesNo submit={(a) => (a === 'no' && needsMonths(flag) ? setPicking(true) : submit(a))} />
    </>
  );
}

function EnquiryQ({ q, submit }: { q: Extract<Question, { kind: 'enquiry' }>; submit: Submit }) {
  const { t, lang, session } = useApp();
  const { enquiry } = q.item;
  return (
    <>
      <Title>{t('q.enquiry', { lender: enquiry.member_name ?? '–', date: longDate(lang, enquiry.date) })}</Title>
      <p>{t('q.enquiryHelp')}</p>
      <Meaning k="enquiry" />
      {session!.sample !== null && <p className="demo">{t('q.demo', { answer: t('q.enquiryNo') })}</p>}
      <YesNo submit={submit} no={t('q.enquiryNo')} />
    </>
  );
}

const DETAILS = ['name', 'date_of_birth', 'address'] as const;
type Detail = (typeof DETAILS)[number];

function Details({ submit }: { submit: Submit }) {
  const { t, lang, session } = useApp();
  const s = session!;
  const { personal, contact } = s.report;
  const [draft, setDraft] = useState<Partial<Record<Detail, string>>>(s.input.corrections ?? {});
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reported: Record<Detail, string[]> = {
    name: [personal.name ?? t('app.blank')],
    date_of_birth: [personal.date_of_birth ?? t('app.blank')],
    address: contact.addresses.length ? contact.addresses.map((a) => a.address) : [t('app.blank')],
  };
  const save = () => {
    const corrections: NonNullable<BorrowerInput['corrections']> = {};
    for (const k of DETAILS) {
      const v = draft[k]?.trim();
      if (v && !reported[k].includes(v)) corrections[k] = v;
    }
    if (!Object.keys(corrections).length) return setError(t('q.detailsNeed'));
    if (corrections.date_of_birth && parseDate(corrections.date_of_birth) === null) return setError(t('q.detailsDate'));
    submit('no', (x) => ({ ...x, input: { ...x.input, corrections } }));
  };
  const without = (x: Session): Session => ({ ...x, input: omit(x.input, 'corrections') });
  return (
    <>
      <Title id={String(editing)}>{editing ? t('q.detailsPick') : t('q.details')}</Title>
      {!editing && <p>{t('q.detailsHelp')}</p>}
      {s.sample !== null && (
        <p className="demo">{s.input.corrections && editing ? t('q.demoPicked')
          : t('q.demo', { answer: t(s.input.corrections ? 'q.detailsWrong' : 'q.detailsAll') })}</p>
      )}
      <dl className="details">
        {DETAILS.map((k) => {
          const on = draft[k] !== undefined;
          return (
            <div key={k} className={editing && on ? 'picked' : ''}>
              <dt><Term k={k} /></dt>
              {reported[k].map((v) => <dd key={v}>{v}</dd>)}
              {editing && <dd className="edit">
                <button type="button" className="button plain" aria-pressed={on} onClick={() => {
                  setError(null);
                  setDraft(on ? omit(draft, k) : { ...draft, [k]: '' });
                }}>{t('q.detailsWrong')}{on && <Icon name="check" />}</button>
                {on && <label><span>{t('q.detailsShould', { field: term(lang, k).label })}</span>
                  <input value={draft[k]} autoComplete="off" inputMode={k === 'date_of_birth' ? 'numeric' : undefined}
                    placeholder={k === 'date_of_birth' ? 'DD/MM/YYYY' : undefined}
                    onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label>}
              </dd>}
            </div>
          );
        })}
      </dl>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dock">
        {editing ? (
          <>
            <button type="button" className="button primary" onClick={save}>{t('q.next')}</button>
            <button type="button" className="button plain" onClick={() => setEditing(false)}>{t('app.back')}</button>
          </>
        ) : (
          <>
            <button type="button" className="button answer" onClick={() => submit('yes', without)}>{t('q.detailsAll')}</button>
            <button type="button" className="button answer" onClick={() => setEditing(true)}>{t('q.detailsWrong')}</button>
            <button type="button" className="link" onClick={() => submit('unsure')}>{t('q.skip')}</button>
          </>
        )}
      </div>
    </>
  );
}

function Yours({ submit }: { submit: Submit }) {
  const { t, lang, session } = useApp();
  const s = session!;
  const [picked, setPicked] = useState<string[]>(s.input.notMine ?? []);
  return (
    <>
      <Title>{t('q.yours')}</Title>
      <p>{t('q.yoursHelp')}</p>
      {s.sample !== null && (
        <p className="demo">{s.input.notMine ? t('q.demoPicked') : t('q.demo', { answer: t('q.yoursAll') })}</p>
      )}
      <ul className="choices">
        {s.report.accounts.map((a) => {
          const on = picked.includes(a.ref);
          return (
            <li key={a.ref}>
              <button type="button" aria-pressed={on}
                onClick={() => setPicked(on ? picked.filter((r) => r !== a.ref) : [...picked, a.ref])}>
                <span><b>{a.member_name ?? '–'}</b><span>{a.account_type ?? '–'} · {longDate(lang, a.date_opened)}</span></span>
                {on && <em><Icon name="cross" />{t('q.notMine')}</em>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="dock">
        <button type="button" className="button primary" onClick={() => submit(picked.length ? 'no' : 'yes', (x) => {
          const input = omit(x.input, 'notMine');
          return { ...x, input: picked.length ? { ...input, notMine: picked } : input };
        })}>{picked.length ? t('q.yoursSome', { n: picked.length }) : t('q.yoursAll')}</button>
        <button type="button" className="link" onClick={() => submit('unsure')}>{t('q.skip')}</button>
      </div>
    </>
  );
}
