import type {
  CalculationResult,
  LoanProgressSnapshot,
  LoanResult,
  MonthlyRow,
  ParsedLoan,
  PaymentType,
  PlanProgressSnapshot,
  TargetDateSolution,
  YearMonth,
} from './types';
import {
  addMonths,
  compareYearMonth,
  formatDollars,
  formatYearMonth,
  getCurrentYearMonth,
  monthsBetween,
  roundCents,
} from './format';

const MAX_MONTHS = 1200; // 100 years safeguard
const EPSILON = 0.004;

/**
 * Sorts loans according to Unbury.me strategy:
 * - Avalanche: highest interest rate first (tie-break: lowest balance)
 * - Snowball: lowest balance first (tie-break: highest interest rate)
 * Handles 0% APR loans accurately.
 */
export function sortLoans(loans: ParsedLoan[], paymentType: PaymentType): ParsedLoan[] {
  const indexed = loans.map((loan, idx) => ({ loan, idx }));
  indexed.sort((a, b) => {
    if (paymentType === 'avalanche') {
      if (b.loan.interest !== a.loan.interest) return b.loan.interest - a.loan.interest;
      if (a.loan.balance !== b.loan.balance) return a.loan.balance - b.loan.balance;
      return a.idx - b.idx;
    }
    if (a.loan.balance !== b.loan.balance) return a.loan.balance - b.loan.balance;
    if (b.loan.interest !== a.loan.interest) return b.loan.interest - a.loan.interest;
    return a.idx - b.idx;
  });
  return indexed.map((x) => x.loan);
}

/**
 * Penny-accurate monthly payoff amortization engine with clean rollover.
 */
export function calculateLoans(
  loans: ParsedLoan[],
  totalMonthlyPayment: number,
  paymentType: PaymentType,
  startDate: YearMonth = getCurrentYearMonth()
): CalculationResult {
  const activeLoans = loans.filter((l) => l.balance > EPSILON);
  if (activeLoans.length === 0) {
    return {
      status: 'empty',
      startDate,
      totalMinPayment: 0,
      effectiveMonthlyPayment: 0,
      finalPayoffDate: null,
      totalInterestPaid: 0,
      loanResults: [],
    };
  }

  const sorted = sortLoans(activeLoans, paymentType);
  const totalMinPayment = roundCents(
    sorted.reduce((sum, l) => sum + Math.max(0, l.minPayment), 0)
  );
  const effectiveMonthlyPayment = roundCents(
    Math.max(totalMonthlyPayment, totalMinPayment)
  );

  const state = sorted.map((loan) => ({
    loan,
    balance: roundCents(loan.balance),
    monthlyRate: Math.max(0, loan.interest) / 100 / 12,
    minPayment: roundCents(Math.max(0, loan.minPayment)),
    totalInterestPaid: 0,
    payoffDate: startDate,
    finished: false,
    schedule: [] as MonthlyRow[],
  }));

  let remainingLoans = state.length;
  let monthIndex = 0;

  while (remainingLoans > 0) {
    if (monthIndex >= MAX_MONTHS) {
      return {
        status: 'impossible',
        errorMessage:
          'One or more of the current loans will take centuries to pay off. Please increase your payment or use more reasonable loan information.',
        startDate,
        totalMinPayment,
        effectiveMonthlyPayment,
        finalPayoffDate: null,
        totalInterestPaid: 0,
        loanResults: [],
      };
    }

    const currentDate = addMonths(startDate, monthIndex);
    const interestAccrued = new Array<number>(state.length).fill(0);
    const unpaidInterest = new Array<number>(state.length).fill(0);
    const paymentMade = new Array<number>(state.length).fill(0);
    const wasActive = new Array<boolean>(state.length).fill(false);

    // 1. Accrue monthly interest and apply minimum payments
    let totalMinApplied = 0;
    for (let i = 0; i < state.length; i++) {
      const s = state[i];
      if (s.finished) continue;
      wasActive[i] = true;

      const interest = roundCents(s.balance * s.monthlyRate);
      interestAccrued[i] = interest;
      unpaidInterest[i] = interest;

      const need = roundCents(s.balance + interest);
      const minPay = Math.min(s.minPayment, need);
      if (minPay > 0) {
        const iPart = Math.min(minPay, unpaidInterest[i]);
        unpaidInterest[i] = roundCents(unpaidInterest[i] - iPart);
        const pPart = roundCents(minPay - iPart);
        s.balance = roundCents(Math.max(0, s.balance - pPart));
        paymentMade[i] = roundCents(paymentMade[i] + minPay);
        totalMinApplied = roundCents(totalMinApplied + minPay);
      }
    }

    // 2. Distribute leftover rollover / extra payment in priority order
    let focusPool = roundCents(Math.max(0, effectiveMonthlyPayment - totalMinApplied));
    for (let i = 0; i < state.length && focusPool > EPSILON; i++) {
      const s = state[i];
      if (!wasActive[i]) continue;
      const need = roundCents(s.balance + unpaidInterest[i]);
      if (need <= EPSILON) continue;

      const applied = roundCents(Math.min(focusPool, need));
      const iPart = Math.min(applied, unpaidInterest[i]);
      unpaidInterest[i] = roundCents(unpaidInterest[i] - iPart);
      const pPart = roundCents(applied - iPart);
      s.balance = roundCents(Math.max(0, s.balance - pPart));
      paymentMade[i] = roundCents(paymentMade[i] + applied);
      focusPool = roundCents(Math.max(0, focusPool - applied));
    }

    // 3. Capitalize any unpaid interest (if min payment < monthly interest) and record row
    for (let i = 0; i < state.length; i++) {
      const s = state[i];
      if (!wasActive[i]) continue;

      if (unpaidInterest[i] > EPSILON) {
        s.balance = roundCents(s.balance + unpaidInterest[i]);
      }

      // Exact net principal reduction this month (negative if unpaid interest capitalized)
      const netPrincipalPaid = roundCents(paymentMade[i] - interestAccrued[i]);

      s.totalInterestPaid = roundCents(s.totalInterestPaid + interestAccrued[i]);

      if (s.balance <= EPSILON) {
        s.balance = 0;
        s.finished = true;
        s.payoffDate = currentDate;
        remainingLoans--;
      }

      s.schedule.push({
        monthIndex,
        date: currentDate,
        payment: paymentMade[i],
        principalPaid: netPrincipalPaid,
        interestPaid: interestAccrued[i],
        principalRemaining: s.balance,
        totalInterestPaid: s.totalInterestPaid,
      });
    }

    monthIndex++;
  }

  const loanResults: LoanResult[] = state.map((s) => ({
    loan: s.loan,
    payoffDate: s.payoffDate,
    totalInterestPaid: s.totalInterestPaid,
    schedule: s.schedule,
  }));

  let finalPayoffDate: YearMonth | null = null;
  let totalInterestPaid = 0;
  for (const r of loanResults) {
    totalInterestPaid = roundCents(totalInterestPaid + r.totalInterestPaid);
    if (!finalPayoffDate || compareYearMonth(r.payoffDate, finalPayoffDate) > 0) {
      finalPayoffDate = r.payoffDate;
    }
  }

  return {
    status: 'ok',
    startDate,
    totalMinPayment,
    effectiveMonthlyPayment,
    finalPayoffDate,
    totalInterestPaid,
    loanResults,
  };
}

/**
 * Computes exact plan progress as of `asOfDate` relative to `result.startDate`.
 */
export function getPlanProgressAtDate(
  result: CalculationResult,
  asOfDate: YearMonth
): PlanProgressSnapshot {
  const diff = monthsBetween(result.startDate, asOfDate);
  const isBeforeStart = diff < 0;
  const monthsElapsed = Math.max(0, diff);

  const byLoanId: Record<string, LoanProgressSnapshot> = {};

  if (result.status !== 'ok' || result.loanResults.length === 0) {
    return {
      asOfDate,
      monthsElapsed: 0,
      monthsRemaining: 0,
      totalInitialPrincipal: 0,
      principalPaidToDate: 0,
      principalRemaining: 0,
      interestPaidToDate: 0,
      percentComplete: 0,
      loansPaidOffCount: 0,
      totalLoansCount: 0,
      remainingWeightedApr: 0,
      isComplete: false,
      isBeforeStart,
      byLoanId,
    };
  }

  const totalPlanMonths = Math.max(...result.loanResults.map((r) => r.schedule.length));
  const monthsRemaining = Math.max(0, totalPlanMonths - monthsElapsed);

  let totalInitialPrincipal = 0;
  let principalRemaining = 0;
  let interestPaidToDate = 0;
  let loansPaidOffCount = 0;
  let weightedAprSum = 0;

  for (const lr of result.loanResults) {
    const orig = roundCents(lr.loan.balance);
    totalInitialPrincipal = roundCents(totalInitialPrincipal + orig);

    let rem = orig;
    let intPaid = 0;
    let isPaidOff = false;

    if (monthsElapsed === 0) {
      rem = orig;
      intPaid = 0;
      isPaidOff = orig <= EPSILON;
    } else if (monthsElapsed >= lr.schedule.length) {
      rem = 0;
      intPaid = lr.totalInterestPaid;
      isPaidOff = true;
    } else {
      const row = lr.schedule[monthsElapsed - 1];
      rem = row.principalRemaining;
      intPaid = row.totalInterestPaid;
      isPaidOff = rem <= EPSILON;
    }

    const pPaid = roundCents(Math.max(0, orig - rem));
    const pct = orig > 0 ? Math.min(100, roundCents((pPaid / orig) * 100)) : 100;

    if (isPaidOff) loansPaidOffCount++;
    principalRemaining = roundCents(principalRemaining + rem);
    interestPaidToDate = roundCents(interestPaidToDate + intPaid);
    weightedAprSum += rem * lr.loan.interest;

    byLoanId[lr.loan.id] = {
      loanId: lr.loan.id,
      originalBalance: orig,
      remainingBalance: rem,
      principalPaid: pPaid,
      interestPaidToDate: intPaid,
      percentPaid: pct,
      isPaidOff,
    };
  }

  const principalPaidToDate = roundCents(
    Math.max(0, totalInitialPrincipal - principalRemaining)
  );
  const percentComplete =
    totalInitialPrincipal > 0
      ? Math.min(100, roundCents((principalPaidToDate / totalInitialPrincipal) * 100))
      : 0;
  const remainingWeightedApr =
    principalRemaining > EPSILON ? weightedAprSum / principalRemaining : 0;

  return {
    asOfDate,
    monthsElapsed,
    monthsRemaining,
    totalInitialPrincipal,
    principalPaidToDate,
    principalRemaining,
    interestPaidToDate,
    percentComplete,
    loansPaidOffCount,
    totalLoansCount: result.loanResults.length,
    remainingWeightedApr,
    isComplete: principalRemaining <= EPSILON && totalInitialPrincipal > EPSILON,
    isBeforeStart,
    byLoanId,
  };
}

/**
 * Solves for the exact minimum monthly payment (accurate to the penny) required to
 * pay off all loans on or before `targetDate`, given `startDate` and `paymentType`.
 */
export function solveMonthlyPaymentForTargetDate(
  loans: ParsedLoan[],
  currentMonthlyPayment: number,
  paymentType: PaymentType,
  startDate: YearMonth,
  targetDate: YearMonth
): TargetDateSolution {
  const activeLoans = loans.filter((l) => l.balance > EPSILON);
  if (activeLoans.length === 0) {
    return {
      status: 'empty',
      requiredMonthlyPayment: 0,
      deltaVsCurrentPayment: 0,
      interestDeltaVsCurrent: null,
      message: 'Add at least one loan to calculate a target monthly payment.',
    };
  }

  const targetMonthsAllowed = monthsBetween(startDate, targetDate) + 1;
  if (targetMonthsAllowed < 1) {
    return {
      status: 'invalid_date',
      requiredMonthlyPayment: 0,
      deltaVsCurrentPayment: 0,
      interestDeltaVsCurrent: null,
      message: `Choose a target date on or after your plan start date (${formatYearMonth(startDate)}).`,
    };
  }

  const totalMinPayment = roundCents(
    activeLoans.reduce((sum, l) => sum + Math.max(0, l.minPayment), 0)
  );
  const effectiveCurrent = roundCents(Math.max(currentMonthlyPayment, totalMinPayment));
  const currentPlan = calculateLoans(
    activeLoans,
    effectiveCurrent,
    paymentType,
    startDate
  );

  const hitsTarget = (plan: CalculationResult) =>
    plan.status === 'ok' &&
    plan.finalPayoffDate !== null &&
    compareYearMonth(plan.finalPayoffDate, targetDate) <= 0;

  if (totalMinPayment > EPSILON) {
    const minPlan = calculateLoans(activeLoans, totalMinPayment, paymentType, startDate);
    if (hitsTarget(minPlan)) {
      const interestDelta =
        currentPlan.status === 'ok'
          ? roundCents(currentPlan.totalInterestPaid - minPlan.totalInterestPaid)
          : null;
      return {
        status: 'already_achievable',
        requiredMonthlyPayment: totalMinPayment,
        deltaVsCurrentPayment: roundCents(totalMinPayment - effectiveCurrent),
        interestDeltaVsCurrent: interestDelta,
        resultingPlan: minPlan,
        message: `Minimum payments (${formatDollars(totalMinPayment)}/mo) already pay off your loans by ${formatYearMonth(minPlan.finalPayoffDate)}.`,
      };
    }
  }

  const oneMonthPayoff = roundCents(
    activeLoans.reduce(
      (sum, l) => sum + l.balance + (l.balance * Math.max(0, l.interest)) / 100 / 12 + 1,
      0
    )
  );

  let low = Math.max(0.01, totalMinPayment);
  let high = Math.max(oneMonthPayoff, low + 1);

  const highPlan = calculateLoans(activeLoans, high, paymentType, startDate);
  if (!hitsTarget(highPlan)) {
    return {
      status: 'unreachable',
      requiredMonthlyPayment: high,
      deltaVsCurrentPayment: roundCents(high - effectiveCurrent),
      interestDeltaVsCurrent: null,
      message: 'Could not solve a payment for that target date.',
    };
  }

  for (let i = 0; i < 42; i++) {
    const mid = (low + high) / 2;
    const plan = calculateLoans(activeLoans, mid, paymentType, startDate);
    if (hitsTarget(plan)) {
      high = mid;
    } else {
      low = mid;
    }
    if (high - low < 0.005) break;
  }

  let required = Math.ceil(high * 100) / 100;
  let solvedPlan = calculateLoans(activeLoans, required, paymentType, startDate);
  while (!hitsTarget(solvedPlan) && required < oneMonthPayoff) {
    required = roundCents(required + 0.01);
    solvedPlan = calculateLoans(activeLoans, required, paymentType, startDate);
  }

  while (required - 0.01 >= totalMinPayment && required - 0.01 > 0) {
    const candidate = roundCents(required - 0.01);
    const candidatePlan = calculateLoans(activeLoans, candidate, paymentType, startDate);
    if (hitsTarget(candidatePlan)) {
      required = candidate;
      solvedPlan = candidatePlan;
    } else {
      break;
    }
  }

  const interestDelta =
    currentPlan.status === 'ok'
      ? roundCents(currentPlan.totalInterestPaid - solvedPlan.totalInterestPaid)
      : null;

  const alreadyBeats = hitsTarget(currentPlan) && effectiveCurrent >= required;

  return {
    status: alreadyBeats ? 'already_achievable' : 'ok',
    requiredMonthlyPayment: required,
    deltaVsCurrentPayment: roundCents(required - effectiveCurrent),
    interestDeltaVsCurrent: interestDelta,
    resultingPlan: solvedPlan,
    message: alreadyBeats
      ? `Your current payment already beats ${formatYearMonth(targetDate)}. You need at least ${formatDollars(required)}/mo for this target.`
      : `Pay ${formatDollars(required)}/mo to be debt free by ${formatYearMonth(solvedPlan.finalPayoffDate)}.`,
  };
}
