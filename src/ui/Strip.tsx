// The agent strip: five steps, and a short log of what was done and why.
import { useState } from 'react';
import { caseClock } from '../core/cases';
import { isStale, reportAge } from '../core/clock';
import { parseDate } from '../core/dates';
import { isAnswered } from '../core/flow';
import { routeFor } from '../core/routes';
import { longDate } from '../i18n';
import type { StringKey } from '../i18n/en';
import { useApp, type AppState } from './app';
import { countEntries, Icon, reasonFor, whoFor } from './parts';

const STEPS = ['reading', 'checking', 'asking', 'drafting', 'tracking'] as const;
type Step = (typeof STEPS)[number];

function currentStep({ route }: AppState): Step {
  switch (route.name) {
    case 'check': return 'reading';
    case 'report': return 'checking';
    case 'question': return 'asking';
    case 'tracker': return 'tracking';
    default: return 'drafting';
  }
}

function logFor(step: Step, app: AppState): string[] {
  const { t, lang, session, analysis, saved, today } = app;
  if (step === 'tracking') {
    return saved.cases.map((c) => t('log.sent', {
      who: c.lender ?? t('details.title'), date: longDate(lang, c.filed),
      end: longDate(lang, caseClock(c, today(c.sample)).finalDue),
    }));
  }
  if (!session || !analysis) return [];
  const { report } = session;
  const account = (ref: string | null) => report.accounts.find((a) => a.ref === ref);
  const unread = report.accounts.filter((a) => a.unread?.length).length;
  const disputed = analysis.flags.filter((f) => f.state === 'disputed');
  const kept = analysis.flags.filter((f) => f.state === 'correct').length;
  switch (step) {
    case 'reading':
      return [
        session.sample === null ? t('log.readPdf') : t('log.readSample', { n: session.sample }),
        t('log.found', countEntries(t, report.accounts)),
        ...(session.repaired ? [t('log.repaired', { n: session.repaired })] : []),
        ...(unread ? [t('log.unread', { n: unread })] : []),
        ...(session.aiDown ? [t(session.aiOff ? 'log.aiDown' : 'upload.aiSome')] : []),
      ];
    case 'checking': {
      if (!session.readConfirmed) return [];
      const day = parseDate(report.report_date);
      const now = today(session.sample);
      return [
        t('log.checked', { n: report.accounts.length }),
        ...(day === null ? [] : [t(isStale(day, now) ? 'log.stale' : 'log.fresh', { n: reportAge(day, now) })]),
        ...analysis.flags.map((f) => t('log.flag', {
          who: whoFor(t, account(f.flag.account)), reason: reasonFor(t, lang, f.flag, account(f.flag.account)),
        })),
        ...(analysis.flags.length ? [] : [t('log.noFlags')]),
      ];
    }
    case 'asking': {
      const done = analysis.questions.filter((q) => isAnswered(q, session)).length;
      if (!done) return [];
      return [
        t('log.asked', { done, n: analysis.questions.length }),
        ...(disputed.length ? [t('log.confirmed', { n: disputed.length })] : []),
        ...(kept ? [t('log.kept', { n: kept })] : []),
      ];
    }
    case 'drafting':
      return disputed.flatMap((f) => {
        const who = whoFor(t, account(f.flag.account));
        const route = t(`route.${routeFor(f.flag.error_type)}`);
        return [
          t('log.routeLine', { who, route }),
          ...(typeof session.wording[f.key] === 'object' ? [t('log.letterAi', { who })] : []),
        ];
      });
  }
}

export function Strip() {
  const app = useApp();
  const { t } = app;
  const [open, setOpen] = useState<Step | null>(null);
  const now = STEPS.indexOf(currentStep(app));
  const lines = open ? logFor(open, app) : [];
  return (
    <nav className="agent" aria-label={t('strip.label')}>
      <ol>
        {STEPS.map((step, i) => {
          const state = i < now ? 'done' : i === now ? 'now' : 'next';
          return (
            <li key={step} className={state} aria-current={state === 'now' ? 'step' : undefined}>
              <button type="button" aria-expanded={open === step} aria-controls="agent-log"
                onClick={() => setOpen(open === step ? null : step)}>
                <span className="dot">{state === 'done' ? <Icon name="check" /> : i + 1}</span>
                <span>{t(`strip.${step}` as StringKey)}</span>
                <span className="sr">{t(`strip.${state}` as StringKey)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="guide"><b>{t('strip.stepOf', { n: now + 1 })}</b> {t(`strip.help.${STEPS[now]!}`)}</p>
      <div id="agent-log" className="log" hidden={!open}>
        {open && (
          <>
            <h2>{t('log.title', { step: t(`strip.${open}` as StringKey) })}</h2>
            {lines.length ? <ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p>{t('log.none')}</p>}
            <button type="button" className="link" onClick={() => setOpen(null)}>{t('app.close')}</button>
          </>
        )}
      </div>
    </nav>
  );
}
