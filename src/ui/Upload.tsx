import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { AiOff, pool, repair, reviewAccount } from '../ai/client';
import { AI_ON } from '../ai/switch';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '../config';
import type { AiNote } from '../core/flow';
import { Masker } from '../core/mask';
import { PdfError, readPdf } from '../pdf/extract';
import { parseReport } from '../pdf/parse';
import type { StringKey } from '../i18n/en';
import { newSession, readsClean, useApp, type Session } from './app';
import { BackLink, usePick } from './Home';
import { Icon, Title } from './parts';
import { loadReader, PickPdf, takeFile } from './pdfFile';

type State = 'wait' | 'busy' | 'done' | 'failed';
type Step =
  | { name: 'choose'; error?: { key: StringKey; bureau?: string }; note?: StringKey }
  | { name: 'reading'; page: number; of: number }
  | { name: 'password'; wrong: boolean; answer: (p: string | null) => void }
  | { name: 'accounts'; list: { who: string; state: State }[]; skip: () => void };

const AT_A_TIME = 3;

export function Upload() {
  const { t, go, saved, startSession, update } = useApp();
  const [step, setStep] = useState<Step>({ name: 'choose' });
  const pick = usePick();
  const [over, setOver] = useState(false);
  const stop = useRef<AbortController | null>(null);
  /** A report that was read without a gap opens at once. One with something to check stops at the read check. */
  const open = (session: Session) => {
    const clean = readsClean(session);
    startSession({ ...session, readConfirmed: clean });
    go({ name: clean ? 'report' : 'check' });
  };

  const start = async (file: File) => {
    // A second tap while a report is being read must not start a second read.
    if (stop.current && !stop.current.signal.aborted) return;
    const all = new AbortController();
    stop.current = all;
    setStep({ name: 'reading', page: 0, of: 0 });
    try {
      const pdfjs = await loadReader().catch(() => { throw new PdfError('offline'); });
      all.signal.throwIfAborted();
      const pages = await readPdf(file, pdfjs, {
        signal: all.signal,
        onPage: (page, of) => setStep({ name: 'reading', page, of }),
        askPassword: (wrong) => new Promise((resolve) => setStep({
          name: 'password', wrong,
          answer: (p) => {
            if (p === null) all.abort();
            else setStep({ name: 'reading', page: 0, of: 0 });
            resolve(p);
          },
        })),
      });
      const parsed = parseReport(pages);
      if (parsed.kind !== 'report') {
        setStep({ name: 'choose', error: {
          key: `upload.err.${parsed.kind}`, ...(parsed.kind === 'otherBureau' ? { bureau: parsed.bureau } : {}) } });
        return;
      }
      const { report, accounts } = parsed;
      const session = newSession({ report, sample: null, input: {} });
      update((s) => ({ ...s, unfinishedUpload: true }));

      if (!AI_ON) {
        // Not a fault to report: this site has no AI, so the rules and the standard letters are the whole of it.
        open({ ...session, aiOff: true });
        return;
      }

      const ai = new AbortController();
      const signal = AbortSignal.any([all.signal, ai.signal]);
      const list = accounts.map((a) => ({ who: a.account.member_name ?? '–', state: 'wait' as State }));
      const mark = (i: number, state: State) => {
        list[i]!.state = state;
        setStep({ name: 'accounts', list: [...list], skip: () => ai.abort() });
      };
      const notes: Record<string, AiNote[]> = {};
      const repairedFields: Record<string, string[]> = {};
      const who = { visitor: saved.visitor, run: session.run };
      // Without the borrower's name we could not be sure it is hidden, so nothing is sent.
      let off = report.personal.name === null;
      let failed = 0;
      const masker = new Masker(report);
      await pool(accounts, AT_A_TIME, async (entry, i) => {
        if (off || signal.aborted) return mark(i, 'failed');
        mark(i, 'busy');
        try {
          const { account, filled } = await repair(entry, who, masker, signal);
          report.accounts[i] = account;
          if (filled.length) repairedFields[account.ref] = filled;
          const items = await reviewAccount(account, report, who, masker, signal);
          if (items.length) notes[account.ref] = items;
          mark(i, 'done');
        } catch (e) {
          if (e instanceof AiOff) off = true;
          failed++;
          mark(i, 'failed');
        }
      });
      all.signal.throwIfAborted();
      open({
        ...session, report, aiNotes: notes, repairedFields, aiDown: off || failed > 0 || ai.signal.aborted,
        aiOff: off || failed === accounts.length || ai.signal.aborted,
        repaired: Object.values(repairedFields).flat().length,
      });
    } catch (e) {
      if (all.signal.aborted) setStep({ name: 'choose', note: 'upload.cancelled' });
      else setStep({ name: 'choose', error: { key: e instanceof PdfError ? `upload.err.${e.reason}` : 'upload.err.unknown' } });
    } finally {
      all.abort();
    }
  };

  // Starts on a file picked on another screen.
  const begin = useEffectEvent((file: File) => void start(file));
  useEffect(() => {
    loadReader().catch(() => { /* tried again, and reported, when a file is chosen */ });
    // After a tick, so a first mount that React throws away does not use the file up.
    const timer = setTimeout(() => {
      const file = takeFile();
      if (file) begin(file);
    });
    return () => {
      clearTimeout(timer);
      stop.current?.abort();
    };
  }, []);

  if (step.name === 'choose') {
    return (
      <>
        <div className="where"><BackLink /></div>
        <div className="heading">
          <Title>{t('upload.title')}</Title>
          <p className="quiet">{t('upload.lead')}</p>
        </div>
        <section className={`drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)} onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const file = e.dataTransfer.files[0];
            if (file) void start(file);
          }}>
          {step.error ? <p className="notice warn" role="alert" data-testid="upload-error">
            {t(step.error.key, step.error.bureau ? { bureau: step.error.bureau } : {})}</p>
            : <span className="mark"><Icon name="file" /></span>}
          {step.note && <p className="notice" role="status">{t(step.note)}</p>}
          <PickPdf look="primary" label={t(step.error ? 'upload.another' : 'upload.choose')} onFile={(file) => void start(file)} />
          <p className="quiet">{t('upload.limits', { mb: MAX_PDF_BYTES / 1024 / 1024, pages: MAX_PDF_PAGES })}<span className="mouse"> {t('upload.drop')}</span></p>
        </section>
        <ul className="assure">
          <li><Icon name="shield" /><span>{t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</span></li>
          <li><Icon name="lock" /><span>{t(AI_ON ? 'upload.private' : 'upload.privateLocal')}</span></li>
          <li><Icon name="check" /><span>{t('upload.nothingSent')}</span></li>
        </ul>
        <div className="or">
          <p>{t('upload.none')}</p>
          <button type="button" className="button plain" onClick={() => pick(1)}>{t('home.sample')}</button>
        </div>
      </>
    );
  }
  if (step.name === 'password') return <Password key={String(step.wrong)} {...step} />;
  const cancel = <button type="button" className="button plain" onClick={() => stop.current?.abort()}>{t('app.cancel')}</button>;
  if (step.name === 'reading') {
    return (
      <div className="panel busy">
        <span className="mark"><Icon name="file" /></span>
        <Title>{t('upload.opening')}</Title>
        <p role="status">{step.of ? t('upload.page', { n: step.page, of: step.of }) : t('upload.opening')}</p>
        <progress max={step.of || 1} value={step.page} aria-label={t('upload.opening')} />
        <div className="skeleton" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        {cancel}
      </div>
    );
  }
  const done = step.list.filter((x) => x.state === 'done' || x.state === 'failed').length;
  return (
    <div className="panel busy">
      <span className="mark"><Icon name="file" /></span>
      <Title>{t('strip.reading')}</Title>
      <p role="status">{t('upload.account', { n: Math.min(done + 1, step.list.length), of: step.list.length })}</p>
      <progress max={step.list.length} value={done} aria-label={t('strip.reading')} />
      <ul className="pages">
        {step.list.map((x, i) => <li key={i}><span>{x.who}</span><b>{t(`upload.accountState.${x.state}`)}</b></li>)}
      </ul>
      <button type="button" className="button plain" onClick={step.skip}>{t('upload.skipAi')}</button>
      {cancel}
    </div>
  );
}

function Password({ wrong, answer }: { wrong: boolean; answer: (p: string | null) => void }) {
  const { t } = useApp();
  const [value, setValue] = useState('');
  // Ready to type in. This runs after the heading has taken the focus.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value) answer(value);
  };
  return (
    <form className="panel" onSubmit={submit}>
      <span className="mark"><Icon name="lock" /></span>
      <Title>{t('upload.passwordTitle')}</Title>
      {wrong && <p className="error" role="alert">{t('upload.passwordWrong')}</p>}
      <label><span>{t('upload.password')}</span>
        <input ref={field} type="password" enterKeyHint="go" value={value} autoComplete="off" onChange={(e) => setValue(e.target.value)} /></label>
      <p className="quiet">{t('upload.passwordHelp')}</p>
      <button type="submit" className="button primary">{t('upload.unlock')}</button>
      <button type="button" className="button plain" onClick={() => answer(null)}>{t('app.cancel')}</button>
    </form>
  );
}
