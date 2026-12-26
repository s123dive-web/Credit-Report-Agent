import { caseClock } from '../core/cases';
import { longDate } from '../i18n';
import { useApp } from './app';
import { Icon } from './parts';

/** Shown on the screen that opens after a letter is marked as sent: what happened, and a way back. */
export function SentNote() {
  const { t, lang, go, session, saved, justSent, route, update } = useApp();
  const id = `${session?.run}:${justSent}`;
  const c = justSent === null ? undefined : saved.cases.find((x) => x.id === id);
  if (!c) return null;
  return (
    <div className="justsent" data-testid="just-sent">
      <span className="mark"><Icon name="check" /></span>
      <div role="status">
        <p><b>{t('sent.title', { who: c.lender ?? t('details.title') })}</b></p>
        <p>{t('tracker.sentLine', { date: longDate(lang, c.filed), end: longDate(lang, caseClock(c, c.filed).finalDue) })}</p>
        {route.name === 'letter' && <p><b>{t('sent.next')}</b></p>}
      </div>
      <button type="button" className="link" onClick={() => {
        update((s) => ({ ...s, cases: s.cases.filter((x) => x.id !== id) }));
        go({ name: 'letter', id: justSent! });
      }}>{t('sent.undo')}</button>
    </div>
  );
}
