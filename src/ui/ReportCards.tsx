// The dashboard: the verdict and the one next action, what needs a look, then the figures.
import { useMemo, useState } from 'react';
import { isStale, reportAge } from '../core/clock';
import { parseDate } from '../core/dates';
import { isAnswered, lateMonths, type CardState, type FlagView } from '../core/flow';
import { reportStats, sampleAnswers, type Stats, type Sum } from '../core/stats';
import type { Account } from '../core/types';
import { longDate, money, monthInitial, monthLabel } from '../i18n';
import { useApp } from './app';
import { BackLink } from './Home';
import { Donut, fieldNames, Icon, MarkTerms, openState, PaymentStrip, questionFor, reasonFor, STATE_ICON, Term, termFor, Tile, Title, Value } from './parts';

const ORDER: CardState[] = ['wrong', 'ask', 'unread', 'fine'];

export function ReportCards() {
  const { t, lang, go, session, analysis, today, setSession } = useApp();
  const [filter, setFilter] = useState<CardState | null>(null);
  const { report, sample } = session!;
  const { counts, cards, flags, questions } = analysis!;
  const stats = useMemo(() => reportStats(report), [report]);
  const day = parseDate(report.report_date);
  const now = today(sample);
  const stale = day !== null && isStale(day, now);
  const left = questions.filter((q) => !isAnswered(q, session!));
  const active = filter && counts[filter] ? filter : null;
  const shown = report.accounts.filter((a) => !active || cards[a.ref] === active);
  const list = [...shown].sort((a, b) => ORDER.indexOf(cards[a.ref]!) - ORDER.indexOf(cards[b.ref]!));
  const check = counts.wrong + counts.ask + counts.unread;
  const card = (a: Account) => (
    <li key={a.ref}><Card account={a} state={cards[a.ref]!} stale={stale} flags={flags.filter((f) => f.flag.account === a.ref)} /></li>
  );
  const [look, fine] = [list.filter((a) => cards[a.ref] !== 'fine'), list.filter((a) => cards[a.ref] === 'fine')];
  return (
    <>
      <div className="where">
        <BackLink onBack={() => go({ name: sample === null ? 'check' : 'samples' })} />
        {day !== null && <p className="quiet">{t('report.dated', { date: longDate(lang, day) })}</p>}
      </div>
      <section className={`focus overview${stale ? ' stale' : ''}`} data-testid={stale ? 'stale' : undefined}>
        {!stale && <Donut parts={ORDER.map((kind) => ({ kind, n: counts[kind] }))} dim={active} middle={check} note={t('dash.toCheck')} />}
        <div className="says">
          <Title>{stale ? t('report.staleTitle') : check ? t('dash.head', { n: check, total: counts.total }) : t('dash.headFine', { n: counts.total })}</Title>
          {stale && <p>{t('report.stale', { n: reportAge(day, now) })} {t(flags.length ? 'report.staleFound' : 'report.staleClean')}</p>}
          <div className="verdict" role="status" data-testid="verdict">
            {ORDER.filter((s) => counts[s] || s === 'fine').map((s) => (
              <button key={s} type="button" className={`count ${s}`} aria-pressed={active === s}
                onClick={() => setFilter(active === s ? null : s)}>
                <Icon name={STATE_ICON[s]} />{t(`report.${s}`, { n: counts[s] })}
              </button>
            ))}
          </div>
        </div>
        <div className="go">
          {/* Pinned to the bottom of a phone, beside the headline on a wide screen. */}
          <div className="dock pinned">
            {stale ? (
              <div className="row">
                <button type="button" className="button primary" onClick={() => go({ name: 'upload' })}>{t('report.uploadFresh')}</button>
                <button type="button" className="button plain" onClick={() => go({ name: 'samples' })}>{t('report.tryAnother')}</button>
              </div>
            ) : left.length ? (
              <button type="button" className="button primary" onClick={() => go({ name: 'question', id: left[0]!.id })}>
                {t('report.questions', { n: left.length })}<Icon name="next" />
              </button>
            ) : (
              <button type="button" className="button primary" onClick={() => go({ name: 'result' })}>{t('report.toResult')}<Icon name="next" /></button>
            )}
          </div>
          {!stale && sample !== null && left.length > 0 && (
            <div className="shortcut">
              <button type="button" className="link" onClick={() => {
                setSession(sampleAnswers);
                go({ name: 'result' });
              }}>{t('dash.fill')}</button>
              <p>{t('dash.fillNote')}</p>
            </div>
          )}
        </div>
      </section>
      {day === null && <p className="notice warn">{t('report.noDate')}</p>}
      <div className="board">
        <section className="entries">
          <div className="titlerow">
            <h2>{t('dash.accounts')}</h2>
            {active && <button type="button" className="link" onClick={() => setFilter(null)}>{t('report.all')}</button>}
          </div>
          {flags.some((f) => f.flag.account === null && f.state !== 'correct') && !active && (
            <p className="notice inline"><Icon name="person" /> {t('report.details')}</p>
          )}
          {look.length > 0 && <ul className="cards">{look.map(card)}</ul>}
          {fine.length > 0 && <ul className="rows" aria-label={t('card.fine')}>{fine.map(card)}</ul>}
          <button type="button" className="link" onClick={() => go({ name: 'check' })}>{t('dash.fix')}</button>
        </section>
        <div className="numbers">
          <Figures stats={stats} />
          <Payments stats={stats} accounts={report.accounts} />
        </div>
      </div>
    </>
  );
}

function Figures({ stats }: { stats: Stats }) {
  const { t } = useApp();
  const amount = (s: Sum) => (s.value === null ? t('dash.none') : money(s.value));
  const note = (s: Sum) => (s.partial ? t('dash.partial') : undefined);
  return (
    <section className="panel figures">
      <h2>{t('dash.figures')}</h2>
      <dl className="tiles">
        <Tile label={<Term k="score" />} value={stats.score ?? t('dash.none')} />
        <Tile label={t('dash.balance')} value={amount(stats.balance)} note={note(stats.balance)} />
        <Tile label={t('dash.overdue')} value={amount(stats.overdue)} note={note(stats.overdue)} />
        <Tile label={t('dash.cardUse')} value={stats.cardUse === null ? t('dash.none') : `${stats.cardUse}%`} />
      </dl>
    </section>
  );
}

function Payments({ stats, accounts }: { stats: Stats; accounts: Account[] }) {
  const { t, lang } = useApp();
  const { months } = stats;
  const [picked, setPicked] = useState(() => months.findLast((m) => m.late.length)?.month ?? null);
  if (!stats.marked) return null;
  const most = Math.max(...months.map((m) => m.ok + m.late.length));
  const line = (m: Stats['months'][number]) =>
    t('dash.month', { month: monthLabel(lang, m.month), ok: m.ok, late: m.late.length });
  const now = months.find((m) => m.month === picked);
  const names = (refs: string[]) => refs.map((r) => accounts.find((a) => a.ref === r)?.member_name ?? '–').join(', ');
  return (
    <section className="panel payments">
      <h2><Term k="payment_history">{t('dash.payments')}</Term></h2>
      <p>{t('dash.onTime', { ok: stats.onTime, all: stats.marked })}</p>
      <div className="columns" role="group" aria-label={t('dash.payments')}>
        {months.map((m) => (
          <button key={m.month} type="button" aria-pressed={m.month === picked} aria-label={line(m)}
            onClick={() => setPicked(m.month)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setPicked(m.month); }}>
            {/* An SVG, because the security policy allows no inline styles. */}
            <svg viewBox={`0 0 10 ${most}`} preserveAspectRatio="none" aria-hidden="true">
              <rect className="ok" x="0" width="10" y={most - m.ok} height={m.ok} />
              <rect className="late" x="0" width="10" y={most - m.ok - m.late.length} height={m.late.length} />
              {Array.from({ length: most - 1 }, (_, i) => <line key={i} x1="0" x2="10" y1={i + 1} y2={i + 1} />)}
            </svg>
            <small aria-hidden="true">{monthInitial(lang, m.month)}</small>
          </button>
        ))}
      </div>
      <ul className="legend"><li className="ok">{t('dash.ok')}</li><li className="late">{t('dash.late')}</li></ul>
      <p className="readout" aria-live="polite">
        {now ? <><b>{line(now)}</b>{now.late.length > 0 && <span>{t('dash.who', { who: names(now.late) })}</span>}</>
          : t('dash.tapMonth')}
      </p>
    </section>
  );
}

const FIELDS = ['account_number', 'ownership', 'date_opened', 'date_of_last_payment', 'date_closed',
  'date_reported_and_certified', 'credit_limit', 'sanctioned_amount', 'current_balance', 'amount_overdue',
  'emi_amount', 'credit_facility_status'] as const;

function Card({ account: a, state, flags, stale }: { account: Account; state: CardState; flags: FlagView[]; stale: boolean }) {
  const { t, lang, session, analysis, go } = useApp();
  const open = stale ? undefined : flags.find((f) => f.state === 'open');
  const unread = analysis!.unreadable.find((u) => u.account === a.ref);
  const notes = session!.aiNotes[a.ref] ?? [];
  const lines = flags.map((f) => {
    const reason = reasonFor(t, lang, f.flag, a);
    return f.state === 'open' ? reason
      : `${reason} ${t(f.state === 'disputed' ? 'card.confirmed' : f.state === 'correct' ? 'card.correct' : 'card.parked')}`;
  });
  const late = flags.flatMap((f) => lateMonths(f.flag));
  const why = [...lines, ...notes.map((n) => t('card.check', { reason: n.reason })),
    ...(unread ? [t('card.unreadReason', { fields: fieldNames(lang, unread.fields) })] : [])];
  return (
    <article className={`acct state-${state}`} data-testid={`card-${a.ref}`} data-state={state}>
      <details>
        <summary>
          <span className="mark"><Icon name={STATE_ICON[state]} /></span>
          <span className="id"><h3>{a.member_name ?? '–'}</h3>
            <span className="kind">{a.account_type ?? '–'} · {t(`card.${openState(a)}`)}</span></span>
          <span className="amount">{a.current_balance === null ? <small>{t('card.noBalance')}</small>
            : <><small>{t('card.balanceWord')}</small>{money(a.current_balance)}</>}</span>
          <span className="more" aria-hidden="true" />
          {state === 'fine' && !why.length ? <span className="sr">{t('card.fine')}</span> : (
            <span className="why">
              <b>{t(`card.${state}`)}</b>
              {why.map((l) => <span key={l}>{l}</span>)}
              {late.length > 0 && <PaymentStrip account={a} flagged={late} />}
            </span>
          )}
        </summary>
        <div className="inside">
          {!late.length && <PaymentStrip account={a} />}
          <MarkTerms account={a} />
          <table className="evidence"><tbody>
            {FIELDS.map((f) => (
              <tr key={f}><th scope="row"><Term k={termFor(f, a)} /></th>
                <td>{a.unread?.includes(f) ? t('card.unread') : <Value field={f} value={a[f]} />}</td></tr>
            ))}
          </tbody></table>
        </div>
      </details>
      {open && (
        <button type="button" className="act" aria-label={`${t('card.act')}: ${a.member_name ?? '–'}`}
          onClick={() => go({ name: 'question', id: questionFor(open) })}>{t('card.act')}<Icon name="next" /></button>
      )}
    </article>
  );
}
