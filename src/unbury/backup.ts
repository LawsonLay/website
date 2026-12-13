import type { CalculationResult, ParsedLoan, SavedAppState } from './types';
import { formatYearMonth, getCurrentYearMonth, makeId, parseNumericInput } from './format';

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportLoansToCsv(loans: ParsedLoan[]): string {
  const headers = ['Loan Name', 'Principal', 'Min Payment', 'Interest Rate'];
  const rows = loans.map((l) =>
    [l.name, l.balance.toFixed(2), l.minPayment.toFixed(2), l.interest.toFixed(2)]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function exportScheduleToCsv(result: CalculationResult): string {
  if (result.status !== 'ok' || result.loanResults.length === 0) return '';

  const maxLen = Math.max(...result.loanResults.map((r) => r.schedule.length));
  const longest = result.loanResults.reduce((a, b) =>
    a.schedule.length >= b.schedule.length ? a : b
  );

  const headers = [
    'Month',
    'Total Payment',
    'Principal Paid',
    'Interest Paid',
    'Principal Remaining',
    'Cumulative Interest',
  ];

  const rows: string[] = [];
  for (let i = 0; i < maxLen; i++) {
    const dateLabel = formatYearMonth(longest.schedule[i].date);
    let payment = 0;
    let principalPaid = 0;
    let interestPaid = 0;
    let remaining = 0;
    let cumInterest = 0;

    for (const lr of result.loanResults) {
      const row = lr.schedule[i];
      if (!row) {
        cumInterest += lr.totalInterestPaid;
        continue;
      }
      payment += row.payment;
      principalPaid += row.principalPaid;
      interestPaid += row.interestPaid;
      remaining += row.principalRemaining;
      cumInterest += row.totalInterestPaid;
    }

    rows.push(
      [
        dateLabel,
        payment.toFixed(2),
        principalPaid.toFixed(2),
        interestPaid.toFixed(2),
        remaining.toFixed(2),
        cumInterest.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return [headers.join(','), ...rows].join('\n');
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function importLoansFromCsv(csvText: string): {
  loans: ParsedLoan[];
  errors: string[];
} {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      loans: [],
      errors: ['CSV file must contain a header row and at least one loan row.'],
    };
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findCol = (keys: string[]) =>
    headers.findIndex((h) => keys.some((k) => h.includes(k)));

  const nameIdx = findCol(['name', 'loan', 'account', 'debt', 'title']);
  const balIdx = findCol(['principal', 'balance', 'principle', 'amount']);
  const minIdx = findCol(['minpayment', 'minimum', 'minpay', 'payment']);
  const aprIdx = findCol(['interest', 'apr', 'rate']);

  if (balIdx === -1 || minIdx === -1 || aprIdx === -1) {
    return {
      loans: [],
      errors: ['CSV must include Principal/Balance, Min Payment, and Interest/APR columns.'],
    };
  }

  const loans: ParsedLoan[] = [];
  const errors: string[] = [];

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const name =
      (nameIdx >= 0 ? cols[nameIdx] : '') || `Imported Loan ${loans.length + 1}`;
    const bal = parseNumericInput(cols[balIdx] ?? '');
    const min = parseNumericInput(cols[minIdx] ?? '');
    const intr = parseNumericInput(cols[aprIdx] ?? '');

    if (bal === null || bal <= 0) {
      errors.push(`Row ${r + 1} (${name}): invalid principal.`);
      continue;
    }
    if (min === null || min < 0) {
      errors.push(`Row ${r + 1} (${name}): invalid minimum payment.`);
      continue;
    }
    if (intr === null || intr < 0 || intr >= 100) {
      errors.push(`Row ${r + 1} (${name}): invalid interest rate.`);
      continue;
    }

    loans.push({
      id: makeId('loan'),
      name,
      balance: bal,
      minPayment: min,
      interest: intr,
    });
  }

  return { loans, errors };
}

export function exportBackupJson(state: SavedAppState): string {
  return JSON.stringify(state, null, 2);
}

function coerceNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    return parseNumericInput(value);
  }
  return null;
}

export function parseBackupJson(
  jsonText: string
): { ok: true; state: SavedAppState } | { ok: false; error: string } {
  try {
    const cleaned = jsonText.replace(/^\uFEFF/, '').trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.loans)) {
      return { ok: false, error: 'File is not a valid Unbury JSON backup.' };
    }

    const loans: ParsedLoan[] = [];
    for (let i = 0; i < parsed.loans.length; i++) {
      const raw = parsed.loans[i];
      if (!raw || typeof raw !== 'object') continue;
      const balance = coerceNumber(raw.balance ?? raw.principal ?? raw.principle);
      const minPayment = coerceNumber(
        raw.minPayment ?? raw.min_payment ?? raw.minimumPayment
      );
      const interest = coerceNumber(raw.interest ?? raw.apr ?? raw.interestRate);
      if (
        balance === null ||
        balance <= 0 ||
        minPayment === null ||
        minPayment < 0 ||
        interest === null ||
        interest < 0 ||
        interest >= 100
      ) {
        continue;
      }
      loans.push({
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('loan'),
        name:
          typeof raw.name === 'string' && raw.name.trim()
            ? raw.name.trim()
            : `Loan ${loans.length + 1}`,
        balance,
        minPayment,
        interest,
      });
    }

    if (parsed.loans.length > 0 && loans.length === 0) {
      return {
        ok: false,
        error: 'Backup file contained no valid loan entries.',
      };
    }

    let startDate = getCurrentYearMonth();
    if (
      parsed.startDate &&
      typeof parsed.startDate === 'object' &&
      typeof parsed.startDate.year === 'number' &&
      typeof parsed.startDate.month === 'number' &&
      parsed.startDate.month >= 0 &&
      parsed.startDate.month <= 11
    ) {
      startDate = { year: parsed.startDate.year, month: parsed.startDate.month };
    } else if (typeof parsed.startDate === 'string') {
      const match = /^(\d{4})-(\d{1,2})/.exec(parsed.startDate.trim());
      if (match) {
        const y = Number(match[1]);
        const m = Number(match[2]) - 1;
        if (Number.isFinite(y) && m >= 0 && m <= 11) {
          startDate = { year: y, month: m };
        }
      }
    }

    const rawPayment = coerceNumber(parsed.monthlyPayment ?? parsed.monthly_payment);
    const monthlyPayment = rawPayment !== null ? Math.max(0, rawPayment) : 0;

    const rawType = parsed.paymentType ?? parsed.strategy;

    return {
      ok: true,
      state: {
        version: 3,
        paymentType: rawType === 'snowball' ? 'snowball' : 'avalanche',
        monthlyPayment,
        startDate,
        loans,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON file: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
