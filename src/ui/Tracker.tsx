import { useState } from 'react';
import { BUREAU_EMAIL, LENDER_DAYS, OMBUDSMAN_URL, RESOLUTION_DAYS } from '../config';
import { caseClock, type Case } from '../core/cases';
import type { ClockState } from '../core/clock';
import { formatDate, parseDate } from '../core/dates';
import { calendarFile } from '../core/ics';
import { buildClaim } from '../core/letters';
import { isEmail, mailLink } from '../core/mail';
import { bySeriousness } from '../core/routes';
import { DEMO_DAY } from '../data/samples';
import { longDate, money } from '../i18n';
import { useApp } from './app';
import { ConfirmButton, CopyButton, Disclaimer, downloadFile, Icon, Tile, Title, type IconName } from './parts';

const iso = (day: number) => formatDate(day).split('/').reverse().join('-');

type Status = 'wait' | 'late' | 'fixed';
const STATUS_ICON: Record<Status, IconName> = { wait: 'clock', late: 'rupee', fixed: 'check' };
const statusOf = (c: Case, clock: ClockState): Status => (c.fixedOn !== null ? 'fixed' : clock.daysLate ? 'late' : 'wait');
export function Tracker() {
  const { t, lang, go, saved, session, analysis, update, deleteAll, today } = useApp();
  const [deleted, setDeleted] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const cases = [...saved.cases].sort((a, b) =>
    Number(a.fixedOn !== null) - Number(b.fixedOn !== null)
    || bySeriousness({ error_type: a.errorType }, { error_type: b.errorType }));
  const unsent = session ? analysis!.flags.filter((f) => f.state === 'disputed'
    && !saved.cases.some((c) => c.id === `${session.run}:${f.key}`)).length : 0;
  const open = cases.filter((c) => c.fixedOn === null)
    .map((c) => ({ c, clock: caseClock(c, Math.max(today(c.sample), c.filed)) }));
  const all = cases.map((c) => ({ c, clock: caseClock(c, Math.max(today(c.sample), c.filed)) }));
  const overdue = open.filter((x) => x.clock.daysLate > 0);
  // The nearest date still ahead of an open case: the lender's day 21, then day 30.
  const nextDate = open.filter((x) => !x.clock.daysLate)
    .map(({ c, clock }) => (Math.max(today(c.sample), c.filed) <= clock.lenderDue ? clock.lenderDue : clock.finalDue))
    .sort((a, b) => a - b)[0];
  const due = cases.reduce((n, c) => n + caseClock(c, Math.max(today(c.sample), c.filed)).amountOwed, 0);
  // One dispute is open at a time: the one chosen, else one whose time is up, else the latest sent.
  const shown = cases.find((c) => c.id === picked) ?? overdue[0]?.c ?? saved.cases.at(-1);
  const show = (c: Case) => {
    setPicked(c.id);
    // After the new card is on the page. On a phone it sits below the list.
    requestAnimationFrame(() => {
      const card = document.getElementById('case');
      if (card && card.getBoundingClientRect().top > window.innerHeight * 0.6) card.scrollIntoView({ block: 'start' });
      card?.focus({ preventScroll: true });
    });
  };
  const samples = [...new Set(cases.flatMap((c) => (c.sample === null ? [] : [c.sample])))];
  return (
    <>
      <Title>{t('tracker.title')}</Title>
      {deleted && <p className="notice" role="status">{t('tracker.deleted')}</p>}
      {!cases.length && (
        <section className="calm empty">
          <span className="mark"><Icon name="clock" /></span>
          <div><h2>{t('tracker.empty')}</h2><p>{t('tracker.emptyText')}</p></div>
          <div className="row">
            <button type="button" className="button primary" onClick={() => go({ name: 'samples' })}>{t('home.sample')}</button>
            <button type="button" className="button plain" onClick={() => go({ name: 'upload' })}>{t('home.upload')}</button>
          </div>
        </section>
      )}
      {cases.length > 0 && (
        <section className="focus nextstep">
          <div className="says">
            <h2>{t('tracker.nextStep')}</h2>
            {/* A dispute whose time is up comes before letters still to send. */}
            {overdue[0] ? (
              <>
                <p>{t('tracker.nextAsk', { who: overdue[0].c.lender ?? t('details.title') })}</p>
                <button type="button" className="button primary" onClick={() => show(overdue[0]!.c)}>{t('tracker.nextGo')}<Icon name="next" /></button>
              </>
            ) : unsent > 0 ? (
              <>
                <p>{t('tracker.more', { n: unsent })}</p>
                <button type="button" className="button primary" onClick={() => go({ name: 'result' })}>{t('tracker.moreGo')}<Icon name="next" /></button>
              </>
            ) : <p>{nextDate === undefined ? t('tracker.nextDone') : t('tracker.nextWait', { date: longDate(lang, nextDate) })}</p>}
            {overdue[0] && unsent > 0 && (
              <button type="button" className="link" onClick={() => go({ name: 'result' })}>{t('tracker.more', { n: unsent })} {t('tracker.moreGo')}</button>
            )}
          </div>
          <dl className="tiles">
            <Tile label={t('tracker.openCases')} value={open.length} />
            <Tile label={t('tracker.nextDate')} value={nextDate === undefined ? t('tracker.noDate') : longDate(lang, nextDate)} />
            <Tile label={t('tracker.lateMoney')} value={money(due)} />
          </dl>
        </section>
      )}
      {samples.map((id) => {
        const first = Math.min(...cases.filter((c) => c.sample === id).map((c) => c.filed));
        const now = DEMO_DAY + (saved.jump[id] ?? 0);
        return (
          <section key={id} className="jump" data-testid="jump">
            <div><h2>{t('tracker.jump')}{samples.length > 1 && ` (${t('app.sample')} ${id})`}</h2><p>{t('tracker.jumpText')}</p></div>
            <div className="row">
              {[0, LENDER_DAYS, RESOLUTION_DAYS + 1, RESOLUTION_DAYS + 10].map((n) => (
                <button key={n} type="button" aria-pressed={now === first + n} onClick={() =>
                  update((s) => ({ ...s, jump: { ...s.jump, [id]: first + n - DEMO_DAY } }))}>
                  {n ? t('tracker.jumpDay', { n }) : t('tracker.jumpBack')}</button>
              ))}
            </div>
          </section>
        );
      })}
      {shown && (
        <div className={`trackboard${all.length > 1 ? '' : ' single'}`}>
          {/* With one dispute there is nothing to pick from. */}
          {all.length > 1 && <Lanes all={all} shown={shown.id} show={show} />}
          <CaseCard key={shown.id} c={shown} />
        </div>
      )}
      {cases.length > 0 && (
        <button type="button" className="button plain another" onClick={() => go({ name: 'home' })}>{t('tracker.new')}</button>
      )}
      <details className="data">
        <summary>{t('tracker.data')}</summary>
        <p>{t('tracker.dataText')}</p>
        <div className="row">
        {cases.length > 0 && (
          <button type="button" className="button plain" onClick={() => downloadFile('dispute-tracker.json',
            JSON.stringify({ version: saved.version, exported: formatDate(Math.floor(Date.now() / 86_400_000)), cases: saved.cases }, null, 2),
            'application/json')}>{t('tracker.export')}</button>
        )}
        <ConfirmButton label={t('tracker.delete')} sure={t('tracker.deleteSure')} onConfirm={() => {
          deleteAll();
          setDeleted(true);
        }} />
        </div>
      </details>
    </>
  );
}

/** Every dispute on one scale, so the one that needs attention stands out. */
function Lanes({ all, shown, show }: { all: { c: Case; clock: ClockState }[]; shown: string; show: (c: Case) => void }) {
  const { t } = useApp();
  const end = Math.max(RESOLUTION_DAYS, ...all.map((x) => x.clock.dayNumber));
  return (
    <section className="panel lanes">
      <h2>{t('tracker.lanes')}</h2>
      <ul>
        {all.map(({ c, clock }) => {
          const day = clock.dayNumber;
          const part = (from: number, to: number) => ({ x: from, width: Math.max(0, Math.min(day, to) - from) });
          return (
            <li key={c.id}><button type="button" aria-pressed={c.id === shown} onClick={() => show(c)}>
              <span><b>{c.lender ?? t('details.title')}</b><small className={statusOf(c, clock)}>{c.fixedOn !== null ? t('tracker.st.fixed')
                : clock.daysLate ? t('tracker.laneLate', { n: clock.daysLate })
                  : t('tracker.laneWait', { n: day, left: clock.daysLeft ? t('tracker.daysLeft', { n: clock.daysLeft }) : t('tracker.lastDay') })}</small></span>
              <span className="quiet">{t(`err.${c.errorType}`)}</span>
              <svg viewBox={`0 0 ${end} 1`} preserveAspectRatio="none" aria-hidden="true">
                <rect className="base" width={end} height="1" />
                <rect className="lender" {...part(0, LENDER_DAYS)} height="1" />
                <rect className="bureau" {...part(LENDER_DAYS, RESOLUTION_DAYS)} height="1" />
                <rect className="late" {...part(RESOLUTION_DAYS, end)} height="1" />
                <line x1={LENDER_DAYS} x2={LENDER_DAYS} y2="1" /><line x1={RESOLUTION_DAYS} x2={RESOLUTION_DAYS} y2="1" />
              </svg>
            </button></li>
          );
        })}
      </ul>
      <ul className="legend">
        <li className="lender">{t('tracker.laneKey1')}</li><li className="bureau">{t('tracker.laneKey2')}</li><li className="late">{t('tracker.laneKey3')}</li>
      </ul>
    </section>
  );
}

function CaseCard({ c }: { c: Case }) {
  const { t, lang, update, today } = useApp();
  const now = Math.max(today(c.sample), c.filed);
  const clock = caseClock(c, now);
  const late = clock.daysLate > 0;
  const who = c.lender ?? t('details.title');
  const status = statusOf(c, clock);
  const [closing, setClosing] = useState(false);
  const [notFixed, setNotFixed] = useState(false);
  const [fixedOn, setFixedOn] = useState(iso(now));
  const [error, setError] = useState<string | null>(null);
  const edit = (change: Partial<Case>) =>
    update((s) => ({ ...s, cases: s.cases.map((x) => (x.id === c.id ? { ...x, ...change } : x)) }));
  const close = () => {
    const day = parseDate(fixedOn);
    if (day === null || day < c.filed || day > now) return setError(t('tracker.fixedBad'));
    edit({ fixedOn: day, claim: null });
    setClosing(false);
    setError(null);
  };
  const openClosing = () => {
    setFixedOn(iso(now));
    setClosing(true);
  };
  return (
    <article className={`card case ${status}`} id="case" tabIndex={-1} data-testid={`case-${c.errorType}`}>
      <div className="casehead">
        <span className="status"><Icon name={STATUS_ICON[status]} />{t(`tracker.st.${status}`)}</span>
        <h2>{who}</h2>
        {c.sample !== null && <span className="tag">{t('app.sample')} {c.sample}</span>}
        <p>{t(`err.${c.errorType}`)}</p>
      </div>
      <p className="quiet">{t('tracker.sentLine', { date: longDate(lang, c.filed), end: longDate(lang, clock.finalDue) })} {t('tracker.ackNote')}</p>
      {c.fixedOn !== null ? (
        <p className="fixed" role="status"><Icon name="check" />{t('tracker.closedTitle', { date: longDate(lang, c.fixedOn) })} {t('tracker.closedText')}</p>
      ) : !late && (
        <div className="clock">
          <Ring clock={clock} />
          <ol className="split">
            <li className="past">{t('tracker.sentStep', { date: longDate(lang, c.filed) })}</li>
            <li className={`lender${clock.dayNumber > LENDER_DAYS ? ' past' : ''}`}>{t('tracker.lender', { date: longDate(lang, clock.lenderDue) })}</li>
            <li className="bureau">{t('tracker.bureau', { date: longDate(lang, clock.finalDue) })}</li>
          </ol>
        </div>
      )}
      {late && (
        <div className="meter" data-testid="meter">
          <b>{t(c.fixedOn === null ? 'tracker.meter' : 'tracker.meterFinal', { amount: money(clock.amountOwed) })}</b>
          <span>{t('tracker.meterMath', { n: clock.daysLate })}</span>
        </div>
      )}
      {c.fixedOn === null && !closing && (late ? (
        <div className="stack">
          <h3>{t('tracker.fixedQ')}</h3>
          <button type="button" className="choice keep" onClick={openClosing}>
            <span className="mark"><Icon name="check" /></span>
            <span><b>{t('tracker.fixedYes')}</b><small>{t('tracker.fixedYesThen')}</small></span><Icon name="next" /></button>
          <button type="button" className="choice dispute" aria-pressed={notFixed || c.claim !== null} onClick={() => setNotFixed(true)}>
            <span className="mark"><Icon name="rupee" /></span>
            <span><b>{t('tracker.fixedNo')}</b><small>{t('tracker.fixedNoThen', { amount: money(clock.amountOwed) })}</small></span><Icon name="next" /></button>
        </div>
      ) : (
        <div className="stack">
          <p>{t('tracker.waitText', { date: longDate(lang, now <= clock.lenderDue ? clock.lenderDue : clock.finalDue) })}</p>
          <div className="row wide">
          <button type="button" className="button plain" onClick={openClosing}><Icon name="check" />{t('tracker.fixedEarly')}</button>
          <button type="button" className="button plain" onClick={() => downloadFile('dispute-dates.ics',
            calendarFile(c, t('tracker.event21', { who }), t('tracker.event30', { who })), 'text/calendar;charset=utf-8')}>
            <Icon name="clock" />{t('tracker.calendar')}</button>
          </div>
          <p className="quiet">{t('tracker.calendarNote')}</p>
        </div>
      ))}
      {closing && (
        <div className="closing">
          <label><span>{t('tracker.fixedOn')}</span>
            <input type="date" value={fixedOn} min={iso(c.filed)} max={iso(now)} onChange={(e) => setFixedOn(e.target.value)} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="button" className="button primary" onClick={close}>{t('tracker.save')}</button>
          <button type="button" className="link" onClick={() => setClosing(false)}>{t('app.cancel')}</button>
        </div>
      )}
      {late && !closing && (c.fixedOn !== null || notFixed || c.claim !== null)
        && <Claim key={String(notFixed)} start={notFixed} c={c} clock={clock} now={now} edit={edit} />}
      <details>
        <summary>{t('tracker.moreOptions')}</summary>
        <h3>{t('tracker.letter')}</h3>
        {[c.letters.lender, c.letters.bureau].filter((x) => x !== null).map((x, i) => (
          <div key={i}><pre lang="en" tabIndex={0}>{x}</pre><CopyButton text={x} /></div>
        ))}
      {c.fixedOn !== null
        ? <button type="button" className="link" onClick={() => edit({ fixedOn: null, claim: null })}>{t('tracker.reopen')}</button>
        : <ConfirmButton label={t('tracker.unsent')} sure={t('tracker.unsentSure')} onConfirm={() =>
            update((s) => ({ ...s, cases: s.cases.filter((x) => x.id !== c.id) }))} />}
      </details>
    </article>
  );
}

function Claim({ c, clock, now, edit, start }: { start: boolean; c: Case; clock: ClockState; now: number; edit: (x: Partial<Case>) => void }) {
  const { t } = useApp();
  const [open, setOpen] = useState(start || c.claim !== null);
  const [email, setEmail] = useState(c.route === 'bureau' ? BUREAU_EMAIL : '');
  const built = buildClaim({
    lender: c.lender, accountType: c.accountType, last4: c.last4, sentLetter: c.letters.lender ?? c.letters.bureau ?? '',
    filed: c.filed, today: now, fixedOn: c.fixedOn, clock,
  });
  const body = c.claim ?? built.body;
  const mail = mailLink(email, { ...built, body });
  const ready = !email.trim() || isEmail(email);
  return (
    <section className="claim">
      <p>{t('tracker.notAuto')}</p>
      <p>{t('tracker.notCovered')}</p>
      {!open && <button type="button" className="button primary" onClick={() => setOpen(true)}>{t('tracker.claim')}</button>}
      {open && (
        <>
          <h3>{t('tracker.claimTitle')}</h3>
          <label><span className="sr">{t('tracker.claimText')}</span>
            <textarea lang="en" rows={16} value={body} spellCheck={false} data-testid="claim"
              onChange={(e) => edit({ claim: e.target.value })} /></label>
          {c.claim !== null && <button type="button" className="link" onClick={() => edit({ claim: null })}>{t('letter.reset')}</button>}
          <div className="row">
            <CopyButton text={body} label={t('letter.copyAll')} />
            <button type="button" className="button plain" onClick={() =>
              downloadFile('compensation-claim.txt', body, 'text/plain;charset=utf-8')}>{t('app.download')}</button>
          </div>
          <label><span>{t('tracker.claimEmail')}</span>
            <input type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
          {!ready && <p className="error" role="status">{t('letter.badEmail')}</p>}
          {mail.short && <p className="note">{t('letter.mailShort')}</p>}
          <a className={`button primary ${ready ? '' : 'off'}`} role="link" aria-disabled={!ready} href={ready ? mail.href : undefined}><Icon name="mail" />{t('letter.openMail')}</a>
          <Disclaimer />
        </>
      )}
      <p className="quiet">{t('tracker.ombudsman')}</p>
      <p><a href={OMBUDSMAN_URL} target="_blank" rel="noreferrer noopener">{t('tracker.ombudsmanGo')}</a></p>
    </section>
  );
}

/** 30 days round the ring: 21 for the lender, then 9 for the bureau. */
function Ring({ clock }: { clock: ClockState }) {
  const { t } = useApp();
  const r = 52;
  const round = 2 * Math.PI * r;
  const part = (days: number) => (days / RESOLUTION_DAYS) * round;
  const left = clock.daysLeft ? t('tracker.daysLeft', { n: clock.daysLeft }) : t('tracker.lastDay');
  const arc = (cls: string, from: number, days: number) => days > 0 && (
    <circle className={cls} cx="64" cy="64" r={r} strokeDasharray={`${Math.max(0, part(days) - 2)} ${round}`}
      strokeDashoffset={-part(from)} />
  );
  const day = clock.dayNumber;
  return (
    <div className="ring" role="img" data-testid="ring" aria-label={t('tracker.ringLabel', { n: day, left })}>
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <g transform="rotate(-90 64 64)">
          {arc('track lender', 0, LENDER_DAYS)}
          {arc('track bureau', LENDER_DAYS, RESOLUTION_DAYS - LENDER_DAYS)}
          {arc('fill lender', 0, Math.min(day, LENDER_DAYS))}
          {arc('fill bureau', LENDER_DAYS, day - LENDER_DAYS)}
        </g>
      </svg>
      <span aria-hidden="true"><b>{t('tracker.day', { n: day })}</b><small>{t('tracker.of30')}</small><small>{left}</small></span>
    </div>
  );
}
