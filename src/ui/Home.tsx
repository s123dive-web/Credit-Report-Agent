import { useState } from 'react';
import { AI_ON } from '../ai/switch';
import { LENDER_DAYS, RESOLUTION_DAYS } from '../config';
import { DEMO_DAY, SAMPLE_IDS, sampleInput, sampleReport } from '../data/samples';
import { isStale } from '../core/clock';
import { parseDate } from '../core/dates';
import { analyse, lateMonths } from '../core/flow';
import type { StringKey } from '../i18n/en';
import { newSession, useApp } from './app';
import { Icon, PaymentStrip, reasonFor, Title, type IconName } from './parts';
import { PickPdf } from './pdfFile';
import { runChecks } from '../core/engine';

const PROBLEMS: [number, IconName][] = [[1, 'lock'], [2, 'clock'], [3, 'copy'], [4, 'person']];

export function Home() {
  const { t, go, session, saved } = useApp();
  const pick = usePick();
  const lost = saved.unfinishedUpload && !session;
  return (
    <>
      <div className="band hero"><div className="in">
        <div className="pitch">
          <Title>{t('home.title')}</Title>
          <p className="lead">{t('home.lead')}</p>
          {lost && <p className="notice" role="status">{t('home.lost')}</p>}
          <div className="stack">
            <button type="button" className="button primary" onClick={() => pick(1)}>{t('home.sample')}</button>
            <PickPdf look="plain" label={t('home.upload')} />
          </div>
          <p className="private"><Icon name="shield" /><span>{t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</span></p>
          {(session || saved.cases.length > 0) && (
            <div className="again">
              {session && <button type="button" className="link" onClick={() =>
                go({ name: session.readConfirmed ? 'report' : 'check' })}>{t('home.resume')}</button>}
              {saved.cases.length > 0 && <button type="button" className="link" onClick={() => go({ name: 'tracker' })}>{t('home.cases')}</button>}
            </div>
          )}
        </div>
        <Example open={() => pick(2)} />
        <ul className="promise">
          <li><Icon name="check" /><span>{t('home.free')}</span></li>
          <li><Icon name="letter" /><span>{t('home.scope')}</span></li>
        </ul>
      </div></div>
      <div className="band white"><div className="in">
        <h2 className="sr">{t('home.why')}</h2>
        <dl className="facts">
          {(['days', 'rupees', 'complaints'] as const).map((k) => (
            <div key={k}><dt>{t(`home.${k}`)}</dt><dd>{t(`home.${k}Text`)}</dd></div>
          ))}
        </dl>
      </div></div>
      <section className="band how"><div className="in">
        <h2>{t('home.how')}</h2>
        <ol className="stages">
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n}>
              <Mini n={n} />
              <h3>{t(`home.how${n}`)}</h3>
              <p className="quiet">{t(`home.how${n}d`)}</p>
            </li>
          ))}
        </ol>
      </div></section>
      <section className="band white"><div className="in">
        <div className="heading"><h2>{t('home.pick')}</h2><p className="quiet">{t('home.pickText')}</p></div>
        <ul className="problems">
          {PROBLEMS.map(([id, icon]) => (
            <li key={id}><button type="button" onClick={() => pick(id)}>
              <span className="mark"><Icon name={icon} /></span>
              <span><b>{t(`samples.${id}` as StringKey)}</b><small>{t(`samples.${id}d` as StringKey)}</small></span>
              <Icon name="next" />
            </button></li>
          ))}
        </ul>
        <button type="button" className="link" onClick={() => go({ name: 'samples' })}>{t('home.allSamples', { n: SAMPLE_IDS.length })}</button>
      </div></section>
      <section className="band closing-band"><div className="in">
        <div className="control">
          <h2>{t('home.control')}</h2>
          <ul>{([1, 2, 3] as const).map((n) => <li key={n}><Icon name="check" />{t(`home.control${n}`)}</li>)}</ul>
        </div>
        <div className="start">
          <p><b>{t('home.ready')}</b></p>
          <PickPdf look="primary" label={t('home.start')} />
        </div>
      </div></section>
    </>
  );
}

/** A small picture of each step, drawn from the same pieces as the real screens. */
function Mini({ n }: { n: 1 | 2 | 3 | 4 }) {
  const { t } = useApp();
  return (
    <div className="mini" aria-hidden="true">
      {n === 1 && <div className="rows"><i /><i className="bad"><Icon name="cross" /></i><i /></div>}
      {n === 2 && <div className="picks"><span className="on"><Icon name="letter" />{t('q.detailsWrong')}</span><span><Icon name="check" />{t('card.fine')}</span></div>}
      {n === 3 && <div className="paper"><i /><i /><i className="hl" /><i /><i /></div>}
      {n === 4 && (
        <svg viewBox="0 0 120 40"><rect className="lender" x="4" y="16" width={LENDER_DAYS * 3.7} height="8" rx="4" />
          <rect className="bureau" x={6 + LENDER_DAYS * 3.7} y="16" width={(RESOLUTION_DAYS - LENDER_DAYS) * 3.7 - 2} height="8" rx="4" />
          <circle cx="52" cy="20" r="8" /></svg>
      )}
    </div>
  );
}

const EXAMPLE = (() => {
  const report = sampleReport(2);
  const flag = runChecks(report, {}).flags.find((f) => f.error_type === 'late_mark_after_closure')!;
  return { flag, account: report.accounts.find((a) => a.ref === flag.account)! };
})();
/** A real finding from sample 2 that can be answered on the spot, so the first screen is the app itself. */
function Example({ open }: { open: () => void }) {
  const { t, lang } = useApp();
  const [said, setSaid] = useState<'dispute' | 'keep' | null>(null);
  const { flag, account } = EXAMPLE;
  return (
    <figure className="example">
      {/* Read before the lender's name, so nobody takes it for their own loan. */}
      <figcaption><b>{t('home.example')}</b> {t('home.exampleTry')}</figcaption>
      <div className="entry">
        <p><b>{account.member_name}</b><span>{account.account_type} · {t('card.closed')}</span></p>
        <PaymentStrip account={account} flagged={lateMonths(flag)} />
        <p className="found"><Icon name="cross" /><span><b>{t('card.wrong')}</b> {reasonFor(t, lang, flag, account)}</span></p>
        <div className="try" role="group" aria-label={t('home.tryIt')}>
          {(['dispute', 'keep'] as const).map((side) => (
            <button key={side} type="button" className="button plain" aria-pressed={said === side} onClick={() => setSaid(side)}>
              {t(`q.say.auto.${side}`)}</button>
          ))}
        </div>
      </div>
      <div role="status">
        {said && (
          <p className="after-entry" key={said}><span className="mark"><Icon name={said === 'dispute' ? 'letter' : 'check'} /></span>
            <span><b>{t(said === 'dispute' ? 'home.drafted' : 'q.out.keep')}</b>
              <small>{said === 'dispute' ? t('home.draftedTo', { who: account.member_name ?? '–' }) : t('q.then.keep')}</small></span></p>
        )}
      </div>
      {said && <button type="button" className="button primary" onClick={open}>{t('home.openIt')}<Icon name="next" /></button>}
    </figure>
  );
}

/** Opens a sample from the start, without the cases of its last run. */
export function usePick() {
  const { go, startSession, update } = useApp();
  return (id: number) => {
    update((s) => ({
      ...s, cases: s.cases.filter((c) => c.sample !== id), jump: { ...s.jump, [id]: 0 }, unfinishedUpload: false,
    }));
    // A sample is read exactly, so it opens on the dashboard. The read check is one tap away there.
    startSession({ ...newSession({ report: sampleReport(id), sample: id, input: sampleInput(id) }), readConfirmed: true });
    go({ name: 'report' });
  };
}
const SAMPLE_ICON: Record<(typeof SAMPLE_IDS)[number], IconName> = { 1: 'lock', 2: 'clock', 3: 'copy', 4: 'person', 5: 'check' };
/** What is inside each sample, counted by the same checks the app runs. */
const INSIDE = SAMPLE_IDS.map((id) => {
  const session = newSession({ report: sampleReport(id), sample: id, input: sampleInput(id) });
  const day = parseDate(session.report.report_date);
  return { id, accounts: session.report.accounts.length,
    questions: day !== null && isStale(day, DEMO_DAY) ? 0 : analyse(session).flags.length };
});

export function Samples() {
  const { t } = useApp();
  const pick = usePick();
  return (
    <>
      <div className="where"><BackLink /></div>
      <div className="heading">
        <Title>{t('samples.title')}</Title>
        <p className="quiet">{t('samples.lead')}</p>
      </div>
      <ul className="picker">
        {INSIDE.map(({ id, accounts, questions }) => (
          <li key={id}>
            <button type="button" onClick={() => pick(id)}>
              <span className="mark"><Icon name={SAMPLE_ICON[id]} /></span>
              <span className="about">
                <b>{t(`samples.${id}` as StringKey)}</b>
                <span>{t(`samples.${id}d` as StringKey)}</span>
                <span className="chips">
                  {id === 1 && <em className="on">{t('samples.start')}</em>}
                  <em>{t('samples.accounts', { n: accounts })}</em>
                  <em>{questions ? t('samples.questions', { n: questions }) : t('samples.noQuestions')}</em>
                </span>
              </span>
              <Icon name="next" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function BackLink({ onBack }: { onBack?: () => void }) {
  const { t, go } = useApp();
  return (
    <button type="button" className="link back" onClick={onBack ?? (() => go({ name: 'home' }))}>
      <Icon name="back" />{t('app.back')}
    </button>
  );
}
