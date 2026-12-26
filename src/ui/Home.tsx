import { AI_ON } from '../ai/switch';
import { SAMPLE_IDS, sampleInput, sampleReport } from '../data/samples';
import type { StringKey } from '../i18n/en';
import { newSession, useApp } from './app';
import { Icon, Title } from './parts';

export function Home() {
  const { t, go, session, saved, update } = useApp();
  const lost = saved.unfinishedUpload && !session;
  return (
    <>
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
      <p className="quiet">{t('home.scope')} {t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</p>
      <h2>{t('home.why')}</h2>
      <dl className="facts">
        {(['days', 'rupees', 'complaints'] as const).map((k) => (
          <div key={k}><dt>{t(`home.${k}`)}</dt><dd>{t(`home.${k}Text`)}</dd></div>
        ))}
      </dl>
    </>
  );
}

export function Samples() {
  const { t, go, startSession, update } = useApp();
  const pick = (id: number) => {
    // Starting a sample again starts it from day 0, without the cases of the last run.
    update((s) => ({
      ...s, cases: s.cases.filter((c) => c.sample !== id), jump: { ...s.jump, [id]: 0 }, unfinishedUpload: false,
    }));
    startSession(newSession({ report: sampleReport(id), sample: id, input: sampleInput(id) }));
    go({ name: 'check' });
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
