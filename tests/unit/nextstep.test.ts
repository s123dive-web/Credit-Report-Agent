import { describe, expect, it } from 'vitest';
import { caseClock, makeCase, type Case } from '../../src/core/cases';
import { analyse } from '../../src/core/flow';
import { nextStep, type Known } from '../../src/core/nextstep';
import { sampleReport } from '../../src/data/samples';

const report = sampleReport(1);
const { flag } = analyse({ report, input: {}, answers: {}, months: {}, aiNotes: {} }).flags[0]!;
const base = makeCase('a', 1, report, flag, flag.evidence, 'yes', { lender: 'letter', bureau: null }, 1000);
const step = (day: number, cases: Partial<Case>[], known: Partial<Known> = {}) => {
  const all = cases.map((x) => {
    const c = { ...base, ...x };
    return { c, today: 1000 + day, clock: caseClock(c, 1000 + day) };
  });
  const s = nextStep(all, { letters: 0, claiming: [], skipped: [], ...known });
  return [s.kind, 'c' in s ? s.c.id : 'until' in s ? s.until - 1000 : null];
};

describe('the next step in the tracker', () => {
  it('waits for the lender, then for day 30, and never until today', () => {
    expect(step(0, [{}])).toEqual(['wait', 21]);
    expect(step(20, [{}])).toEqual(['wait', 21]);
    expect(step(21, [{}])).toEqual(['wait', 30]);
    expect(step(30, [{}])).toEqual(['wait', 30]);
  });
  it('asks once time is up, then offers the claim, then moves to the next dispute', () => {
    const two = [{ id: 'a' }, { id: 'b' }];
    expect(step(31, two)).toEqual(['ask', 'a']);
    expect(step(31, two, { shown: 'a', claiming: ['a'] })).toEqual(['claim', 'a']);
    expect(step(31, [{ id: 'a', claimedOn: 1031 }, { id: 'b' }], { shown: 'a', claiming: ['a'] })).toEqual(['ask', 'b']);
    expect(step(31, [{ id: 'a', claimedOn: 1031 }, { id: 'b', claimedOn: 1031 }])).toEqual(['claimed', 'a']);
  });
  it('puts a dispute whose time is up before a letter, and a letter before waiting', () => {
    expect(step(31, [{}], { letters: 1 })).toEqual(['ask', 'a']);
    expect(step(3, [{}], { letters: 1 })).toEqual(['letter', null]);
  });
  it('offers a claim for a late fix, until it is sent or skipped', () => {
    expect(step(50, [{ fixedOn: 1033 }])).toEqual(['late', 'a']);
    expect(step(50, [{ fixedOn: 1033 }], { skipped: ['a'] })).toEqual(['done', null]);
    expect(step(50, [{ fixedOn: 1033, claimedOn: 1040 }])).toEqual(['done', null]);
    expect(step(50, [{ fixedOn: 1030 }])).toEqual(['done', null]);
  });
});
