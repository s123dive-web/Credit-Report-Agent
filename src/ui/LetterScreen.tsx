import { useState } from 'react';
import { BUREAU_EMAIL, BUREAU_PHONE, BUREAU_PORTAL_URL } from '../config';
import { makeCase } from '../core/cases';
import { formatDate, parseDate } from '../core/dates';
import { needsMonths, type FlagView } from '../core/flow';
import { buildLetter, letterEvidence, templateWording, type LetterContext, type Recipient } from '../core/letters';
import { isEmail, mailLink } from '../core/mail';
import { routeFor } from '../core/routes';
import { sampleWording } from '../data/samples';
import { longDate } from '../i18n';
import { omit, useApp } from './app';
import { BackLink } from './Home';
import { CopyButton, copyText, Disclaimer, downloadFile, Icon, Term, Title, whoFor, reportIsStale } from './parts';
import { SentNote } from './SentNote';
import { useWording } from './wording';

const iso = (day: number) => formatDate(day).split('/').reverse().join('-');

export function LetterScreen({ id }: { id: string }) {
  const { t, go, session, analysis, today } = useApp();
  const view = analysis!.flags.find((f) => f.key === id && f.state === 'disputed');
  // Nothing is drafted without a confirmed error and a report recent enough to dispute from.
  if (!view || reportIsStale(session!.report, today(session!.sample))) {
    return (
      <>
        <BackLink onBack={() => go({ name: 'result' })} />
        <Title>{t('result.none')}</Title>
        <p>{t('result.noneText')}</p>
      </>
    );
  }
  return <Draft view={view} />;
}

function Draft({ view }: { view: FlagView }) {
  const { t, lang, go, session, analysis, setSession, saved, update, today } = useApp();
  const s = session!;
  const { flag, key } = view;
  const now = today(s.sample);
  const ctx: LetterContext = {
    report: s.report, flag, input: s.input, enquiries: analysis!.enquiries, today: now,
    months: needsMonths(flag) ? s.months[key] ?? null : null,
  };
  const writing = useWording(key, ctx);
  const ai = s.wording[key];
  const wording = (s.sample !== null ? sampleWording(s.sample, key) : typeof ai === 'object' ? ai : undefined)
    ?? templateWording(ctx);
  const route = routeFor(flag.error_type);
  const toLender = route !== 'bureau';
  const [tab, setTab] = useState<Recipient>(toLender ? 'lender' : 'bureau');
  const [email, setEmail] = useState('');
  const [sentOn, setSentOn] = useState(iso(now));
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<'no' | 'yes' | 'copied' | 'failed'>('no');

  const account = s.report.accounts.find((a) => a.ref === flag.account);
  const caseId = `${s.run}:${key}`;
  const sent = saved.cases.find((c) => c.id === caseId);
  // Sending one letter leads straight to the next; the tracker comes after the last.
  const isSent = (f: FlagView) => saved.cases.some((c) => c.id === `${s.run}:${f.key}`);
  const mine = analysis!.flags.filter((f) => f.state === 'disputed');
  const nextUp = mine.find((f) => f.key !== key && !isSent(f));
  const built = { lender: buildLetter(ctx, 'lender', wording), bureau: buildLetter(ctx, 'bureau', wording) };
  const text = (r: Recipient) => s.drafts[key]?.[r] ?? built[r].body;
  const letter = (r: Recipient) => ({ subject: built[r].subject, body: text(r) });
  const setText = (r: Recipient, value: string | undefined) => setSession((x) => {
    const rest = omit(x.drafts[key] ?? {}, r);
    return { ...x, drafts: { ...x.drafts, [key]: value === undefined ? rest : { ...rest, [r]: value } } };
  });

  const markSent = () => {
    const filed = parseDate(sentOn);
    if (filed === null || filed > now) return setError(t('letter.badDate'));
    const made = makeCase(caseId, s.sample, s.report, flag, letterEvidence(ctx),
      s.answers[key] ?? s.answers[flag.account ? 'yours' : 'details'] ?? 'yes',
      { lender: toLender ? text('lender') : null, bureau: text('bureau') }, filed);
    // Replacing by id means a double tap cannot create a second case.
    update((d) => ({ ...d, cases: [...d.cases.filter((c) => c.id !== caseId), made] }));
    go(nextUp ? { name: 'letter', id: nextUp.key } : { name: 'tracker' }, false, key);
  };

  const pack: [React.ReactNode, string | null][] = [
    [<Term key="c" k="control_number" />, s.report.control_number],
    ...(account ? [
      [<Term key="m" k="member_name" />, account.member_name],
      [<Term key="t" k="account_type" />, account.account_type],
      [<Term key="n" k="account_number" />, account.account_number],
      [<Term key="d" k="date_opened" />, account.date_opened],
    ] as [React.ReactNode, string | null][] : []),
    [t('pack.section'), built.bureau.subject.replace(/^.*?: /, '')],
    [t('pack.description'), `${wording.what} ${wording.ask}`],
  ];
  const lenderMail = mailLink(email, letter('lender'), route === 'lender_cc_bureau' ? BUREAU_EMAIL : undefined);
  const mainMail = toLender ? lenderMail : null;
  /** A letter too long for a mail link is copied by the same tap, so it only has to be pasted. */
  const openMail = (short: boolean, body: string) => {
    setOpened('yes');
    if (short) void copyText(body).then((ok) => setOpened(ok ? 'copied' : 'failed'));
  };
  const bureauMail = mailLink(BUREAU_EMAIL, letter('bureau'));
  // An empty address is fine: the mail app opens with the field left to fill in. A mistyped one is not.
  const mailReady = !email.trim() || isEmail(email);

  if (writing.busy) {
    return (
      <>
        <BackLink onBack={() => go({ name: 'result' })} />
        <Title>{t('letter.writing')}</Title>
        <div className="skeleton" aria-hidden="true"><i /><i /><i /><i /></div>
        <button type="button" className="button plain" onClick={writing.cancel}>{t('app.cancel')}</button>
      </>
    );
  }
  const portal = (
    <details className="send" open={!toLender || undefined}>
      <summary><span>{t('letter.portal')}<small>{t(toLender ? 'letter.portalAlso' : 'letter.recommended')}</small></span></summary>
      <p>{t(toLender ? 'letter.portalText' : 'letter.portalTextBureau')}</p>
      <dl className="pack">
        {pack.filter(([, v]) => v).map(([label, v], i) => (
          <div key={i}><dt>{label}</dt><dd><span>{v}</span><CopyButton text={v!} /></dd></div>
        ))}
      </dl>
      {toLender && <a className="button plain" href={BUREAU_PORTAL_URL} target="_blank" rel="noreferrer noopener" onClick={() => setOpened('yes')}>
        {t('letter.openPortal')}<Icon name="out" /></a>}
      <p className="quiet">{t('letter.portalNote')}</p>
    </details>
  );
  return (
    <>
      <div className="where"><BackLink onBack={() => go({ name: 'report' })} />
        {analysis!.flags.length > 1 && <button type="button" className="link" onClick={() => go({ name: 'result' })}>{t('letter.all')}</button>}</div>
      <SentNote />
      <div className="heading">
        <Title>{t('letter.for', { who: whoFor(t, account) })}</Title>
        <p className="quiet">{t(`err.${flag.error_type}`)}</p>
        {mine.length > 1 && <p className="sentcount" role="status">{t('plan.progress', { sent: mine.filter(isSent).length, n: mine.length })}</p>}
      </div>
      {/* One thing to do at a time, at the top: send it, then say so. The strong button is always the next one. */}
      {sent ? (
        <div className="nextbar ready" data-testid="nextbar">
          <div className="done"><p>{t('letter.already', { date: longDate(lang, sent.filed) })}</p></div>
          <button type="button" className="button primary" onClick={() => go(nextUp ? { name: 'letter', id: nextUp.key } : { name: 'tracker' })}>
            {t(nextUp ? 'tracker.moreGo' : 'letter.toTracker')}<Icon name="next" /></button>
        </div>
      ) : (
        <div className="nextbar send" data-testid="nextbar">
          <div className="done">
            <p role="status">{opened === 'no' ? t(toLender ? 'letter.step1' : 'letter.step1Bureau')
              : `${opened === 'copied' ? `${t('letter.copied')} ` : opened === 'failed' ? `${t('app.copyFailed')} ` : ''}${t('letter.step2')}`}</p>
            {error && <p className="error" role="alert">{error}</p>}
          </div>
          <div className="two">
            {mainMail ? (
              <a className={`button ${opened === 'no' ? 'primary' : 'plain'} ${mailReady ? '' : 'off'}`} role="link" aria-disabled={!mailReady}
                href={mailReady ? mainMail.href : undefined}
                onClick={() => { if (mailReady) openMail(mainMail.short, text('lender')); }}><Icon name="mail" />{t('letter.openMail')}</a>
            ) : (
              <a className={`button ${opened === 'no' ? 'primary' : 'plain'}`} href={BUREAU_PORTAL_URL} target="_blank" rel="noreferrer noopener"
                onClick={() => setOpened('yes')}>{t('letter.openPortal')}<Icon name="out" /></a>
            )}
            {/* The second tap of a double tap lands on the next letter's button, and must not count for it. */}
            <button type="button" className={`button ${opened === 'no' ? 'plain' : 'primary'}`} data-testid="sent"
              onClick={(e) => { if (e.detail < 2) markSent(); }}>
              <span>{t(opened === 'no' ? 'letter.sentAlready' : 'letter.sent')}<small>{t('letter.sentThen')}</small></span></button>
          </div>
        </div>
      )}
      {ai === 'failed' && <p className="notice" role="status">{t('letter.template')}</p>}
      <div className="desk">
      <section className="panel read">
      <h2 className="numbered"><span className="num" aria-hidden="true">1</span>{t('letter.read')}</h2>
      <p className="quiet">{t('letter.edit')}{lang === 'hi' && ` ${t('letter.english')}`}</p>
      {toLender && (
        <div className="tabs" role="group" aria-label={t('letter.to')}>
          {(['lender', 'bureau'] as const).map((r) => (
            <button key={r} type="button" aria-pressed={tab === r} onClick={() => setTab(r)}>
              {t(r === 'lender' ? 'letter.toLender' : 'letter.toBureau')}</button>
          ))}
        </div>
      )}
      <label className="letter"><span className="sr">{t('letter.text')}</span>
        <textarea lang="en" value={text(tab)} rows={14} spellCheck={false} data-testid="letter"
          onChange={(e) => setText(tab, e.target.value)} /></label>
      <div className="row tools">
        <CopyButton text={text(tab)} label={t('letter.copyAll')} />
        <button type="button" className="button plain"
          onClick={() => downloadFile(`dispute-letter-${tab}.txt`, text(tab), 'text/plain;charset=utf-8')}>{t('app.download')}</button>
      </div>
      {s.drafts[key]?.[tab] !== undefined && (
        <button type="button" className="link" onClick={() => setText(tab, undefined)}>{t('letter.reset')}</button>
      )}
      <Disclaimer />
      </section>

      <div className="doing">
      <section className="panel sendall">
      <h2 className="numbered"><span className="num" aria-hidden="true">2</span>{t('letter.send')}</h2>
      {toLender && (
        <section className="send">
          <h3>{t('letter.emailLender')}<em>{t('letter.recommended')}</em></h3>
          <p>{t('letter.emailLenderText')}</p>
          <label><span>{t('letter.lenderEmail')}</span>
            <input type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
          {!mailReady && <p className="error" role="status">{t('letter.badEmail')}</p>}
          {mainMail?.short && <p className="note">{t('letter.mailLong')}</p>}
        </section>
      )}
      {portal}
      <details className="send">
        <summary>{t('letter.other')}</summary>
        <h3>{t('letter.emailBureau')}</h3>
        <p>{t('letter.emailBureauText')}</p>
        {bureauMail.short && (
          <><p className="note">{t('letter.mailLong')}</p><CopyButton text={text('bureau')} label={t('letter.copyAll')} /></>
        )}
        <a className="button plain" href={bureauMail.href} onClick={() => openMail(bureauMail.short, text('bureau'))}>{t('letter.openMail')}</a>
        <p><a href={`tel:${BUREAU_PHONE.replace(/\s/g, '')}`}>{t('letter.phone', { phone: BUREAU_PHONE })}</a></p>
      </details>
      {!sent && (
        <details className="send">
          <summary>{t('letter.sentOther')}</summary>
          <label><span>{t('letter.sentOn')}</span>
            <input type="date" value={sentOn} max={iso(now)} onChange={(e) => {
              setSentOn(e.target.value);
              setError(null);
            }} /></label>
        </details>
      )}
      </section>
      </div>
      </div>
    </>
  );
}
