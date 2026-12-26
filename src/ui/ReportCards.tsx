// The dashboard: the verdict and the one next action, what needs a look, then the figures.
import { useEffect, useMemo, useState } from 'react';
import { isStale, reportAge } from '../core/clock';
import { parseDate } from '../core/dates';
import { disputeAnswer, lateMonths, type CardState, type FlagView } from '../core/flow';
import { reportStats, sampleAnswers, type Stats, type Sum } from '../core/stats';
import type { Account } from '../core/types';
import { longDate, money, monthInitial, monthLabel } from '../i18n';
import { AI_ON } from '../ai/switch';
import { Ask, askId, DETAILS_KEY, DetailsForm, Enquiries } from './Answers';
import { useApp } from './app';
import { BackLink } from './Home';
import { PickPdf } from './pdfFile';
import { countEntries, Donut, fieldNames, Icon, MarkTerms, openState, PaymentStrip, reasonFor, STATE_ICON, Term, termFor, Tile, Title, Value } from './parts';

const ORDER: CardState[] = ['wrong', 'ask', 'unread', 'fine'];

export function ReportCards({ at }: { at?: string }) {
  const { t, lang, go, session, saved, analysis, today, setSession, answer } = useApp();
  const [filter, setFilter] = useState<CardState | null>(null);
  const { report, sample } = session!;
  const { counts, cards, flags, unknown } = analysis!;
  const stats = useMemo(() => reportStats(report), [report]);
  const day = parseDate(report.report_date);
  const now = today(sample);
  const stale = day !== null && isStale(day, now);
  const ranked = [...flags].sort((a, b) => Number(b.flag.detection === 'auto') - Number(a.flag.detection === 'auto'));
  const open = ranked.filter((f) => f.state === 'open');
  const unsent = (f: FlagView) => !saved.cases.some((c) => c.id === `${session!.run}:${f.key}`);
  const letters = flags.filter((f) => f.state === 'disputed' && unsent(f)).length;
  // What the report itself contradicts. The rest depends on what the borrower remembers, so each is asked on its own.
  const sure = open.filter((f) => f.flag.detection === 'auto');
  const active = filter && counts[filter] ? filter : null;
  const shown = report.accounts.filter((a) => !active || cards[a.ref] === active);
  // Most serious first. An answer never moves a card, so the next one stays where it was.
  const place = (a: Account) => ranked.findIndex((f) => f.flag.account === a.ref) + 1 || Infinity;
  const plain = (a: Account) => place(a) === Infinity && cards[a.ref] === 'fine';
  const look = shown.filter((a) => !plain(a)).sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
  const fine = shown.filter(plain);
  const own = flags.find((f) => f.key === DETAILS_KEY);
  // Brings one finding to the top of the screen: from another page, or because a tap created it.
  const [target, setTarget] = useState(at ? { key: at } : null);
  useEffect(() => {
    if (!target) return;
    const el = document.getElementById(askId(target.key));
    el?.focus({ preventScroll: true });
    // The first finding of an entry comes with the entry's name.
    const first = el?.parentElement?.querySelector('.finding') === el;
    (first ? el?.parentElement : el)?.scrollIntoView({ block: 'start' });
  }, [target]);
  const notMine = (a: Account) => {
    const key = `${a.ref}:not_your_loan`;
    setFilter(null);
    answer(key, 'yes', (x) => ({
      ...x, drafts: {}, wording: {}, answers: Object.fromEntries(Object.entries(x.answers).filter(([k]) => k === key || !k.startsWith(`${a.ref}:`))),
      input: { ...x.input, notMine: [...new Set([...(x.input.notMine ?? []), a.ref])] },
    }));
    setTarget({ key });
  };
  // The next step is the letter itself. The list of results comes first only when it says something no letter does.
  const onward = (justSaid: FlagView[] = []) => {
    const next = flags.find((f) => (f.state === 'disputed' || justSaid.includes(f)) && unsent(f));
    const told = unknown.some(({ id }) => session!.answers[id] === 'no');
    go(next && !told ? { name: 'letter', id: next.key } : { name: 'result' });
  };
  const check = counts.wrong + counts.ask + counts.unread;
  const card = (a: Account) => (
    <li key={a.ref}><Card account={a} state={cards[a.ref]!} stale={stale} flags={flags.filter((f) => f.flag.account === a.ref)}
      onNotMine={() => notMine(a)} /></li>
  );
  return (
    <>
      <div className="where">
        <BackLink onBack={() => go({ name: sample === null ? 'home' : 'samples' })} />
        {day !== null && <p className="quiet">{t('report.dated', { date: longDate(lang, day) })}</p>}
      </div>
      <section className={`focus overview${stale ? ' stale' : ''}`} data-testid={stale ? 'stale' : undefined}>
        {!stale && <Donut parts={ORDER.map((kind) => ({ kind, n: counts[kind] }))} dim={active} middle={check} note={t('dash.toCheck')} />}
        <div className="says">
          <Title>{stale ? t('report.staleTitle') : check ? t('dash.head', { n: check, total: counts.total }) : t('dash.headFine', { n: counts.total })}</Title>
          {stale && AI_ON && <p>{t('home.privacy')}</p>}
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
        {stale ? (
          <div className="go">
            <div className="row">
              <PickPdf look="primary" label={t('report.uploadFresh')} />
              <button type="button" className="button plain" onClick={() => go({ name: 'samples' })}>{t('report.tryAnother')}</button>
            </div>
          </div>
        ) : sample !== null && flags.length > 0 && (
          <div className="go">
            <div className="shortcut">
              <button type="button" className="link" onClick={() => {
                setSession(sampleAnswers);
                go({ name: 'result' });
              }}>{t('dash.fill')}</button>
              <p>{t('dash.fillNote')}</p>
            </div>
          </div>
        )}
      </section>
      {/* The next step: under the headline, then at the top of the screen while the findings are answered. Never at the bottom. */}
      {!stale && (
        <div className={`nextbar${open.length ? '' : ' ready'}`} data-testid="nextbar">
          <div className="done">
            <p role="status">{!flags.length ? t('report.nothing') : open.length ? t('report.answered', { done: flags.length - open.length, n: flags.length })
              : letters ? t('report.ready', { n: letters }) : t('report.allAnswered')}</p>
            {letters > 0 && open.length > 0 && (
              <button type="button" className="link" onClick={() => onward()}>{t('report.skipTo', { n: letters })}</button>
            )}
          </div>
          {open.length > 0 ? (
            <button type="button" className="button primary" onClick={() => {
              setFilter(null);
              setTarget({ key: open[0]!.key });
            }}>{t(open.length < flags.length ? 'report.nextFinding' : 'report.start', { n: open.length })}<Icon name="down" /></button>
          ) : (
            <button type="button" className="button primary" onClick={() => onward()}>
              {t(letters ? 'report.send' : 'report.toResult', { n: letters })}<Icon name="next" /></button>
          )}
        </div>
      )}
      {/* What was read, in place of a stop to confirm it. */}
      {sample === null && (
        <div className="notice readline">
          <p role="status">{t('report.read', countEntries(t, report.accounts))}{session!.aiDown && ` ${t(session!.aiOff ? 'upload.aiDown' : 'upload.aiSome')}`}</p>
          <button type="button" className="link" onClick={() => go({ name: 'check' })}>{t('report.readFix')}</button>
        </div>
      )}
      {day === null && <p className="notice warn">{t('report.noDate')}</p>}
      <div className="board">
        <section className="entries">
          <div className="titlerow">
            <h2>{t('dash.accounts')}</h2>
            {active && <button type="button" className="link" onClick={() => setFilter(null)}>{t('report.all')}</button>}
          </div>
          {!stale && !active && sure.length > 1 && (
            <button type="button" className="button plain all" onClick={() => {
              setSession((x) => ({ ...x, answers: { ...x.answers, ...Object.fromEntries(sure.map((f) => [f.key, disputeAnswer(f.flag.error_type)])) } }));
              if (sure.length === open.length) onward(sure);
            }}><Icon name="check" />{t('report.allWrong', { n: sure.length })}</button>
          )}
          {(look.length > 0 || own) && (
            <ul className="cards">
              {own && !active && <li key="details"><Details view={own} stale={stale} onSaved={() => setTarget({ key: DETAILS_KEY })} /></li>}
              {look.map(card)}
            </ul>
          )}
          {(fine.length > 0 || !own) && (
            <ul className="rows" aria-label={t('card.fine')}>
              {fine.map(card)}
              {!own && !active && !stale && <li key="details"><Details stale={stale} onSaved={() => setTarget({ key: DETAILS_KEY })} /></li>}
            </ul>
          )}
          {!stale && !active && <Enquiries list={unknown} />}
          {sample !== null && <button type="button" className="link" onClick={() => go({ name: 'check' })}>{t('dash.fix')}</button>}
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

/** The borrower's own details: a card once something is marked wrong, a short row until then. */
function Details({ view, stale, onSaved }: { view?: FlagView; stale: boolean; onSaved: () => void }) {
  const { t, session } = useApp();
  const state: CardState = !view || view.state === 'correct' ? 'fine' : view.state === 'parked' ? 'ask' : 'wrong';
  return (
    <article className={`acct state-${state}`} data-testid="card-details" data-state={state}>
      <details>
        <summary>
          <span className="mark"><Icon name="person" /></span>
          <span className="id"><h3>{t('details.title')}</h3><span className="kind">{session!.report.personal.name ?? '–'}</span></span>
          <span className="more" aria-hidden="true" />
          {view && <span className="why"><b>{t(`card.${state}`)}</b></span>}
        </summary>
        {!stale && <DetailsForm key={view ? 'marked' : 'plain'} onSaved={onSaved} />}
      </details>
      {view && !stale && <Ask view={view} />}
    </article>
  );
}

function Card({ account: a, state, flags, stale, onNotMine }: {
  account: Account; state: CardState; flags: FlagView[]; stale: boolean; onNotMine: () => void;
}) {
  const { t, lang, session, analysis } = useApp();
  const unread = analysis!.unreadable.find((u) => u.account === a.ref);
  const notes = session!.aiNotes[a.ref] ?? [];
  // Too old to dispute from: say what was found, and ask nothing.
  const lines = stale ? flags.map((f) => reasonFor(t, lang, f.flag, a)) : [];
  const late = stale ? flags.flatMap((f) => lateMonths(f.flag)) : [];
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
          {state === 'fine' && !why.length && !flags.length ? <span className="sr">{t('card.fine')}</span> : (
            <span className="why">
              <b>{t(`card.${state}`)}</b>
              {why.map((l) => <span key={l}>{l}</span>)}
              {late.length > 0 && <PaymentStrip account={a} flagged={late} />}
            </span>
          )}
        </summary>
        <div className="inside">
          <PaymentStrip account={a} />
          <MarkTerms account={a} />
          <table className="evidence"><tbody>
            {FIELDS.map((f) => (
              <tr key={f}><th scope="row"><Term k={termFor(f, a)} /></th>
                <td>{a.unread?.includes(f) ? t('card.unread') : <Value field={f} value={a[f]} />}</td></tr>
            ))}
          </tbody></table>
          {!stale && !flags.length && <button type="button" className="link" onClick={onNotMine}>{t('q.notMyAccount')}</button>}
        </div>
      </details>
      {!stale && flags.map((f) => <Ask key={f.key} view={f} account={a} onNotMine={onNotMine} />)}
    </article>
  );
}
