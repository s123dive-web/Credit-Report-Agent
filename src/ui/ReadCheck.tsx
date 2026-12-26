import { useState, type FormEvent } from 'react';
import { parseDate } from '../core/dates';
import type { Account, AccountField } from '../core/types';
import { money, monthLabel, term } from '../i18n';
import { useApp } from './app';
import { BackLink } from './Home';
import { ConfirmButton, countEntries, fieldNames, Icon, openState, termFor, Title } from './parts';

const TEXTS = ['member_name', 'account_type', 'account_number', 'credit_facility_status'] as const;
const DAYS = ['date_opened', 'date_of_last_payment', 'date_closed', 'date_reported_and_certified'] as const;
const AMOUNTS = ['sanctioned_amount', 'credit_limit', 'current_balance', 'amount_overdue'] as const;

export function ReadCheck() {
  const { t, go, session, setSession, update } = useApp();
  const { accounts } = session!.report;
  return (
    <>
      <div className="where"><BackLink onBack={() => go({ name: session!.sample === null ? 'upload' : 'samples' })} /></div>
      <div className="heading">
      <Title>{accounts.length ? t('check.title', countEntries(t, accounts)) : t('check.none')}</Title>
      <p className="quiet">{t('check.lead')}</p>
      </div>
      {session!.aiDown && <p className="notice" role="status">{t(session!.aiOff ? 'upload.aiDown' : 'upload.aiSome')}</p>}
      <ul className="rows">
        {accounts.map((a) => <li key={a.ref}><Entry account={a} /></li>)}
      </ul>
      <div className="dock">
        <button type="button" className="button primary" onClick={() => {
          setSession((s) => ({ ...s, readConfirmed: true }));
          update((s) => ({ ...s, unfinishedUpload: session!.sample === null }));
          go({ name: 'report' });
        }}>{t('check.yes')}</button>
      </div>
    </>
  );
}

function Entry({ account: a }: { account: Account }) {
  const { t, lang, session, setSession } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const label = (f: AccountField) => term(lang, termFor(f, a)).label;
  const filled = session!.repairedFields[a.ref] ?? [];

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const get = (name: string) => String(form.get(name) ?? '').trim();
    const next: Account = { ...a, payment_history: { ...a.payment_history } };
    for (const f of TEXTS) next[f] = get(f) || null;
    for (const f of DAYS) {
      if (get(f) && parseDate(get(f)) === null) return setError(t('check.badDate'));
      next[f] = get(f) || null;
    }
    for (const f of AMOUNTS) {
      const digits = get(f).replace(/[,\s]/g, '');
      if (digits && !/^\d+$/.test(digits)) return setError(t('check.badNumber'));
      next[f] = digits ? Number(digits) : null;
    }
    for (const m of Object.keys(a.payment_history)) {
      const mark = get(m).toUpperCase();
      if (!/^(\d{1,3}|XXX|STD|SMA|SUB|DBT|LSS)$/.test(mark)) return setError(t('check.badMark'));
      next.payment_history[m] = /^\d+$/.test(mark) ? mark.padStart(3, '0') : mark;
    }
    // Every field on this form has now been seen by the borrower. The rest stay unread.
    const seen = new Set<AccountField>([...TEXTS, ...DAYS, ...AMOUNTS,
      ...(Object.keys(a.payment_history).length ? ['payment_history' as const] : [])]);
    const unread = (a.unread ?? []).filter((f) => !seen.has(f));
    if (unread.length) next.unread = unread;
    else delete next.unread;
    setSession((s) => ({
      ...s,
      report: { ...s.report, accounts: s.report.accounts.map((x) => (x.ref === a.ref ? next : x)) },
      repairedFields: { ...s.repairedFields, [a.ref]: [] },
      drafts: {}, wording: {},
      // The AI looked at the entry as it was before this correction.
      aiNotes: { ...s.aiNotes, [a.ref]: [] },
    }));
    setError(null);
    setOpen(false);
  };
  const input = (name: string, text: string, value: string, mode?: 'numeric') => (
    <label key={name}><span>{text}</span>
      <input name={name} defaultValue={value} inputMode={mode} autoComplete="off" /></label>
  );
  return (
    <article className="read">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <span className="id"><h2>{a.member_name ?? '–'}</h2>
            <span className="kind">{a.account_type ?? '–'} · {t(`card.${openState(a)}`)}</span>
            {a.current_balance !== null && <span className="kind">{t('card.balance', { amount: money(a.current_balance) })}</span>}</span>
          <span className="edit"><Icon name="edit" />{t('check.edit')}</span>
          {!!a.unread?.length && <span className="note">{t('check.unread', { fields: fieldNames(lang, a.unread) })}</span>}
          {!!filled.length && <span className="note">{t('check.repaired', { fields: fieldNames(lang, filled) })}</span>}
        </summary>
        {open && (
          <form onSubmit={save} noValidate>
            <p className="quiet">{t('check.dateHint')}</p>
            {TEXTS.map((f) => input(f, label(f), a[f] ?? ''))}
            {DAYS.map((f) => input(f, label(f), a[f] ?? '', 'numeric'))}
            {AMOUNTS.map((f) => input(f, label(f), a[f]?.toString() ?? '', 'numeric'))}
            {!!Object.keys(a.payment_history).length && (
              <details><summary>{t('check.marks')}</summary>
                <div className="marks">
                  {Object.keys(a.payment_history).sort().reverse()
                    .map((m) => input(m, monthLabel(lang, m), a.payment_history[m]!))}
                </div>
              </details>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <button type="submit" className="button primary">{t('check.save')}</button>
            <ConfirmButton label={t('check.remove')} sure={t('check.removeSure')} onConfirm={() =>
              setSession((s) => ({ ...s, report: { ...s.report, accounts: s.report.accounts.filter((x) => x.ref !== a.ref) } }))} />
          </form>
        )}
      </details>
    </article>
  );
}
