import { describe, expect, it } from 'vitest';
import {
  exportBackupJson,
  exportLoansToCsv,
  exportScheduleToCsv,
  importLoansFromCsv,
  parseBackupJson,
} from './backup';
import { calculateLoans } from './calculator';
import type { ParsedLoan, SavedAppState } from './types';

const sampleLoans: ParsedLoan[] = [
  { id: 'l1', name: 'Card, Gold', balance: 4500.5, minPayment: 140, interest: 19.99 },
  { id: 'l2', name: 'Student Loan', balance: 12000, minPayment: 180, interest: 5.25 },
];

describe('JSON backup & CSV export/import', () => {
  it('round-trips complete app state via JSON backup', () => {
    const state: SavedAppState = {
      version: 3,
      paymentType: 'snowball',
      monthlyPayment: 650,
      startDate: { year: 2026, month: 3 },
      loans: sampleLoans,
    };
    const json = exportBackupJson(state);
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.paymentType).toBe('snowball');
      expect(parsed.state.monthlyPayment).toBe(650);
      expect(parsed.state.startDate).toEqual({ year: 2026, month: 3 });
      expect(parsed.state.loans).toHaveLength(2);
      expect(parsed.state.loans[0].balance).toBe(4500.5);
    }
  });

  it('rejects malformed JSON backup cleanly', () => {
    const bad = parseBackupJson('{oops');
    expect(bad.ok).toBe(false);
  });

  it('handles UTF-8 BOM, string-formatted numbers, and ISO startDate in JSON backups', () => {
    const legacy = `\uFEFF${JSON.stringify({
      strategy: 'snowball',
      monthly_payment: '$900.50',
      startDate: '2026-02',
      loans: [
        { name: 'Auto', principal: '$12,500.00', min_payment: '$250', apr: '5.9%' },
      ],
    })}`;
    const parsed = parseBackupJson(legacy);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.paymentType).toBe('snowball');
      expect(parsed.state.monthlyPayment).toBe(900.5);
      expect(parsed.state.startDate).toEqual({ year: 2026, month: 1 });
      expect(parsed.state.loans).toHaveLength(1);
      expect(parsed.state.loans[0].balance).toBe(12500);
      expect(parsed.state.loans[0].minPayment).toBe(250);
      expect(parsed.state.loans[0].interest).toBe(5.9);
    }
  });

  it('round-trips loans through CSV including quoted commas and currency symbols', () => {
    const csv = exportLoansToCsv(sampleLoans);
    const { loans, errors } = importLoansFromCsv(csv);
    expect(errors).toEqual([]);
    expect(loans).toHaveLength(2);
    expect(loans[0].name).toBe('Card, Gold');
    expect(loans[0].balance).toBe(4500.5);
    expect(loans[1].interest).toBe(5.25);

    const messy = `Account,Balance,Minimum Payment,APR
"Visa, Cash","$3,200.25",$95,21.5%`;
    const parsedMessy = importLoansFromCsv(messy);
    expect(parsedMessy.errors).toEqual([]);
    expect(parsedMessy.loans[0].name).toBe('Visa, Cash');
    expect(parsedMessy.loans[0].balance).toBe(3200.25);
  });

  it('exports combined monthly schedule to CSV with exact row count and final $0 balance', () => {
    const plan = calculateLoans(sampleLoans, 700, 'avalanche', { year: 2026, month: 0 });
    const csv = exportScheduleToCsv(plan);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Total Payment,Principal Paid,Interest Paid');
    const maxLen = Math.max(...plan.loanResults.map((r) => r.schedule.length));
    expect(lines).toHaveLength(maxLen + 1);
    expect(lines[lines.length - 1]).toContain(',0.00,');
  });
});
