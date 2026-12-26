import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AiOff, pool, repair, reviewAccount } from '../ai/client';
import { AI_ON } from '../ai/switch';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '../config';
import type { AiNote } from '../core/flow';
import { Masker } from '../core/mask';
import { PdfError, readPdf } from '../pdf/extract';
import { parseReport } from '../pdf/parse';
import type { StringKey } from '../i18n/en';
import { newSession, useApp } from './app';
import { BackLink } from './Home';
import { Icon, Title } from './parts';

type State = 'wait' | 'busy' | 'done' | 'failed';
type Step =
  | { name: 'choose'; error?: { key: StringKey; bureau?: string }; note?: StringKey }
  | { name: 'reading'; page: number; of: number }
  | { name: 'password'; wrong: boolean; answer: (p: string | null) => void }
  | { name: 'accounts'; list: { who: string; state: State }[]; skip: () => void };

const AT_A_TIME = 3;

/** pdf.js is large, so it is only downloaded on this screen, and it starts while the borrower picks a file. */
let reader: Promise<typeof import('pdfjs-dist')> | null = null;
function loadReader() {
  reader ??= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(async ([pdfjs, worker]) => {
    // Fetching the worker file now leaves it in the browser's cache for when it is started.
    await fetch(worker.default);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs as unknown as typeof import('pdfjs-dist');
  });
  reader.catch(() => { reader = null; });
  return reader;
}

export function Upload() {
  const { t, go, saved, startSession, update } = useApp();
  const [step, setStep] = useState<Step>({ name: 'choose' });
  const [over, setOver] = useState(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    loadReader().catch(() => { /* tried again, and reported, when a file is chosen */ });
    return () => stop.current?.abort();
  }, []);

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
        startSession({ ...session, aiOff: true });
        go({ name: 'check' });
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
      startSession({
        ...session, report, aiNotes: notes, repairedFields, aiDown: off || failed > 0 || ai.signal.aborted,
        aiOff: off || failed === accounts.length || ai.signal.aborted,
        repaired: Object.values(repairedFields).flat().length,
      });
      go({ name: 'check' });
    } catch (e) {
      if (all.signal.aborted) setStep({ name: 'choose', note: 'upload.cancelled' });
      else setStep({ name: 'choose', error: { key: e instanceof PdfError ? `upload.err.${e.reason}` : 'upload.err.unknown' } });
    } finally {
      all.abort();
    }
  };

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
          <label className="button primary file">
            <span>{t(step.error ? 'upload.another' : 'upload.choose')}</span>
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void start(file);
            }} />
          </label>
          <p className="quiet">{t('upload.limits', { mb: MAX_PDF_BYTES / 1024 / 1024, pages: MAX_PDF_PAGES })}<span className="mouse"> {t('upload.drop')}</span></p>
        </section>
        <ul className="assure">
          <li><Icon name="shield" /><span>{t(AI_ON ? 'home.privacy' : 'home.privacyLocal')}</span></li>
          <li><Icon name="lock" /><span>{t(AI_ON ? 'upload.private' : 'upload.privateLocal')}</span></li>
          <li><Icon name="check" /><span>{t('upload.nothingSent')}</span></li>
        </ul>
        <div className="or">
          <p>{t('upload.none')}</p>
          <button type="button" className="button plain" onClick={() => go({ name: 'samples' })}>{t('home.sample')}</button>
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
        <input type="password" value={value} autoComplete="off" onChange={(e) => setValue(e.target.value)} /></label>
      <p className="quiet">{t('upload.passwordHelp')}</p>
      <button type="submit" className="button primary">{t('upload.unlock')}</button>
      <button type="button" className="button plain" onClick={() => answer(null)}>{t('app.cancel')}</button>
    </form>
  );
}
