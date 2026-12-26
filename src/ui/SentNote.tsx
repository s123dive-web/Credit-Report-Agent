import { caseClock } from '../core/cases';
import { longDate } from '../i18n';
import { useApp } from './app';
import { Icon } from './parts';

/** What the last tap did, what comes next, and a way back. */
export function DoneNote({ title, line, next, undo }: { title: string; line: string; next?: string; undo: () => void }) {
  const { t } = useApp();
  return (
    <div className="justsent" data-testid="just-sent">
      <span className="mark"><Icon name="check" /></span>
      <div role="status">
        <p><b>{title}</b></p>
        <p>{line}</p>
        {next && <p><b>{next}</b></p>}
      </div>
      <button type="button" className="link" onClick={undo}>{t('sent.undo')}</button>
    </div>
  );
}

/** Shown on the screen that opens after a letter is marked as sent. */
export function SentNote() {
  const { t, lang, go, session, saved, justSent, route, update } = useApp();
  const id = `${session?.run}:${justSent}`;
  const c = justSent === null ? undefined : saved.cases.find((x) => x.id === id);
  if (!c) return null;
  return (
    <DoneNote title={t('sent.title', { who: c.lender ?? t('details.title') })}
      line={t('tracker.sentLine', { date: longDate(lang, c.filed), end: longDate(lang, caseClock(c, c.filed).finalDue) })}
      next={route.name === 'letter' ? t('sent.next') : undefined}
      undo={() => {
        update((s) => ({ ...s, cases: s.cases.filter((x) => x.id !== id) }));
        go({ name: 'letter', id: justSent! });
      }} />
  );
}
