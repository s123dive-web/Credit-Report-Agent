// The dashboard: one verdict, what happens next, the figures, and every entry one tap from its fields.
import { useMemo, useState } from 'react';
import { isStale, reportAge } from '../core/clock';
import { parseDate } from '../core/dates';
import { isAnswered, lateMonths, type CardState, type FlagView } from '../core/flow';
import { reportStats, sampleAnswers, type Stats, type Sum } from '../core/stats';
import type { Account } from '../core/types';
import { longDate, money, monthInitial, monthLabel } from '../i18n';
import { useApp } from './app';
import { BackLink } from './Home';
import { fieldNames, Icon, MarkTerms, openState, PaymentStrip, reasonFor, STATE_ICON, Step, Term, termFor, Tile, Title, Value } from './parts';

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
  return (
    <>
      <BackLink onBack={() => go({ name: sample === null ? 'check' : 'samples' })} />
      <div className="heading">
        <Title>{t('report.title')}</Title>
        <p className="quiet">{day !== null && t('report.dated', { date: longDate(lang, day) })}</p>
      </div>
      {day === null && <p className="notice warn">{t('report.noDate')}</p>}
      {stale && (
        <section className="notice warn" data-testid="stale">
          <h2>{t('report.staleTitle')}</h2>
          <p>{t('report.stale', { n: reportAge(day, now) })}</p>
          <p>{t(flags.length ? 'report.staleFound' : 'report.staleClean')}</p>
        </section>
      )}
      <div className={`board${stale ? ' stale' : ''}`}>
        <section className="panel overview">
          <Donut counts={counts} active={active} />
          <div className="verdict" role="status" data-testid="verdict">
            <b>{t('report.verdict', { total: counts.total })}</b>
            {(['fine', 'wrong', 'ask', 'unread'] as const).filter((s) => counts[s] || s === 'fine').map((s) => (
              <button key={s} type="button" className={`count ${s}`} aria-pressed={active === s}
                onClick={() => setFilter(active === s ? null : s)}>
                <Icon name={STATE_ICON[s]} />{t(`report.${s}`, { n: counts[s] })}
              </button>
            ))}
          </div>
        </section>
        {!stale && (
          <section className="panel plan">
            <h2>{t('dash.next')}</h2>
            <ol className="steps">
              <li><Step n={1} as="h3" state={left.length ? 'now' : 'done'} title={t('dash.plan1')}>
                <p className="quiet">{left.length ? t('dash.plan1d', { n: left.length }) : t('dash.plan1done')}</p></Step></li>
              <li><Step n={2} as="h3" state={left.length ? 'next' : 'now'} title={t('dash.plan2')}>
                <p className="quiet">{t('dash.plan2d')}</p></Step></li>
              <li><Step n={3} as="h3" title={t('dash.plan3')}><p className="quiet">{t('dash.plan3d')}</p></Step></li>
            </ol>
            {sample !== null && left.length > 0 && (
              <div className="shortcut">
                <button type="button" className="button plain" onClick={() => {
                  setSession(sampleAnswers);
                  go({ name: 'result' });
                }}>{t('dash.fill')}</button>
                <p className="quiet">{t('dash.fillNote')}</p>
              </div>
            )}
          </section>
        )}
        <Figures stats={stats} />
        <Payments stats={stats} accounts={report.accounts} />
      </div>
      <section className="entries">
        <div className="heading">
          <h2>{t('dash.accounts')}</h2>
          {active && <button type="button" className="link" onClick={() => setFilter(null)}>{t('report.all')}</button>}
        </div>
        {flags.some((f) => f.flag.account === null && f.state !== 'correct') && !active && (
          <p className="notice inline"><Icon name="cross" /> {t('report.details')}</p>
        )}
        <ul className="cards">
          {[...shown].sort((a, b) => ORDER.indexOf(cards[a.ref]!) - ORDER.indexOf(cards[b.ref]!))
            .map((a) => <li key={a.ref}><Card account={a} state={cards[a.ref]!} flags={flags.filter((f) => f.flag.account === a.ref)} /></li>)}
        </ul>
        <button type="button" className="link" onClick={() => go({ name: 'check' })}>{t('dash.fix')}</button>
      </section>
      <div className="dock">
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
    </>
  );
}

/** How the entries split. The counts beside it say the same in words, so this is hidden from screen readers. */
function Donut({ counts, active }: { counts: Record<CardState | 'total', number>; active: CardState | null }) {
  const { t } = useApp();
  const r = 48;
  const round = 2 * Math.PI * r;
  const parts = ORDER.filter((s) => counts[s]);
  const gap = parts.length > 1 ? 4 : 0;
  const before = (s: CardState) => parts.slice(0, parts.indexOf(s)).reduce((n, x) => n + counts[x], 0);
  return (
    <div className="donut" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <g transform="rotate(-90 60 60)">
          <circle className="base" cx="60" cy="60" r={r} />
          {parts.map((s) => (
            <circle key={s} className={`${s}${active && active !== s ? ' dim' : ''}`} cx="60" cy="60" r={r}
              strokeDasharray={`${(counts[s] / counts.total) * round - gap} ${round}`}
              strokeDashoffset={-(before(s) / counts.total) * round} />
          ))}
        </g>
      </svg>
      <span>{counts.wrong + counts.ask + counts.unread}<small>{t('dash.toCheck')}</small></span>
    </div>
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

function Card({ account: a, state, flags }: { account: Account; state: CardState; flags: FlagView[] }) {
  const { t, lang, session, analysis } = useApp();
  const unread = analysis!.unreadable.find((u) => u.account === a.ref);
  const notes = session!.aiNotes[a.ref] ?? [];
  const lines = flags.map((f) => {
    const reason = reasonFor(t, lang, f.flag, a);
    return f.state === 'open' ? reason
      : `${reason} ${t(f.state === 'disputed' ? 'card.confirmed' : f.state === 'correct' ? 'card.correct' : 'card.parked')}`;
  });
  const whole = a.credit_limit ?? a.sanctioned_amount;
  const share = whole && a.current_balance !== null && a.current_balance <= whole ? a.current_balance / whole : null;
  return (
    <article className={`acct state-${state}`} data-testid={`card-${a.ref}`} data-state={state}>
      <details>
        <summary>
          <span className="badge"><Icon name={STATE_ICON[state]} />{t(`card.${state}`)}</span>
          <h3>{a.member_name ?? '–'}</h3>
          <span className="kind">{a.account_type ?? '–'} · {t(`card.${openState(a)}`)}</span>
          <span className="amount">{a.current_balance === null ? t('card.noBalance') : t('card.balance', { amount: money(a.current_balance) })}
            {share !== null && whole !== null && (
              <small>{t('dash.of', { total: money(whole) })}</small>
            )}</span>
          {share !== null && <progress aria-hidden="true" max={1} value={share} />}
          {lines.map((l) => <span key={l} className="reason">{l}</span>)}
          {notes.map((n) => <span key={n.reason} className="reason">{t('card.check', { reason: n.reason })}</span>)}
          {unread && <span className="reason">{t('card.unreadReason', { fields: fieldNames(lang, unread.fields) })}</span>}
          {!lines.length && !notes.length && !unread && <span className="reason ok">{t('card.fineReason')}</span>}
          <PaymentStrip account={a} flagged={flags.flatMap((f) => lateMonths(f.flag))} />
          <span className="open">{t('card.see')}</span>
        </summary>
        <MarkTerms account={a} />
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
