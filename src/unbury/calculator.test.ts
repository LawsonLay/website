import { describe, expect, it } from 'vitest';
import {
  calculateLoans,
  getPlanProgressAtDate,
  solveMonthlyPaymentForTargetDate,
  sortLoans,
} from './calculator';
import type { ParsedLoan, YearMonth } from './types';

const START: YearMonth = { year: 2026, month: 0 };

const sampleLoans: ParsedLoan[] = [
  { id: 'card', name: 'Credit Card', balance: 6000, minPayment: 180, interest: 24 },
  { id: 'small', name: 'Small Loan', balance: 1500, minPayment: 75, interest: 8 },
  { id: 'zero', name: 'Zero Promo', balance: 1200, minPayment: 100, interest: 0 },
];

describe('sortLoans', () => {
  it('sorts avalanche highest interest first including 0% APR', () => {
    const sorted = sortLoans(sampleLoans, 'avalanche');
    expect(sorted.map((l) => l.id)).toEqual(['card', 'small', 'zero']);
  });

  it('sorts snowball lowest balance first', () => {
    const sorted = sortLoans(sampleLoans, 'snowball');
    expect(sorted.map((l) => l.id)).toEqual(['zero', 'small', 'card']);
  });
});

describe('calculateLoans', () => {
  it('calculates 0% APR loan accurately with zero interest', () => {
    const res = calculateLoans([sampleLoans[2]], 100, 'avalanche', START);
    expect(res.status).toBe('ok');
    expect(res.totalInterestPaid).toBe(0);
    expect(res.finalPayoffDate).toEqual({ year: 2026, month: 11 });
  });

  it('rolls over extra payment in the same month without double deduction', () => {
    const twoLoans: ParsedLoan[] = [
      { id: 'a', name: 'Loan A', balance: 200, minPayment: 100, interest: 12 },
      { id: 'b', name: 'Loan B', balance: 1000, minPayment: 100, interest: 6 },
    ];
    const res = calculateLoans(twoLoans, 400, 'avalanche', START);
    expect(res.status).toBe('ok');

    const a = res.loanResults.find((r) => r.loan.id === 'a')!;
    const b = res.loanResults.find((r) => r.loan.id === 'b')!;

    expect(a.schedule[0].payment).toBe(202);
    expect(a.schedule[0].principalRemaining).toBe(0);
    expect(b.schedule[0].payment).toBe(198);
    expect(b.schedule[0].interestPaid).toBe(5);
    expect(b.schedule[0].principalPaid).toBe(193);
    expect(b.schedule[0].principalRemaining).toBe(807);
  });

  it('avalanche pays less total interest than snowball', () => {
    const ava = calculateLoans(sampleLoans, 550, 'avalanche', START);
    const sb = calculateLoans(sampleLoans, 550, 'snowball', START);
    expect(ava.status).toBe('ok');
    expect(sb.status).toBe('ok');
    expect(ava.totalInterestPaid).toBeLessThan(sb.totalInterestPaid);
  });

  it('detects impossible plans that take centuries to pay off', () => {
    const trap: ParsedLoan[] = [
      { id: 'trap', name: 'Trap', balance: 50000, minPayment: 100, interest: 24 },
    ];
    const res = calculateLoans(trap, 100, 'avalanche', START);
    expect(res.status).toBe('impossible');
  });

  it('preserves exact penny accounting invariants even with temporary negative amortization', () => {
    const loans: ParsedLoan[] = [
      { id: 'high', name: 'High Card', balance: 2000, minPayment: 100, interest: 26 },
      { id: 'neg', name: 'Big Loan', balance: 20000, minPayment: 200, interest: 18 },
    ];
    const res = calculateLoans(loans, 900, 'avalanche', START);
    expect(res.status).toBe('ok');

    for (const lr of res.loanResults) {
      let sumPayments = 0;
      let sumPrincipal = 0;
      let sumInterest = 0;
      let prevBal = lr.loan.balance;

      for (const row of lr.schedule) {
        expect(Math.round((row.principalPaid + row.interestPaid) * 100)).toBe(
          Math.round(row.payment * 100)
        );
        expect(Math.round((prevBal - row.principalPaid) * 100)).toBe(
          Math.round(row.principalRemaining * 100)
        );
        prevBal = row.principalRemaining;
        sumPayments += row.payment;
        sumPrincipal += row.principalPaid;
        sumInterest += row.interestPaid;
      }

      expect(sumPrincipal).toBeCloseTo(lr.loan.balance, 2);
      expect(sumInterest).toBeCloseTo(lr.totalInterestPaid, 2);
      expect(sumPayments).toBeCloseTo(lr.loan.balance + lr.totalInterestPaid, 2);
    }
  });
});

describe('getPlanProgressAtDate', () => {
  it('computes 0% at plan start, partial progress mid-plan, and 100% after payoff', () => {
    const plan = calculateLoans([sampleLoans[2]], 100, 'avalanche', START);

    const atStart = getPlanProgressAtDate(plan, { year: 2026, month: 0 });
    expect(atStart.monthsElapsed).toBe(0);
    expect(atStart.principalPaidToDate).toBe(0);
    expect(atStart.principalRemaining).toBe(1200);
    expect(atStart.percentComplete).toBe(0);
    expect(atStart.isComplete).toBe(false);

    const mid = getPlanProgressAtDate(plan, { year: 2026, month: 6 });
    expect(mid.monthsElapsed).toBe(6);
    expect(mid.principalPaidToDate).toBe(600);
    expect(mid.principalRemaining).toBe(600);
    expect(mid.percentComplete).toBe(50);
    expect(mid.loansPaidOffCount).toBe(0);

    const done = getPlanProgressAtDate(plan, { year: 2027, month: 0 });
    expect(done.principalPaidToDate).toBe(1200);
    expect(done.principalRemaining).toBe(0);
    expect(done.percentComplete).toBe(100);
    expect(done.loansPaidOffCount).toBe(1);
    expect(done.isComplete).toBe(true);
  });

  it('tracks individual loan payoff and drops remaining weighted APR as high-rate loans clear', () => {
    const plan = calculateLoans(sampleLoans, 700, 'avalanche', START);
    const atStart = getPlanProgressAtDate(plan, START);
    const later = getPlanProgressAtDate(plan, { year: 2027, month: 2 });

    expect(later.principalPaidToDate).toBeGreaterThan(0);
    expect(later.loansPaidOffCount).toBeGreaterThanOrEqual(1);
    expect(later.remainingWeightedApr).toBeLessThan(atStart.remainingWeightedApr);
  });
});

describe('solveMonthlyPaymentForTargetDate', () => {
  it('solves the exact penny monthly payment to hit a target date', () => {
    const target: YearMonth = { year: 2027, month: 5 };
    const sol = solveMonthlyPaymentForTargetDate(
      sampleLoans,
      400,
      'avalanche',
      START,
      target
    );

    expect(sol.status).toBe('ok');
    expect(sol.resultingPlan?.status).toBe('ok');
    expect(sol.resultingPlan!.finalPayoffDate).toEqual(target);
    expect(sol.deltaVsCurrentPayment).toBeGreaterThan(0);
    expect(sol.interestDeltaVsCurrent!).toBeGreaterThan(0);

    const oneCentLess = calculateLoans(
      sampleLoans,
      Math.round((sol.requiredMonthlyPayment - 0.01) * 100) / 100,
      'avalanche',
      START
    );
    expect(oneCentLess.status).toBe('ok');
    expect(
      oneCentLess.finalPayoffDate!.year * 12 + oneCentLess.finalPayoffDate!.month
    ).toBeGreaterThan(target.year * 12 + target.month);
  });

  it('rejects target dates earlier than plan start date', () => {
    const sol = solveMonthlyPaymentForTargetDate(
      sampleLoans,
      500,
      'avalanche',
      START,
      { year: 2025, month: 11 }
    );
    expect(sol.status).toBe('invalid_date');
  });
});
