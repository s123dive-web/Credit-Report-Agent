import { useApp } from './app';
import { BackLink } from './Home';
import { Title } from './parts';

export function Upload() {
  const { t, go } = useApp();
  return (
    <>
      <BackLink />
      <Title>{t('upload.title')}</Title>
      <p>{t('upload.soon')}</p>
      <button type="button" className="button primary" onClick={() => go({ name: 'samples' })}>{t('home.sample')}</button>
    </>
  );
}
