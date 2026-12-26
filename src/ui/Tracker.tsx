import { useState } from 'react';
import { BUREAU_EMAIL, LENDER_DAYS, OMBUDSMAN_URL, RESOLUTION_DAYS } from '../config';
import { caseClock, type Case } from '../core/cases';
import type { ClockState } from '../core/clock';
import { formatDate, parseDate } from '../core/dates';
import { calendarFile, calendarOf } from '../core/ics';
import { buildClaim } from '../core/letters';
import { isEmail, mailLink } from '../core/mail';
import { nextStep } from '../core/nextstep';
import { bySeriousness } from '../core/routes';
import { DEMO_DAY } from '../data/samples';
import { longDate, money } from '../i18n';
import { AI_ON } from '../ai/switch';
import { useApp } from './app';
import { usePick } from './Home';
import { PickPdf } from './pdfFile';
import { DoneNote, SentNote } from './SentNote';
import { ConfirmButton, CopyButton, copyText, Disclaimer, downloadFile, Icon, reportIsStale, Tile, Title, type IconName } from './parts';

const iso = (day: number) => formatDate(day).split('/').reverse().join('-');

type Status = 'wait' | 'late' | 'claimed' | 'fixed';
const STATUS_ICON: Record<Status, IconName> = { wait: 'clock', late: 'rupee', claimed: 'mail', fixed: 'check' };
const statusOf = (c: Case, clock: ClockState): Status => (c.fixedOn !== null ? 'fixed' : c.claimedOn !== null ? 'claimed' : clock.daysLate ? 'late' : 'wait');
export function Tracker() {
  const { t, lang, go, saved, session, analysis, update, deleteAll, today } = useApp();
  const pick = usePick();
  const [deleted, setDeleted] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** The claim just marked as sent, with its text before that. */
  const [claimed, setClaimed] = useState<{ id: string; before: string | null } | null>(null);
  /** The "marked as sent" message has done its job once something else is tapped. */
  const [moved, setMoved] = useState(false);
  const [kept, setKept] = useState<Record<string, string | null>>({});
  const cases = [...saved.cases].sort((a, b) =>
    Number(a.fixedOn !== null) - Number(b.fixedOn !== null)
    || bySeriousness({ error_type: a.errorType }, { error_type: b.errorType }));
  const unsent = session && !reportIsStale(session.report, today(session.sample)) ? analysis!.flags.filter((f) => f.state === 'disputed'
    && !saved.cases.some((c) => c.id === `${session.run}:${f.key}`)) : [];
  const all = cases.map((c) => {
    const now = Math.max(today(c.sample), c.filed);
    return { c, today: now, clock: caseClock(c, now) };
  });
  const open = all.filter((x) => x.c.fixedOn === null);
  const due = all.reduce((n, x) => n + x.clock.amountOwed, 0);
  const step = nextStep(all, { letters: unsent.length, shown: picked, claiming, skipped });
  const waiting = nextStep(all, { letters: 0, claiming: [], skipped: all.map((x) => x.c.id) });
  const nextDate = 'until' in waiting ? waiting.until : undefined;
  // One dispute is open at a time: the one chosen, else the one the next step is about, else the latest sent.
  const shown = cases.find((c) => c.id === picked) ?? ('c' in step ? step.c : saved.cases.at(-1));
  const nextLetter = () => go({ name: 'letter', id: unsent[0]!.key });
  const edit = (c: Case, change: Partial<Case>) =>
    update((s) => ({ ...s, cases: s.cases.map((x) => (x.id === c.id ? { ...x, ...change } : x)) }));
  // A claim the borrower has edited comes back if the case is reopened.
  const close = (c: Case) => {
    setMoved(true);
    setClaimed(null);
    if (c.claim !== null && c.claimedOn === null) setKept((k) => ({ ...k, [c.id]: c.claim }));
    setPicked(c.id);
    edit(c, { fixedOn: Math.max(today(c.sample), c.filed), claim: c.claimedOn === null ? null : c.claim });
  };
  const claim = (c: Case) => {
    setMoved(true);
    setClaimed(null);
    setPicked(c.id);
    if (c.fixedOn === null) setClaiming((x) => [...x.filter((id) => id !== c.id), c.id]);
    requestAnimationFrame(() => {
      const el = document.getElementById('claim');
      el?.scrollIntoView({ block: 'start' });
      el?.focus({ preventScroll: true });
    });
  };
  // The text is kept as it was sent, and the page moves on to whatever is next.
  const claimSent = (c: Case, body: string) => {
    setClaimed({ id: c.id, before: c.claim });
    setPicked(null);
    edit(c, { claim: body, claimedOn: Math.max(today(c.sample), c.filed) });
    window.scrollTo(0, 0);
  };
  const said = claimed && cases.find((c) => c.id === claimed.id && c.claimedOn !== null);
  const show = (c: Case) => {
    setPicked(c.id);
    // After the new card is on the page. On a phone it sits below the list.
    requestAnimationFrame(() => {
      const card = document.getElementById('case');
      if (card && card.getBoundingClientRect().top > window.innerHeight * 0.6) card.scrollIntoView({ block: 'start' });
      card?.focus({ preventScroll: true });
    });
  };
  const name = (c: Case) => c.lender ?? t('details.title');
  const samples = [...new Set(cases.flatMap((c) => (c.sample === null ? [] : [c.sample])))];
  return (
    <>
      <Title>{t('tracker.title')}</Title>
      {!moved && step.kind === 'wait' && <SentNote />}
      {said && (
        <DoneNote title={t('claim.sent', { who: said.lender ?? t('details.title') })} line={t('claim.sentLine')} undo={() => {
          edit(said, { claim: claimed.before, claimedOn: null });
          setClaimed(null);
          claim({ ...said, claimedOn: null });
        }} />
      )}
      {deleted && <p className="notice" role="status">{t('tracker.deleted')}</p>}
      {!cases.length && (
        <section className="calm empty">
          <span className="mark"><Icon name="clock" /></span>
          <div><h2>{t('tracker.empty')}</h2><p>{t('tracker.emptyText')}</p><p>{t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</p></div>
          <div className="row">
            <button type="button" className="button primary" onClick={() => pick(1)}>{t('home.sample')}</button>
            <PickPdf look="plain" label={t('home.upload')} />
          </div>
        </section>
      )}
      {cases.length > 0 && (
        <section className="focus nextstep">
          <div className="says">
            <h2>{t('tracker.nextStep')}</h2>
            {step.kind === 'ask' && (
              <>
                <p>{t('tracker.nextAsk', { who: name(step.c) })}</p>
                <div className="picks2">
                  <button type="button" className="pick keep" onClick={() => close(step.c)}>
                    <b>{t('tracker.fixedYes')}</b><small>{t('tracker.fixedYesThen')}</small></button>
                  <button type="button" className="pick dispute" onClick={() => claim(step.c)}>
                    <b>{t('tracker.fixedNo')}</b><small>{t('tracker.fixedNoThen', { amount: money(step.clock.amountOwed) })}</small></button>
                </div>
              </>
            )}
            {(step.kind === 'claim' || step.kind === 'late') && (
              <>
                <p>{t(step.kind === 'claim' ? 'claim.ready' : 'claim.late',
                  { who: name(step.c), n: step.clock.daysLate, amount: money(step.clock.amountOwed) })}</p>
                <button type="button" className="button primary" onClick={() => claim(step.c)}>{t('claim.go')}<Icon name="down" /></button>
                {step.kind === 'claim'
                  ? <button type="button" className="link" onClick={() => close(step.c)}>{t('tracker.fixedEarly')}</button>
                  : <button type="button" className="link" onClick={() => {
                    setSkipped((x) => [...x, step.c.id]);
                    setPicked(null);
                  }}>{t('claim.skip')}</button>}
              </>
            )}
            {step.kind === 'letter' && (
              <>
                <p>{t('tracker.more', { n: unsent.length })}</p>
                <button type="button" className="button primary" onClick={nextLetter}>{t('tracker.moreGo')}<Icon name="next" /></button>
              </>
            )}
            {step.kind === 'wait' && (
              <>
                <p>{t('tracker.nextWait', { date: longDate(lang, step.until) })}</p>
                <button type="button" className="button primary" onClick={() => downloadFile('dispute-dates.ics',
                  calendarOf(open.filter((x) => !x.clock.daysLate).map(({ c }) => {
                    const who = name(c);
                    return { c, title21: t('tracker.event21', { who }), title30: t('tracker.event30', { who }) };
                  })), 'text/calendar;charset=utf-8')}><Icon name="clock" />{t('tracker.calendarAll')}</button>
                <small>{t('tracker.calendarNote')}</small>
              </>
            )}
            {step.kind === 'claimed' && (
              <>
                <p>{t('claim.wait', { who: name(step.c) })}</p>
                <button type="button" className="button primary" onClick={() => close(step.c)}><Icon name="check" />{t('tracker.fixedEarly')}</button>
                <small>{t('tracker.ombudsman')}</small>
                <a className="link" href={OMBUDSMAN_URL} target="_blank" rel="noreferrer noopener">{t('tracker.ombudsmanGo')}</a>
              </>
            )}
            {step.kind === 'done' && (
              <>
                <p>{t('tracker.nextDone')}</p>
                <button type="button" className="button primary" onClick={() => go({ name: 'home' })}>{t('tracker.new')}<Icon name="next" /></button>
              </>
            )}
            {'c' in step && unsent.length > 0 && (
              <button type="button" className="link" onClick={nextLetter}>{t('tracker.more', { n: unsent.length })} {t('tracker.moreGo')}</button>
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
                <button key={n} type="button" aria-pressed={now === first + n} onClick={() => {
                  setMoved(true);
                  setClaimed(null);
                  update((s) => ({ ...s, jump: { ...s.jump, [id]: first + n - DEMO_DAY } }));
                  // What changed is in the panel above, which may be off the top of a phone.
                  requestAnimationFrame(() => {
                    const panel = document.querySelector('.nextstep');
                    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' });
                  });
                }}>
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
          <CaseCard key={shown.id} c={shown} claiming={claiming.includes(shown.id)} calendar={step.kind !== 'wait'} claimSent={(body) => claimSent(shown, body)} edit={(x) => edit(shown, x)}
            close={() => close(shown)} reopen={() => edit(shown, { fixedOn: null, claim: shown.claimedOn === null ? kept[shown.id] ?? null : shown.claim })} />
        </div>
      )}
      {cases.length > 0 && step.kind !== 'done' && (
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
              <span><b>{c.lender ?? t('details.title')}</b><small className={statusOf(c, clock)}>{c.fixedOn !== null || c.claimedOn !== null ? t(`tracker.st.${statusOf(c, clock)}`)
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

function CaseCard({ c, claiming, calendar, edit, close, reopen, claimSent }: {
  c: Case; claiming: boolean; /** The panel above is busy with something else, so the dates are offered here. */ calendar: boolean; edit: (x: Partial<Case>) => void; close: () => void; reopen: () => void; claimSent: (body: string) => void;
}) {
  const { t, lang, update, today } = useApp();
  const now = Math.max(today(c.sample), c.filed);
  const clock = caseClock(c, now);
  const late = clock.daysLate > 0;
  const who = c.lender ?? t('details.title');
  const status = statusOf(c, clock);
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
        <div className="closing">
          <p className="fixed" role="status"><Icon name="check" />{t('tracker.closedTitle', { date: longDate(lang, c.fixedOn) })} {t('tracker.closedText')}</p>
          <FixedOn c={c} now={today(c.sample)} edit={edit} />
          <button type="button" className="link" onClick={reopen}>{t('tracker.reopen')}</button>
        </div>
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
      {c.fixedOn === null && !late && (
        <div className="stack">
          <p>{t('tracker.waitText', { date: longDate(lang, now < clock.lenderDue ? clock.lenderDue : clock.finalDue) })}</p>
          <div className="row wide">
          <button type="button" className="button plain" onClick={close}><Icon name="check" />{t('tracker.fixedEarly')}</button>
          {calendar && <button type="button" className="button plain" onClick={() => downloadFile('dispute-dates.ics',
            calendarFile(c, t('tracker.event21', { who }), t('tracker.event30', { who })), 'text/calendar;charset=utf-8')}>
            <Icon name="clock" />{t('tracker.calendar')}</button>}
          </div>
          {calendar && <p className="quiet">{t('tracker.calendarNote')}</p>}
        </div>
      )}
      {late && (c.fixedOn !== null || claiming || c.claim !== null) && <Claim c={c} clock={clock} now={now} edit={edit} onSent={claimSent} />}
      <details>
        <summary>{t('tracker.moreOptions')}</summary>
        <h3>{t('tracker.letter')}</h3>
        {[c.letters.lender, c.letters.bureau].filter((x) => x !== null).map((x, i) => (
          <div key={i}><pre lang="en" tabIndex={0}>{x}</pre><CopyButton text={x} /></div>
        ))}
      {c.fixedOn === null && <ConfirmButton label={t('tracker.unsent')} sure={t('tracker.unsentSure')} onConfirm={() =>
        update((s) => ({ ...s, cases: s.cases.filter((x) => x.id !== c.id) }))} />}
      </details>
    </article>
  );
}

/** One tap closes a case as fixed today. The date can be put right here, and saves itself. */
function FixedOn({ c, now, edit }: { c: Case; now: number; edit: (x: Partial<Case>) => void }) {
  const { t } = useApp();
  const [value, setValue] = useState(iso(c.fixedOn!));
  const good = (v: string) => {
    const day = parseDate(v);
    return day !== null && day >= c.filed && day <= Math.max(now, c.filed) ? day : null;
  };
  return (
    <>
      <label><span>{t('tracker.fixedOn')}</span>
        <input type="date" value={value} min={iso(c.filed)} max={iso(Math.max(now, c.filed))} onChange={(e) => {
          setValue(e.target.value);
          const day = good(e.target.value);
          if (day !== null) edit({ fixedOn: day });
        }} /></label>
      {good(value) === null && <p className="error" role="alert">{t('tracker.fixedBad')}</p>}
    </>
  );
}

function Claim({ c, clock, now, edit, onSent }: {
  c: Case; clock: ClockState; now: number; edit: (x: Partial<Case>) => void; onSent: (body: string) => void;
}) {
  const { t, lang } = useApp();
  const [opened, setOpened] = useState<'no' | 'yes' | 'copied' | 'failed'>('no');
  const [email, setEmail] = useState(c.route === 'bureau' ? BUREAU_EMAIL : '');
  const built = buildClaim({
    lender: c.lender, accountType: c.accountType, last4: c.last4, sentLetter: c.letters.lender ?? c.letters.bureau ?? '',
    filed: c.filed, today: now, fixedOn: c.fixedOn, clock,
  });
  const body = c.claim ?? built.body;
  const mail = mailLink(email, { ...built, body });
  const ready = !email.trim() || isEmail(email);
  return (
    <section className="claim" id="claim" tabIndex={-1}>
      <h3>{t('tracker.claimTitle')}</h3>
      {/* The same two steps as a letter: send it, then say so. */}
      {c.claimedOn !== null ? (
        <p className="fixed"><Icon name="check" />{t('claim.sentOn', { date: longDate(lang, c.claimedOn) })}</p>
      ) : (
        <div className="nextbar send" data-testid="claimbar">
          <div className="done"><p role="status">{opened === 'no' ? t('claim.now')
            : `${opened === 'copied' ? `${t('letter.copied')} ` : opened === 'failed' ? `${t('app.copyFailed')} ` : ''}${t('letter.step2')}`}</p></div>
          <div className="two">
            <a className={`button ${opened === 'no' ? 'primary' : 'plain'} ${ready ? '' : 'off'}`} role="link" aria-disabled={!ready} href={ready ? mail.href : undefined}
              onClick={() => {
                if (!ready) return;
                setOpened('yes');
                if (mail.short) void copyText(body).then((ok) => setOpened(ok ? 'copied' : 'failed'));
              }}><Icon name="mail" />{t('letter.openMail')}</a>
            <button type="button" className={`button ${opened === 'no' ? 'plain' : 'primary'}`} data-testid="claimsent" onClick={() => onSent(body)}>
              {t(opened === 'no' ? 'letter.sentAlready' : 'letter.sent')}</button>
          </div>
        </div>
      )}
      <label><span className="sr">{t('tracker.claimText')}</span>
        <textarea lang="en" rows={9} value={body} readOnly={c.claimedOn !== null} spellCheck={false} data-testid="claim"
          onChange={(e) => edit({ claim: e.target.value })} /></label>
      {c.claim !== null && c.claimedOn === null && <button type="button" className="link" onClick={() => edit({ claim: null })}>{t('letter.reset')}</button>}
      {c.claimedOn === null && (
        <>
          <label><span>{t('tracker.claimEmail')}</span>
            <input type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
          {!ready && <p className="error" role="status">{t('letter.badEmail')}</p>}
          {mail.short && <p className="note">{t('letter.mailLong')}</p>}
        </>
      )}
      <div className="row">
        <CopyButton text={body} label={t('letter.copyAll')} />
        <button type="button" className="button plain" onClick={() =>
          downloadFile('compensation-claim.txt', body, 'text/plain;charset=utf-8')}>{t('app.download')}</button>
      </div>
      <Disclaimer />
      <p>{t('tracker.notAuto')}</p>
      <p>{t('tracker.notCovered')}</p>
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
