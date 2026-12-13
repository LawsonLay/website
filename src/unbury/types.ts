export type PaymentType = 'avalanche' | 'snowball';

export interface YearMonth {
  year: number;
  /** 0-indexed month (0 = Jan, 11 = Dec) */
  month: number;
}

export interface ParsedLoan {
  id: string;
  name: string;
  balance: number;
  minPayment: number;
  interest: number;
}

export interface SavedAppState {
  version: 3;
  paymentType: PaymentType;
  monthlyPayment: number;
  startDate: YearMonth;
  loans: ParsedLoan[];
}

export interface MonthlyRow {
  monthIndex: number;
  date: YearMonth;
  payment: number;
  principalPaid: number;
  interestPaid: number;
  principalRemaining: number;
  totalInterestPaid: number;
}

export interface LoanResult {
  loan: ParsedLoan;
  payoffDate: YearMonth;
  totalInterestPaid: number;
  schedule: MonthlyRow[];
}

export interface CalculationResult {
  status: 'ok' | 'empty' | 'impossible';
  errorMessage?: string;
  startDate: YearMonth;
  totalMinPayment: number;
  effectiveMonthlyPayment: number;
  finalPayoffDate: YearMonth | null;
  totalInterestPaid: number;
  loanResults: LoanResult[];
}

export interface LoanProgressSnapshot {
  loanId: string;
  originalBalance: number;
  remainingBalance: number;
  principalPaid: number;
  interestPaidToDate: number;
  percentPaid: number;
  isPaidOff: boolean;
}

export interface PlanProgressSnapshot {
  asOfDate: YearMonth;
  monthsElapsed: number;
  monthsRemaining: number;
  totalInitialPrincipal: number;
  principalPaidToDate: number;
  principalRemaining: number;
  interestPaidToDate: number;
  percentComplete: number;
  loansPaidOffCount: number;
  totalLoansCount: number;
  remainingWeightedApr: number;
  isComplete: boolean;
  isBeforeStart: boolean;
  byLoanId: Record<string, LoanProgressSnapshot>;
}

export interface TargetDateSolution {
  status: 'ok' | 'already_achievable' | 'invalid_date' | 'empty' | 'unreachable';
  requiredMonthlyPayment: number;
  deltaVsCurrentPayment: number;
  interestDeltaVsCurrent: number | null;
  resultingPlan?: CalculationResult;
  message: string;
}
