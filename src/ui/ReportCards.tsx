import { useState } from 'react';
import { isStale, reportAge } from '../core/clock';
import { parseDate } from '../core/dates';
import { isAnswered, type CardState, type FlagView } from '../core/flow';
import type { Account } from '../core/types';
import { longDate, money } from '../i18n';
import { useApp } from './app';
import { BackLink } from './Home';
import { fieldNames, Icon, openState, PaymentStrip, reasonFor, STATE_ICON, Term, termFor, Title, Value } from './parts';

const ORDER: CardState[] = ['wrong', 'ask', 'unread', 'fine'];

export function ReportCards() {
  const { t, lang, go, session, analysis, today } = useApp();
  const [filter, setFilter] = useState<CardState | null>(null);
  const { report, sample } = session!;
  const { counts, cards, flags, questions } = analysis!;
  const day = parseDate(report.report_date);
  const now = today(sample);
  const stale = day !== null && isStale(day, now);
  const left = questions.filter((q) => !isAnswered(q, session!));
  const shown = report.accounts.filter((a) => !filter || cards[a.ref] === filter);
  const active = filter && counts[filter] ? filter : null;
  return (
    <>
      <BackLink onBack={() => go({ name: 'check' })} />
      <Title>{t('report.title')}</Title>
      <p className="quiet">{day !== null && t('report.dated', { date: longDate(lang, day) })}</p>
      <div className="verdict" role="status" data-testid="verdict">
        <b>{t('report.verdict', { total: counts.total })}</b>
        {(['fine', 'wrong', 'ask', 'unread'] as const).filter((s) => counts[s] || s === 'fine').map((s) => (
          <button key={s} type="button" className={`count ${s}`} aria-pressed={active === s}
            onClick={() => setFilter(active === s ? null : s)}>
            <Icon name={STATE_ICON[s]} />{t(`report.${s}`, { n: counts[s] })}
          </button>
        ))}
      </div>
      {active && <button type="button" className="link" onClick={() => setFilter(null)}>{t('report.all')}</button>}
      {day === null && <p className="notice warn">{t('report.noDate')}</p>}
      {stale && (
        <section className="notice warn" data-testid="stale">
          <h2>{t('report.staleTitle')}</h2>
          <p>{t('report.stale', { n: reportAge(day, now) })}</p>
          <p>{t(flags.length ? 'report.staleFound' : 'report.staleClean')}</p>
        </section>
      )}
      {flags.some((f) => f.flag.account === null && f.state !== 'correct') && !active && (
        <p className="notice"><Icon name="cross" /> {t('report.details')}</p>
      )}
      <ul className="cards">
        {[...(active ? shown : report.accounts)].sort((a, b) => ORDER.indexOf(cards[a.ref]!) - ORDER.indexOf(cards[b.ref]!))
          .map((a) => <li key={a.ref}><Card account={a} state={cards[a.ref]!} flags={flags.filter((f) => f.flag.account === a.ref)} /></li>)}
      </ul>
      <div className="dock">
        {stale ? (
          <>
            <button type="button" className="button primary" onClick={() => go({ name: 'upload' })}>{t('report.uploadFresh')}</button>
            <button type="button" className="button plain" onClick={() => go({ name: 'samples' })}>{t('report.tryAnother')}</button>
          </>
        ) : left.length ? (
          <button type="button" className="button primary" onClick={() => go({ name: 'question', id: left[0]!.id })}>
            {t('report.questions', { n: left.length })}
          </button>
        ) : (
          <button type="button" className="button primary" onClick={() => go({ name: 'result' })}>{t('report.toResult')}</button>
        )}
      </div>
    </>
  );
}

const FIELDS = ['account_number', 'ownership', 'date_opened', 'date_of_last_payment', 'date_closed',
  'date_reported_and_certified', 'credit_limit', 'sanctioned_amount', 'current_balance', 'amount_overdue',
  'emi_amount', 'credit_facility_status'] as const;

function Card({ account: a, state, flags }: { account: Account; state: CardState; flags: FlagView[] }) {
  const { t, lang, session, analysis } = useApp();
  const unread = analysis!.unreadable.find((u) => u.account === a.ref);
  const notes = session!.aiNotes[a.ref] ?? [];
  const lines = flags.map((f) => {
    const reason = reasonFor(t, lang, f.flag, a);
    return f.state === 'open' ? reason
      : `${reason} ${t(f.state === 'disputed' ? 'card.confirmed' : f.state === 'correct' ? 'card.correct' : 'card.parked')}`;
  });
  return (
    <article className={`card state-${state}`} data-testid={`card-${a.ref}`} data-state={state}>
      <p className="badge"><Icon name={STATE_ICON[state]} />{t(`card.${state}`)}</p>
      <h2>{a.member_name ?? '–'}</h2>
      <p>{a.account_type ?? '–'} · {t(`card.${openState(a)}`)}<br />
        {a.current_balance === null ? t('card.noBalance') : t('card.balance', { amount: money(a.current_balance) })}</p>
      {lines.map((l) => <p key={l} className="reason">{l}</p>)}
      {notes.map((n) => <p key={n.reason} className="reason">{t('card.check', { reason: n.reason })}</p>)}
      {unread && <p className="reason">{t('card.unreadReason', { fields: fieldNames(lang, unread.fields) })}</p>}
      {!lines.length && !notes.length && !unread && <p className="reason">{t('card.fineReason')}</p>}
      <p className="striphead"><Term k="payment_history">{t('strip12.title')}</Term></p>
      <PaymentStrip account={a} />
      <details>
        <summary>{t('card.see')}</summary>
        <table className="evidence"><tbody>
          {FIELDS.map((f) => (
            <tr key={f}><th scope="row"><Term k={termFor(f, a)} /></th>
              <td>{a.unread?.includes(f) ? t('card.unread') : <Value field={f} value={a[f]} />}</td></tr>
          ))}
        </tbody></table>
      </details>
    </article>
  );
}
