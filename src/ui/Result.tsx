import { isAnswered, type FlagView } from '../core/flow';
import { routeFor } from '../core/routes';
import type { StringKey } from '../i18n/en';
import { longDate } from '../i18n';
import { useApp } from './app';
import { BackLink } from './Home';
import { Disclaimer, Icon, questionFor, whoFor, Title } from './parts';
import { reportIsStale } from './Questions';

export function Result() {
  const { t, lang, go, session, analysis, saved, today } = useApp();
  const s = session!;
  const { flags, questions, enquiries } = analysis!;
  const by = (state: FlagView['state']) => flags.filter((f) => f.state === state);
  const account = (ref: string | null) => s.report.accounts.find((a) => a.ref === ref);
  const who = (f: FlagView) => whoFor(t, account(f.flag.account));
  const open = questions.filter((q) => !isAnswered(q, s));
  const stale = reportIsStale(s, today(s.sample));
  const disputed = stale ? [] : by('disputed');
  const sentOf = (f: FlagView) => saved.cases.find((c) => c.id === `${s.run}:${f.key}`);
  const sentCount = disputed.filter(sentOf).length;
  const nextUp = disputed.find((f) => !sentOf(f));
  const unknown = enquiries.filter((e) => e.linkedAccount === null
    && s.answers[`enquiry:${s.report.enquiries.indexOf(e.enquiry)}`] === 'no');
  const notes = s.report.accounts.flatMap((a) => (s.aiNotes[a.ref] ?? []).map((n) => ({ a, n })));
  const findKey = (f: FlagView): StringKey => {
    const type = f.flag.error_type;
    return type === 'wrong_personal_details' || type === 'not_your_loan' ? `find.${type}` : 'find.default';
  };
  return (
    <>
      <div className="where"><BackLink onBack={() => go({ name: 'report' })} /></div>
      {disputed.length ? (
        <section className="focus sending">
          <Title>{t('result.errors', { n: disputed.length })}</Title>
          <div className="count-up">
            <p><b>{t('plan.progress', { sent: sentCount, n: disputed.length })}</b></p>
            <div className="segs" aria-hidden="true">{disputed.map((f) => <i key={f.key} className={sentOf(f) ? 'done' : ''} />)}</div>
          </div>
          <p>{nextUp ? t('plan.lead') : t('dash.plan3d')}</p>
        </section>
      ) : (
        <section className="calm">
          <span className="mark"><Icon name="check" /></span>
          <div><Title>{t('result.none')}</Title><p>{t('result.noneText')}</p></div>
        </section>
      )}
      {open.length > 0 && !stale && (
        <div className="notice">
          <p>{t('result.open', { n: open.length })}</p>
          <button type="button" className="button plain" onClick={() => go({ name: 'question', id: open[0]!.id })}>{t('result.openGo')}</button>
        </div>
      )}
      <ol className="cards plancards">
        {disputed.map((f, i) => {
          const sent = sentOf(f);
          return (
            <li key={f.key} className={`card letterrow${f === nextUp ? ' nextup' : ''}`} data-testid={`result-${f.key}`}>
              <span className="num" aria-hidden="true">{sent ? <Icon name="check" /> : i + 1}</span>
              <div className="what">
              <h2>{who(f)}</h2>
              <p>{t(`err.${f.flag.error_type}`)}</p>
              <p className="quiet goes"><Icon name="mail" />{t('result.goes', { route: t(`route.${routeFor(f.flag.error_type)}`) })}</p>
              {f.flag.error_type === 'not_your_loan' && enquiries.filter((e) => e.linkedAccount === f.flag.account)
                .map((e) => <p key={e.enquiry.date} className="quiet">{e.enquiry.member_name}, {longDate(lang, e.enquiry.date)}: {t('result.enquiryLinked', { who: who(f) })}</p>)}
              {sent && <p className="sentmark">{t('result.sent', { date: longDate(lang, sent.filed) })}</p>}
              </div>
              <div className="act">
              <button type="button" className={`button ${f === nextUp ? 'primary' : 'plain'}`}
                onClick={() => go({ name: 'letter', id: f.key })}>{t('result.see')}</button>
              <button type="button" className="link" onClick={() => go({ name: 'question', id: questionFor(f) })}>{t('q.change')}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="others">
      {by('parked').length > 0 && (
        <section className="panel">
          <h2>{t('result.parked')}</h2>
          <ul className="plainlist">
            {by('parked').map((f) => (
              <li key={f.key} className="parked">
                <h3>{who(f)}</h3>
                <p>{t(`err.${f.flag.error_type}`)}</p>
                <p>{t(findKey(f))}</p>
                <button type="button" className="button plain" onClick={() => go({ name: 'question', id: questionFor(f) })}>{t('result.answer')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {by('correct').length > 0 && (
        <section className="panel">
          <h2>{t('result.correct')}</h2>
          <p>{t('result.correctText')}</p>
          <ul className="plainlist">
            {by('correct').map((f) => (
              <li key={f.key}><button type="button" className="link" onClick={() => go({ name: 'question', id: f.key })}>{who(f)}</button></li>
            ))}
          </ul>
        </section>
      )}
      {unknown.length > 0 && (
        <section className="panel">
          <h2>{t('result.enquiries')}</h2>
          <p>{t('result.enquiriesText')}</p>
          <ul className="plainlist">
            {unknown.map((e) => <li key={`${e.enquiry.member_name}${e.enquiry.date}`}>{e.enquiry.member_name}, {longDate(lang, e.enquiry.date)}</li>)}
          </ul>
        </section>
      )}
      {notes.length > 0 && (
        <section className="panel">
          <h2>{t('result.check')}</h2>
          <p>{t('result.checkText')}</p>
          <ul className="plainlist">{notes.map(({ a, n }, i) => <li key={i}>{a.member_name ?? '–'}: {n.reason}</li>)}</ul>
        </section>
      )}
      </div>
      {disputed.length > 0 && <Disclaimer />}
    </>
  );
}
