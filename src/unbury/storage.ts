import type { ParsedLoan, SavedAppState, YearMonth } from './types';
import { getCurrentYearMonth } from './format';

const STORAGE_KEY = 'unbury_lawsonlay_state_v3';

function normalizeState(parsed: unknown): SavedAppState | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.loans)) return null;

  const loans: ParsedLoan[] = [];
  for (const raw of obj.loans) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const balance = Number(item.balance);
    const minPayment = Number(item.minPayment);
    const interest = Number(item.interest);
    if (
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      Number.isFinite(balance) &&
      balance > 0 &&
      Number.isFinite(minPayment) &&
      minPayment >= 0 &&
      Number.isFinite(interest) &&
      interest >= 0 &&
      interest < 100
    ) {
      loans.push({
        id: item.id,
        name: item.name,
        balance,
        minPayment,
        interest,
      });
    }
  }

  let startDate: YearMonth = getCurrentYearMonth();
  if (obj.startDate && typeof obj.startDate === 'object') {
    const sd = obj.startDate as Record<string, unknown>;
    if (
      typeof sd.year === 'number' &&
      typeof sd.month === 'number' &&
      sd.month >= 0 &&
      sd.month <= 11
    ) {
      startDate = { year: sd.year, month: sd.month };
    }
  }

  return {
    version: 3,
    paymentType: obj.paymentType === 'snowball' ? 'snowball' : 'avalanche',
    monthlyPayment:
      typeof obj.monthlyPayment === 'number' && Number.isFinite(obj.monthlyPayment)
        ? Math.max(0, obj.monthlyPayment)
        : 0,
    startDate,
    loans,
  };
}

export function loadSavedState(): SavedAppState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function persistState(state: SavedAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode write errors
  }
}

export function exportTextFile(options: {
  defaultName: string;
  contents: string;
  mimeType?: string;
}): boolean {
  const blob = new Blob([options.contents], {
    type: options.mimeType ?? 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = options.defaultName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export function importTextFile(options: {
  extensions: string[];
}): Promise<{ name: string; contents: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = options.extensions.map((e) => `.${e}`).join(',');
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const contents = await file.text();
      resolve({ name: file.name, contents });
    };
    input.click();
  });
}
