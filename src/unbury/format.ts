import type { YearMonth } from './types';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Distinct high-contrast color palette for loan series so individual loans are
 * immediately distinguishable across charts, legends, tooltips, and the loan list.
 */
export const CHART_COLORS = [
  '#2563eb', // cobalt blue
  '#16a34a', // emerald green
  '#ea580c', // warm orange
  '#dc2626', // crimson red
  '#9333ea', // royal purple
  '#0d9488', // deep teal
  '#ca8a04', // ochre gold
  '#db2777', // rose magenta
];

export function getCurrentYearMonth(): YearMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export function addMonths(ym: YearMonth, offset: number): YearMonth {
  const total = ym.year * 12 + ym.month + offset;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12,
  };
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
}

export function monthsBetween(start: YearMonth, end: YearMonth): number {
  return (end.year - start.year) * 12 + (end.month - start.month);
}

export function formatYearMonth(ym: YearMonth | null): string {
  if (!ym) return '—';
  return `${MONTHS[ym.month]} ${ym.year}`;
}

export function formatSlashDate(ym: YearMonth): string {
  const mm = String(ym.month + 1).padStart(2, '0');
  return `${mm}/01/${ym.year}`;
}

export function formatDebtFreeIn(totalMonths: number): string {
  if (totalMonths <= 0) return 'Debt free now';
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) {
    return `Debt free in ${months} month${months === 1 ? '' : 's'}`;
  }
  if (months === 0) {
    return `Debt free in ${years} year${years === 1 ? '' : 's'}`;
  }
  return `Debt free in ${years} yr${years === 1 ? '' : 's'} ${months} mo${months === 1 ? '' : 's'}`;
}

export function formatDollars(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseNumericInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const cleaned = trimmed.replace(/[$,%\s]/g, '');
  if (!/^\d*\.?\d+$/.test(cleaned)) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function makeId(prefix = 'loan'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
