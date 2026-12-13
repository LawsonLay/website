import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ParsedLoan } from '../types';
import { makeId, parseNumericInput } from '../format';

interface LoanFormModalProps {
  open: boolean;
  editingLoan: ParsedLoan | null;
  defaultIndex: number;
  onClose: () => void;
  onSave: (loan: ParsedLoan) => void;
}

export const LoanFormModal: React.FC<LoanFormModalProps> = ({
  open,
  editingLoan,
  defaultIndex,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [minPayment, setMinPayment] = useState('');
  const [interest, setInterest] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingLoan) {
      setName(editingLoan.name);
      setBalance(String(editingLoan.balance));
      setMinPayment(String(editingLoan.minPayment));
      setInterest(String(editingLoan.interest));
    } else {
      setName(`Loan ${defaultIndex}`);
      setBalance('');
      setMinPayment('');
      setInterest('');
    }
    setError(null);
  }, [open, editingLoan, defaultIndex]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bal = parseNumericInput(balance);
    const min = parseNumericInput(minPayment);
    const intr = parseNumericInput(interest);

    if (bal === null || bal <= 0) {
      setError('Please enter a principal balance greater than 0.');
      return;
    }
    if (min === null || min < 0) {
      setError('Please enter a valid minimum monthly payment.');
      return;
    }
    if (intr === null || intr < 0 || intr >= 100) {
      setError('Please enter an interest rate between 0% and 99.99%.');
      return;
    }

    onSave({
      id: editingLoan?.id ?? makeId('loan'),
      name: name.trim() || `Loan ${defaultIndex}`,
      balance: bal,
      minPayment: min,
      interest: intr,
    });
    onClose();
  };

  return (
    <div className="unbury-modal-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingLoan ? 'Edit Loan' : 'Add Loan'}
        onClick={(e) => e.stopPropagation()}
        className="unbury-modal"
      >
        <div className="unbury-modal-head">
          <div>
            <span className="folio-kicker" style={{ marginBottom: '0.2rem' }}>
              Ledger Entry
            </span>
            <h3>{editingLoan ? 'Edit Loan' : 'Add Loan'}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="unbury-icon-btn"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="unbury-modal-body">
          {error && <div className="unbury-modal-error">{error}</div>}

          <div className="unbury-form-group">
            <label htmlFor="modal-loan-name">Loan Name</label>
            <input
              id="modal-loan-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Private Loan 1"
              className="unbury-input"
            />
          </div>

          <div className="unbury-form-group">
            <label htmlFor="modal-loan-balance">Current Principal ($)</label>
            <input
              id="modal-loan-balance"
              type="number"
              min={0.01}
              step="any"
              required
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="5000.00"
              className="unbury-input unbury-tabular"
            />
          </div>

          <div className="unbury-date-grid">
            <div className="unbury-form-group">
              <label htmlFor="modal-loan-min">Minimum Payment ($)</label>
              <input
                id="modal-loan-min"
                type="number"
                min={0}
                step="any"
                required
                value={minPayment}
                onChange={(e) => setMinPayment(e.target.value)}
                placeholder="150.00"
                className="unbury-input unbury-tabular"
              />
            </div>

            <div className="unbury-form-group">
              <label htmlFor="modal-loan-apr">Interest Rate (%)</label>
              <input
                id="modal-loan-apr"
                type="number"
                min={0}
                max={99.99}
                step="any"
                required
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
                placeholder="6.28"
                className="unbury-input unbury-tabular"
              />
            </div>
          </div>

          <div className="unbury-modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="archive-btn archive-btn-subtle"
            >
              Cancel
            </button>
            <button type="submit" className="archive-btn">
              {editingLoan ? 'Save Changes' : 'Add Loan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
