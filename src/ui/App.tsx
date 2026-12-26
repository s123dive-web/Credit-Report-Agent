import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { APP_NAME } from '../config';
import { todayInIndia } from '../core/dates';
import { analyse } from '../core/flow';
import { DEMO_DAY } from '../data/samples';
import { term, translator } from '../i18n';
import type { TermKey } from '../i18n/glossary.en';
import { discardDamaged, isOurs, load, loadSession, save, saveSession, wipe, empty, type Saved } from '../store/storage';
import { AppContext, omit, readRoute, useApp, writeRoute, type AppState, type Route, type Session } from './app';
import { downloadFile, Logo } from './parts';
import { ReadCheck } from './ReadCheck';
import { ReportCards } from './ReportCards';
import { Home, Samples } from './Home';
import { Result } from './Result';
import { LetterScreen } from './LetterScreen';
import { Strip } from './Strip';
import { Tracker } from './Tracker';
import { Upload } from './Upload';

const local = () => window.localStorage;

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    // The language setting may be part of what broke, so this screen carries both.
    return (
      <main className="screen crash" role="alert">
        {(['en', 'hi'] as const).map((lang) => {
          const t = translator(lang);
          return (
            <section key={lang} lang={lang}>
              <h1>{t('app.crashTitle')}</h1>
              <p>{t('app.crashBody')}</p>
              <button type="button" className="button primary" onClick={() => window.location.reload()}>
                {t('app.reload')}
              </button>
              {/* If the open report is what broke, a reload alone would break again. Saved cases are kept. */}
              <button type="button" className="button plain" onClick={() => {
                saveSession(null);
                window.location.hash = '#/home';
                window.location.reload();
              }}>{t('app.crashStart')}</button>
            </section>
          );
        })}
      </main>
    );
  }
}

export function App() {
  const [initial] = useState(() => load(local));
  const [saved, setSaved] = useState(initial.data);
  const [persistent, setPersistent] = useState(initial.persistent);
  const [damaged, setDamaged] = useState(initial.damaged);
  const [session, setSessionState] = useState<Session | null>(() => loadSession<Session>());
  const [explained, setExplained] = useState<TermKey | null>(null);
  const [route, setRoute] = useState<Route>(() => {
    const wanted = (window.location.hash && readRoute(window.location.hash)) || { name: initial.data.cases.length ? 'tracker' : 'home' };
    return wanted;
  });
  const [justSent, setJustSent] = useState<string | null>(null);
  const lang = saved.lang;
  const t = useMemo(() => translator(lang), [lang]);
  const latest = useRef(saved);

  const update = useCallback((change: (s: Saved) => Saved) => {
    // Another tab may have saved since, so start from what is stored now.
    const stored = load(local);
    const base = stored.persistent && !stored.damaged ? stored.data : latest.current;
    const next = change(base);
    latest.current = next;
    setSaved(next);
    setPersistent(save(local, next));
  }, []);

  useEffect(() => {
    const onHash = () => {
      const r = readRoute(window.location.hash);
      if (!r) return;
      setJustSent(null);
      setRoute(r);
    };
    const onStorage = (e: StorageEvent) => {
      if (!isOurs(e.key)) return;
      const fresh = load(local);
      if (fresh.persistent) {
        latest.current = fresh.data;
        setSaved(fresh.data);
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  useEffect(() => saveSession(session), [session]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const go = useCallback((r: Route, replace = false, sent?: string) => {
    if (replace) window.history.replaceState(null, '', writeRoute(r));
    else window.history.pushState(null, '', writeRoute(r));
    setJustSent(sent ?? null);
    setRoute(r);
  }, []);
  const setSession = useCallback((change: (s: Session) => Session) =>
    setSessionState((s) => (s ? change(s) : s)), []);

  const analysis = useMemo(() => (session ? analyse(session) : null), [session]);

  const app: AppState = {
    lang, t, saved, persistent, update, session, analysis, setSession, route, go, justSent,
    startSession: setSessionState,
    answer: (id, a, change = (s) => s) => setSession((s) => {
      const next = change({ ...s, answers: { ...s.answers, [id]: a } });
      // A letter written for an earlier answer must not survive a change of answer.
      return { ...next, drafts: omit(next.drafts, id), wording: omit(next.wording, id) };
    }),
    today: (sample) => (sample === null ? todayInIndia() : DEMO_DAY + (saved.jump[sample] ?? 0)),
    explain: setExplained,
    deleteAll: () => {
      wipe();
      setSessionState(null);
      const next = { ...empty(), lang };
      latest.current = next;
      setSaved(next);
      setDamaged(null);
    },
  };

  const needsReport = !['home', 'samples', 'upload', 'tracker'].includes(route.name);
  const shown: Route = needsReport && !session ? { name: 'home' } : route;
  const onTracker = shown.name === 'tracker';
  const screen = {
    home: <Home />, samples: <Samples />, upload: <Upload />, check: <ReadCheck />, report: <ReportCards />,
    question: <ReportCards key={'id' in shown ? shown.id : ''} at={'id' in shown ? shown.id : ''} />,
    result: <Result />, letter: <LetterScreen key={'id' in shown ? shown.id : ''} id={'id' in shown ? shown.id : ''} />,
    tracker: <Tracker />,
  }[shown.name];

  return (
    <AppContext.Provider value={app}>
      <Header home={shown.name === 'home'} />
      {(needsReport && session) || (onTracker && (session || saved.cases.length > 0)) ? <Strip /> : null}
      {!persistent && <p className="notice warn" role="status">{t('app.notSaved')}</p>}
      {damaged !== null && (
        <div className="notice warn" role="alert">
          <p>{t('app.damaged')}</p>
          <div className="row">
            <button type="button" className="button plain"
              onClick={() => downloadFile('tracker-recovered.txt', damaged, 'text/plain')}>{t('app.damagedDownload')}</button>
            <button type="button" className="button plain" onClick={() => {
              discardDamaged();
              setDamaged(null);
              update((s) => s);
            }}>{t('app.damagedReset')}</button>
          </div>
        </div>
      )}
      <main className={`screen ${shown.name === 'question' ? 'report' : shown.name}`}>{screen}</main>
      {explained && <Explain k={explained} onClose={() => setExplained(null)} />}
    </AppContext.Provider>
  );
}

function Header({ home }: { home: boolean }) {
  const { t, lang, update, go, saved, route } = useApp();
  return (
    <header className={`bar${home ? ' dark' : ''}`}><div className="top">
      <button type="button" className="brand" onClick={() => go({ name: 'home' })}
        aria-label={`${APP_NAME}: ${t('app.home')}`}><Logo />{APP_NAME}</button>
      {saved.cases.length > 0 && route.name !== 'tracker' && (
        <button type="button" className="link" onClick={() => go({ name: 'tracker' })}>{t('app.tracker')}</button>
      )}
      <button type="button" className="link lang" lang={lang === 'en' ? 'hi' : 'en'}
        onClick={() => update((s) => ({ ...s, lang: lang === 'en' ? 'hi' : 'en' }))}>
        {lang === 'en' ? 'हिन्दी' : 'English'}
      </button>
    </div></header>
  );
}

function Explain({ k, onClose }: { k: TermKey; onClose: () => void }) {
  const { t, lang } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);
  const { label, meaning } = term(lang, k);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="explain-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div>
        <h2 id="explain-title">{label}</h2>
        <p>{meaning}</p>
        <button type="button" className="button plain" onClick={onClose}>{t('app.close')}</button>
      </div>
    </dialog>
  );
}
