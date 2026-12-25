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
import { ConfirmButton, CopyButton, Disclaimer, downloadFile, Icon, Title } from './parts';

const iso = (day: number) => formatDate(day).split('/').reverse().join('-');

export function Tracker() {
  const { t, go, saved, session, analysis, update, deleteAll } = useApp();
  const [deleted, setDeleted] = useState(false);
  const cases = [...saved.cases].sort((a, b) =>
    Number(a.fixedOn !== null) - Number(b.fixedOn !== null)
    || bySeriousness({ error_type: a.errorType }, { error_type: b.errorType }));
  const unsent = session ? analysis!.flags.filter((f) => f.state === 'disputed'
    && !saved.cases.some((c) => c.id === `${session.run}:${f.key}`)).length : 0;
  const samples = [...new Set(cases.flatMap((c) => (c.sample === null ? [] : [c.sample])))];
  return (
    <>
      <Title>{t('tracker.title')}</Title>
      {deleted && <p className="notice" role="status">{t('tracker.deleted')}</p>}
      {!cases.length && (
        <section className="empty">
          <h2>{t('tracker.empty')}</h2>
          <p>{t('tracker.emptyText')}</p>
          <button type="button" className="button primary" onClick={() => go({ name: 'samples' })}>{t('home.sample')}</button>
        </section>
      )}
      {samples.map((id) => {
        const first = Math.min(...cases.filter((c) => c.sample === id).map((c) => c.filed));
        const now = DEMO_DAY + (saved.jump[id] ?? 0);
        return (
          <section key={id} className="jump" data-testid="jump">
            <h2>{t('tracker.jump')}</h2>
            <p>{t('tracker.jumpText')}</p>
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
      <ul className="cards">
        {cases.map((c) => <li key={c.id}><CaseCard c={c} /></li>)}
      </ul>
      {unsent > 0 && (
        <div className="notice">
          <p>{t('tracker.more', { n: unsent })}</p>
          <button type="button" className="button plain" onClick={() => go({ name: 'result' })}>{t('tracker.moreGo')}</button>
        </div>
      )}
      {cases.length > 0 && <p className="quiet">{t('tracker.ackNote')}</p>}
      {cases.length > 0 && (
        <button type="button" className="button plain" onClick={() => go({ name: 'home' })}>{t('tracker.new')}</button>
      )}
      <section className="data">
        <h2>{t('tracker.data')}</h2>
        <p>{t('tracker.dataText')}</p>
        {cases.length > 0 && (
          <button type="button" className="button plain" onClick={() => downloadFile('dispute-tracker.json',
            JSON.stringify({ version: saved.version, exported: formatDate(Math.floor(Date.now() / 86_400_000)), cases: saved.cases }, null, 2),
            'application/json')}>{t('tracker.export')}</button>
        )}
        <ConfirmButton label={t('tracker.delete')} sure={t('tracker.deleteSure')} onConfirm={() => {
          deleteAll();
          setDeleted(true);
        }} />
      </section>
    </>
  );
}

function CaseCard({ c }: { c: Case }) {
  const { t, lang, update, today } = useApp();
  const now = Math.max(today(c.sample), c.filed);
  const clock = caseClock(c, now);
  const late = clock.daysLate > 0;
  const who = c.lender ?? t('details.title');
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
    <article className="card case" data-testid={`case-${c.errorType}`}>
      {c.sample !== null && <p className="tag">{t('app.sample')} {c.sample}</p>}
      <h2>{who}</h2>
      <p>{t(`err.${c.errorType}`)}</p>
      <p>{t('tracker.sentLine', { date: longDate(lang, c.filed), end: longDate(lang, clock.finalDue) })}</p>
      {c.fixedOn !== null ? (
        <p className="fixed" role="status"><Icon name="check" />{t('tracker.closedTitle', { date: longDate(lang, c.fixedOn) })} {t('tracker.closedText')}</p>
      ) : !late && (
        <>
          <Ring clock={clock} />
          <ul className="split">
            <li className="lender">{t('tracker.lender', { date: longDate(lang, clock.lenderDue) })}</li>
            <li className="bureau">{t('tracker.bureau', { date: longDate(lang, clock.finalDue) })}</li>
          </ul>
        </>
      )}
      {late && (
        <div className="meter" data-testid="meter">
          <b>{t(c.fixedOn === null ? 'tracker.meter' : 'tracker.meterFinal', { amount: money(clock.amountOwed) })}</b>
          <span>{t('tracker.meterMath', { n: clock.daysLate })}</span>
        </div>
      )}
      {c.fixedOn === null && !closing && (late ? (
        <div>
          <h3>{t('tracker.fixedQ')}</h3>
          <div className="row">
            <button type="button" className="button answer" onClick={openClosing}>{t('tracker.fixedYes')}</button>
            <button type="button" className="button answer" aria-pressed={notFixed} onClick={() => setNotFixed(true)}>{t('tracker.fixedNo')}</button>
          </div>
        </div>
      ) : <button type="button" className="button plain" onClick={openClosing}>{t('tracker.fixedEarly')}</button>)}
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
        && <Claim c={c} clock={clock} now={now} edit={edit} />}
      {c.fixedOn === null && !late && (
        <>
          <button type="button" className="button plain" onClick={() => downloadFile('dispute-dates.ics',
            calendarFile(c, t('tracker.event21', { who }), t('tracker.event30', { who })), 'text/calendar;charset=utf-8')}>
            {t('tracker.calendar')}</button>
          <p className="quiet">{t('tracker.calendarNote')}</p>
        </>
      )}
      <details>
        <summary>{t('tracker.letter')}</summary>
        {[c.letters.lender, c.letters.bureau].filter((x) => x !== null).map((x, i) => (
          <div key={i}><pre lang="en" tabIndex={0}>{x}</pre><CopyButton text={x} /></div>
        ))}
      </details>
      {c.fixedOn !== null
        ? <button type="button" className="link" onClick={() => edit({ fixedOn: null, claim: null })}>{t('tracker.reopen')}</button>
        : <ConfirmButton label={t('tracker.unsent')} sure={t('tracker.unsentSure')} onConfirm={() =>
            update((s) => ({ ...s, cases: s.cases.filter((x) => x.id !== c.id) }))} />}
    </article>
  );
}

function Claim({ c, clock, now, edit }: { c: Case; clock: ClockState; now: number; edit: (x: Partial<Case>) => void }) {
  const { t } = useApp();
  const [open, setOpen] = useState(c.claim !== null);
  const [email, setEmail] = useState(c.route === 'bureau' ? BUREAU_EMAIL : '');
  const built = buildClaim({
    lender: c.lender, accountType: c.accountType, last4: c.last4, sentLetter: c.letters.lender ?? c.letters.bureau ?? '',
    filed: c.filed, today: now, fixedOn: c.fixedOn, clock,
  });
  const body = c.claim ?? built.body;
  const mail = mailLink(email, { ...built, body });
  const ready = isEmail(email);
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
          {mail.short && <p className="note">{t('letter.mailShort')}</p>}
          <a className={`button primary ${ready ? '' : 'off'}`} role="link" aria-disabled={!ready} href={ready ? mail.href : undefined}>{t('letter.openMail')}</a>
          <Disclaimer />
        </>
      )}
      <p className="quiet">{t('tracker.ombudsman')}{' '}
        <a href={OMBUDSMAN_URL} target="_blank" rel="noreferrer noopener">{t('tracker.ombudsmanGo')}</a></p>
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
