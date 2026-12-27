// A stand-in AI service for the tests. Its replies are written by hand: no real reply has been recorded yet.
import type { Ask, Provider } from '../api/_lib/providers';

interface LetterData { error: string; facts: { field: string; value: string }[]; months: string[] }
const reply = (user: string): unknown => {
  const d = JSON.parse(user) as Record<string, unknown>;
  if ('missing' in d) {
    // Reads the cell after the label, as a model would.
    const rows = (d.text as string).split('\n').map((r) => r.split(' | '));
    const label: Record<string, string[]> = { date_closed: ['CLOSURE DATE', 'CLOSING DAY'], current_balance: ['BALANCE TODAY'] };
    return { values: (d.missing as string[]).flatMap((field) => {
      for (const l of label[field] ?? []) {
        const row = rows.find((r) => r.includes(l));
        if (row) return [{ field, value: row[row.indexOf(l) + 1] }];
      }
      return [];
    }) };
  }
  if ('found' in d) return { items: [] };
  const { facts } = d as unknown as LetterData;
  const lender = facts.find((f) => f.field === 'member_name')!.value;
  return {
    what: `I am writing about an account reported by ${lender}. I have checked this entry and it does not match what happened.`,
    ask: 'Please check your records and correct this entry in my credit report.',
  };
};
export const fakeAi: Provider = async (a: Ask) => reply(a.user);
