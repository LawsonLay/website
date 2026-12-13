import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ParsedLoan, PaymentType, YearMonth } from '../types';
import { solveMonthlyPaymentForTargetDate } from '../calculator';
import {
  addMonths,
  formatDollars,
  formatYearMonth,
  getCurrentYearMonth,
} from '../format';

interface TargetDateModalProps {
  open: boolean;
  loans: ParsedLoan[];
  currentMonthlyPayment: number;
  paymentType: PaymentType;
  startDate: YearMonth;
  onClose: () => void;
  onApplyPayment: (monthlyPayment: number) => void;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const TargetDateModal: React.FC<TargetDateModalProps> = ({
  open,
  loans,
  currentMonthlyPayment,
  paymentType,
  startDate,
  onClose,
  onApplyPayment,
}) => {
  const today = useMemo(() => getCurrentYearMonth(), []);
  const [targetDate, setTargetDate] = useState<YearMonth>(() => addMonths(today, 24));

  useEffect(() => {
    if (!open) return;
    const base =
      startDate.year * 12 + startDate.month > today.year * 12 + today.month
        ? startDate
        : today;
    setTargetDate(addMonths(base, 24));
  }, [open, startDate, today]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const solution = useMemo(
    () =>
      solveMonthlyPaymentForTargetDate(
        loans,
        currentMonthlyPayment,
        paymentType,
        startDate,
        targetDate
      ),
    [loans, currentMonthlyPayment, paymentType, startDate, targetDate]
  );

  const yearOptions = useMemo(() => {
    const minY = Math.min(startDate.year, today.year);
    const maxY = Math.max(today.year + 30, targetDate.year + 2);
    return Array.from({ length: maxY - minY + 1 }, (_, i) => minY + i);
  }, [startDate.year, today.year, targetDate.year]);

  if (!open) return null;

  const canApply =
    solution.status === 'ok' || solution.status === 'already_achievable';

  const quickOffsets = [
    { label: '1 yr', months: 11 },
    { label: '2 yrs', months: 23 },
    { label: '3 yrs', months: 35 },
    { label: '5 yrs', months: 59 },
  ];

  const baseForPresets =
    startDate.year * 12 + startDate.month > today.year * 12 + today.month
      ? startDate
      : today;

  return (
    <div className="unbury-modal-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Target Debt-Free Date"
        onClick={(e) => e.stopPropagation()}
        className="unbury-modal"
      >
        <div className="unbury-modal-head">
          <div>
            <span className="folio-kicker" style={{ marginBottom: '0.2rem' }}>
              Payoff Solver
            </span>
            <h3>Target Debt-Free Date</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close target date solver"
            className="unbury-icon-btn"
          >
            <X size={16} />
          </button>
        </div>

        <div className="unbury-modal-body">
          <p style={{ fontSize: '0.92rem', color: 'var(--ink-muted)', lineHeight: 1.55 }}>
            Select the month you wish to be debt-free to solve the exact monthly payment
            under your{' '}
            <strong style={{ color: 'var(--ink-primary)' }}>
              {paymentType === 'avalanche' ? 'Avalanche' : 'Snowball'}
            </strong>{' '}
            schedule.
          </p>

          <div className="unbury-date-grid">
            <div className="unbury-form-group">
              <label htmlFor="target-date-month">Target Month</label>
              <select
                id="target-date-month"
                aria-label="Target debt-free month"
                value={targetDate.month}
                onChange={(e) =>
                  setTargetDate({ ...targetDate, month: Number(e.target.value) })
                }
                className="unbury-select"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="unbury-form-group">
              <label htmlFor="target-date-year">Target Year</label>
              <select
                id="target-date-year"
                aria-label="Target debt-free year"
                value={targetDate.year}
                onChange={(e) =>
                  setTargetDate({ ...targetDate, year: Number(e.target.value) })
                }
                className="unbury-select"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="unbury-preset-row">
            {quickOffsets.map((preset) => {
              const dt = addMonths(baseForPresets, preset.months);
              const selected =
                dt.year === targetDate.year && dt.month === targetDate.month;
              return (
                <button
                  key={preset.label}
                  type="button"
                  data-active={selected}
                  onClick={() => setTargetDate(dt)}
                  className="unbury-preset-btn"
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="unbury-solver-box">
            {canApply ? (
              <>
                <span className="folio-kicker" style={{ marginBottom: 0 }}>
                  Required Monthly Payment
                </span>
                <div
                  data-testid="target-required-payment"
                  className="unbury-solver-amount unbury-tabular"
                >
                  {formatDollars(solution.requiredMonthlyPayment)} / mo
                </div>
                <div className="unbury-solver-delta unbury-tabular">
                  {solution.deltaVsCurrentPayment > 0
                    ? `+${formatDollars(solution.deltaVsCurrentPayment)}/mo above current`
                    : solution.deltaVsCurrentPayment < 0
                      ? `${formatDollars(Math.abs(solution.deltaVsCurrentPayment))}/mo below current`
                      : 'Matches current monthly payment'}
                  {solution.interestDeltaVsCurrent !== null &&
                    Math.abs(solution.interestDeltaVsCurrent) >= 0.01 && (
                      <span>
                        {' '}
                        &middot;{' '}
                        {solution.interestDeltaVsCurrent > 0 ? (
                          <strong>
                            saves {formatDollars(solution.interestDeltaVsCurrent)}
                          </strong>
                        ) : (
                          <strong>
                            +{formatDollars(Math.abs(solution.interestDeltaVsCurrent))}{' '}
                            interest
                          </strong>
                        )}
                      </span>
                    )}
                </div>
                {solution.resultingPlan?.finalPayoffDate && (
                  <div className="unbury-solver-sub">
                    Debt free by{' '}
                    <strong>
                      {formatYearMonth(solution.resultingPlan.finalPayoffDate)}
                    </strong>
                  </div>
                )}
              </>
            ) : (
              <p style={{ fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
                {solution.message}
              </p>
            )}
          </div>

          <div className="unbury-modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="archive-btn archive-btn-subtle"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={() => {
                if (!canApply) return;
                onApplyPayment(solution.requiredMonthlyPayment);
                onClose();
              }}
              className="archive-btn"
              style={!canApply ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
            >
              {canApply
                ? `Apply ${formatDollars(solution.requiredMonthlyPayment)} / mo`
                : 'Apply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
