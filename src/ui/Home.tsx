import { AI_ON } from '../ai/switch';
import { SAMPLE_IDS, sampleInput, sampleReport } from '../data/samples';
import { lateMonths } from '../core/flow';
import type { StringKey } from '../i18n/en';
import { newSession, useApp } from './app';
import { Icon, PaymentStrip, reasonFor, Step, Title } from './parts';
import { runChecks } from '../core/engine';

export function Home() {
  const { t, go, session, saved, update } = useApp();
  const lost = saved.unfinishedUpload && !session;
  return (
    <>
      <div className="hero">
      <div className="pitch">
      <Title>{t('home.title')}</Title>
      <p className="lead">{t('home.lead')}</p>
      {lost && <p className="notice" role="status">{t('home.lost')}</p>}
      {session && (
        <button type="button" className="button plain" onClick={() =>
          go({ name: session.readConfirmed ? 'report' : 'check' })}>{t('home.resume')}</button>
      )}
      <div className="stack">
        <button type="button" className="button primary" onClick={() => go({ name: 'samples' })}>{t('home.sample')}</button>
        <button type="button" className="button plain" onClick={() => {
          if (lost) update((s) => ({ ...s, unfinishedUpload: false }));
          go({ name: 'upload' });
        }}>{t('home.upload')}</button>
      </div>
      <p className="promise"><Icon name="shield" /><span>{t('home.scope')} {t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</span></p>
      </div>
      <Example />
      </div>
      <h2 className="sr">{t('home.why')}</h2>
      <dl className="facts">
        {(['days', 'rupees', 'complaints'] as const).map((k) => (
          <div key={k}><dt>{t(`home.${k}`)}</dt><dd>{t(`home.${k}Text`)}</dd></div>
        ))}
      </dl>
      <section className="how">
        <h2>{t('home.how')}</h2>
        <ol className="steps">
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n}><Step n={n} as="h3" title={t(`home.how${n}`)}><p className="quiet">{t(`home.how${n}d`)}</p></Step></li>
          ))}
        </ol>
      </section>
    </>
  );
}

const EXAMPLE = (() => {
  const report = sampleReport(2);
  const flag = runChecks(report, {}).flags.find((f) => f.error_type === 'late_mark_after_closure')!;
  return { flag, account: report.accounts.find((a) => a.ref === flag.account)! };
})();
/** A real finding from sample 2, so the first screen shows what the app does. */
function Example() {
  const { t, lang } = useApp();
  const { flag, account } = EXAMPLE;
  return (
    <figure className="example">
      <figcaption>{t('home.example')}</figcaption>
      <p><b>{account.member_name}</b><span>{account.account_type} · {t('card.closed')}</span></p>
      <PaymentStrip account={account} flagged={lateMonths(flag)} />
      <p className="found"><Icon name="cross" /><span><b>{t('card.wrong')}</b> {reasonFor(t, lang, flag, account)}</span></p>
    </figure>
  );
}

export function Samples() {
  const { t, go, startSession, update } = useApp();
  const pick = (id: number) => {
    // Starting a sample again starts it from day 0, without the cases of the last run.
    update((s) => ({
      ...s, cases: s.cases.filter((c) => c.sample !== id), jump: { ...s.jump, [id]: 0 }, unfinishedUpload: false,
    }));
    // A sample is read exactly, so it opens on the dashboard. The read check is one tap away there.
    startSession({ ...newSession({ report: sampleReport(id), sample: id, input: sampleInput(id) }), readConfirmed: true });
    go({ name: 'report' });
  };
  return (
    <>
      <BackLink />
      <Title>{t('samples.title')}</Title>
      <p>{t('samples.lead')}</p>
      <ul className="picker">
        {SAMPLE_IDS.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => pick(id)}>
              <span className="num">{id}</span>
              <span><b>{t(`samples.${id}` as StringKey)}</b><span>{t(`samples.${id}d` as StringKey)}</span></span>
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
