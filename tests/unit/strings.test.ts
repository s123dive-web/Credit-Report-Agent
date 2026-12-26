import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { glossaryEn } from '../../src/i18n/glossary.en';
import { glossaryHi } from '../../src/i18n/glossary.hi';
import { hi } from '../../src/i18n/hi';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

it('has every string in both languages, with the same values to fill in', () => {
  expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    expect(holes(hi[k]), k).toEqual(holes(en[k]));
    expect(hi[k].trim(), k).not.toBe('');
  }
});
it('explains every term in both languages (M16)', () => {
  expect(Object.keys(glossaryHi).sort()).toEqual(Object.keys(glossaryEn).sort());
  for (const [label, meaning] of [...Object.values(glossaryEn), ...Object.values(glossaryHi)]) {
    expect(label && meaning).toBeTruthy();
  }
  for (const field of Object.keys(JSON.parse(readFileSync('sample-data/sample-credit-report-1-closed-still-active.json', 'utf8')).accounts[0])) {
    if (field !== 'ref') expect(glossaryEn, field).toHaveProperty(field);
  }
});

// M14. Every string that states a rule, right, deadline or amount, reviewed against "Legal facts" in CLAUDE.md.
const REVIEWED = [
  'home.days', 'home.daysText', 'home.rupees', 'home.rupeesText', 'home.complaintsText', 'log.stale', 'log.fresh',
  'log.sent', 'report.stale', 'report.noDate', 'samples.5d', 'letter.portalText', 'letter.emailBureauText',
  'tracker.emptyText', 'tracker.sentLine', 'tracker.ackNote', 'tracker.lender', 'tracker.bureau', 'tracker.ringLabel',
  'tracker.meter', 'tracker.meterFinal', 'tracker.meterMath', 'tracker.meterMath_one', 'tracker.notAuto',
  'tracker.notCovered', 'tracker.ombudsman', 'tracker.ombudsmanGo', 'tracker.claimTitle', 'tracker.calendar',
  'tracker.event21', 'tracker.event30', 'app.disclaimer', 'tracker.of30', 'tracker.lateMoney', 'claim.late', 'claim.late_one',
];
it('makes no legal statement outside the reviewed list', () => {
  const legal = /RBI|ombudsman|circular|compensat|\bowed\b(?!\.)|Rs 100|\b(21|30|60) days|day (21|30)\b|working days|court|legal|time limit|acknowledg|bureau cannot/i;
  const found = Object.entries(en).filter(([k, v]) => legal.test(v) && !k.startsWith('reason.')).map(([k]) => k);
  expect(found.filter((k) => !REVIEWED.includes(k))).toEqual([]);
});
it('promises nothing and accuses nobody', () => {
  for (const v of Object.values(en)) expect(v).not.toMatch(/fraud|guarantee|improve your score|will be paid|higher score/i);
});
it('uses no raw HTML insertion anywhere', () => {
  for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x))) {
    expect(readFileSync(`src/${f}`, 'utf8'), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML|document\.write|\beval\(/);
  }
});
