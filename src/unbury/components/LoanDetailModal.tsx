import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { LoanResult, YearMonth } from '../types';
import { compareYearMonth, formatDollars, formatYearMonth } from '../format';

interface LoanDetailModalProps {
  loanResult: LoanResult | null;
  asOfDate: YearMonth;
  onClose: () => void;
}

export const LoanDetailModal: React.FC<LoanDetailModalProps> = ({
  loanResult,
  asOfDate,
  onClose,
}) => {
  useEffect(() => {
    if (!loanResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loanResult, onClose]);

  if (!loanResult) return null;

  return (
    <div className="unbury-modal-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${loanResult.loan.name} payment schedule`}
        onClick={(e) => e.stopPropagation()}
        className="unbury-modal unbury-modal-wide"
      >
        <div className="unbury-modal-head">
          <div>
            <span className="folio-kicker" style={{ marginBottom: '0.2rem' }}>
              Amortization Schedule
            </span>
            <h3>{loanResult.loan.name}</h3>
            <div className="unbury-modal-subtitle unbury-tabular">
              {formatDollars(loanResult.loan.balance)} at{' '}
              {loanResult.loan.interest.toFixed(2)}% &middot; Min{' '}
              {formatDollars(loanResult.loan.minPayment)}/mo
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close loan schedule"
            className="unbury-icon-btn"
          >
            <X size={16} />
          </button>
        </div>

        <div className="unbury-schedule-summary">
          <div className="unbury-schedule-stat">
            <div className="unbury-schedule-stat-label">Paid Off</div>
            <div className="unbury-schedule-stat-val unbury-tabular">
              {formatYearMonth(loanResult.payoffDate)}
            </div>
          </div>
          <div className="unbury-schedule-stat">
            <div className="unbury-schedule-stat-label">Total Interest</div>
            <div className="unbury-schedule-stat-val unbury-tabular">
              {formatDollars(loanResult.totalInterestPaid)}
            </div>
          </div>
          <div className="unbury-schedule-stat">
            <div className="unbury-schedule-stat-label">Payments</div>
            <div className="unbury-schedule-stat-val unbury-tabular">
              {loanResult.schedule.length} mos
            </div>
          </div>
        </div>

        <div className="unbury-table-scroll">
          <table className="unbury-table unbury-tabular">
            <thead>
              <tr>
                <th>Month</th>
                <th>Payment</th>
                <th>Principal</th>
                <th>Interest</th>
                <th>Remaining</th>
                <th>Total Interest</th>
              </tr>
            </thead>
            <tbody>
              {loanResult.schedule.map((row) => {
                const cmp = compareYearMonth(row.date, asOfDate);
                const status = cmp < 0 ? 'completed' : cmp === 0 ? 'current' : 'future';
                return (
                  <tr key={row.monthIndex} data-status={status}>
                    <td>
                      <span>{formatYearMonth(row.date)}</span>
                      {status === 'current' && (
                        <span className="unbury-asof-badge">As of</span>
                      )}
                    </td>
                    <td>{formatDollars(row.payment)}</td>
                    <td>{formatDollars(row.principalPaid)}</td>
                    <td>{formatDollars(row.interestPaid)}</td>
                    <td>{formatDollars(row.principalRemaining)}</td>
                    <td>{formatDollars(row.totalInterestPaid)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
