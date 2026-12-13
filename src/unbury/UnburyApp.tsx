import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  HelpCircle,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ParsedLoan, PaymentType, YearMonth } from './types';
import { calculateLoans, getPlanProgressAtDate } from './calculator';
import {
  exportBackupJson,
  exportLoansToCsv,
  exportScheduleToCsv,
  importLoansFromCsv,
  parseBackupJson,
} from './backup';
import {
  CHART_COLORS,
  compareYearMonth,
  formatDebtFreeIn,
  formatDollars,
  formatYearMonth,
  getCurrentYearMonth,
  roundCents,
} from './format';
import {
  exportTextFile,
  loadSavedState,
  persistState,
} from './storage';
import { LoanChartCard } from './components/LoanChartCard';
import { LoanFormModal } from './components/LoanFormModal';
import { LoanDetailModal } from './components/LoanDetailModal';
import { TargetDateModal } from './components/TargetDateModal';

const MONTH_OPTIONS = [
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

export function UnburyApp() {
  const today = useMemo(() => getCurrentYearMonth(), []);
  const [loans, setLoans] = useState<ParsedLoan[]>([]);
  const [paymentType, setPaymentType] = useState<PaymentType>('avalanche');
  const [monthlyPayment, setMonthlyPayment] = useState<number>(0);
  const [startDate, setStartDate] = useState<YearMonth>(today);
  const [asOfDate, setAsOfDate] = useState<YearMonth>(today);

  const [editingPayment, setEditingPayment] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState('0.00');
  const [hydrated, setHydrated] = useState(false);

  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<ParsedLoan | null>(null);
  const [viewingLoanId, setViewingLoanId] = useState<string | null>(null);
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const [activeTooltip, setActiveTooltip] = useState<
    'type' | 'payment' | 'start' | 'asOf' | null
  >(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const backupMenuRef = useRef<HTMLDivElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (backupMenuRef.current && !backupMenuRef.current.contains(e.target as Node)) {
        setBackupMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBackupMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const saved = loadSavedState();
    if (saved) {
      setLoans(saved.loans);
      setPaymentType(saved.paymentType);
      setMonthlyPayment(saved.monthlyPayment);
      setPaymentDraft(saved.monthlyPayment.toFixed(2));
      setStartDate(saved.startDate);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      persistState({
        version: 3,
        paymentType,
        monthlyPayment,
        startDate,
        loans,
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [hydrated, paymentType, monthlyPayment, startDate, loans]);

  const totalMinPayment = useMemo(
    () => roundCents(loans.reduce((sum, l) => sum + Math.max(0, l.minPayment), 0)),
    [loans]
  );

  useEffect(() => {
    if (loans.length === 0) {
      if (monthlyPayment !== 0) {
        setMonthlyPayment(0);
        setPaymentDraft('0.00');
      }
      return;
    }
    if (monthlyPayment < totalMinPayment) {
      setMonthlyPayment(totalMinPayment);
      setPaymentDraft(totalMinPayment.toFixed(2));
    }
  }, [loans.length, totalMinPayment, monthlyPayment]);

  const effectivePayment = Math.max(monthlyPayment, totalMinPayment);

  const calculation = useMemo(
    () => calculateLoans(loans, effectivePayment, paymentType, startDate),
    [loans, effectivePayment, paymentType, startDate]
  );

  const progress = useMemo(
    () => getPlanProgressAtDate(calculation, asOfDate),
    [calculation, asOfDate]
  );

  const totalPrincipal = useMemo(
    () => roundCents(loans.reduce((sum, l) => sum + Math.max(0, l.balance), 0)),
    [loans]
  );

  const initialWeightedApr = useMemo(() => {
    if (totalPrincipal <= 0) return 0;
    const weighted = loans.reduce(
      (sum, l) => sum + Math.max(0, l.balance) * Math.max(0, l.interest),
      0
    );
    return weighted / totalPrincipal;
  }, [loans, totalPrincipal]);

  // Slider spans from total minimum payment up to 10x total minimum payment
  const sliderMin = totalMinPayment;
  const sliderMax = useMemo(() => {
    if (loans.length === 0) return 2000;
    if (totalMinPayment <= 0) {
      return Math.max(1000, roundCents(totalPrincipal));
    }
    return roundCents(totalMinPayment * 10);
  }, [loans.length, totalMinPayment, totalPrincipal]);

  const sliderValue = Math.min(sliderMax, Math.max(sliderMin, effectivePayment));
  const sliderPct =
    loans.length === 0
      ? 0
      : sliderMax > sliderMin
        ? Math.min(
            100,
            Math.max(0, ((sliderValue - sliderMin) / (sliderMax - sliderMin)) * 100)
          )
        : 100;

  const viewedLoanResult = useMemo(() => {
    if (!viewingLoanId || calculation.status !== 'ok') return null;
    return calculation.loanResults.find((r) => r.loan.id === viewingLoanId) ?? null;
  }, [viewingLoanId, calculation]);

  const handleSaveLoan = (savedLoan: ParsedLoan) => {
    setLoans((prev) => {
      const exists = prev.some((l) => l.id === savedLoan.id);
      if (exists) {
        return prev.map((l) => (l.id === savedLoan.id ? savedLoan : l));
      }
      return [...prev, savedLoan];
    });
  };

  const handleDeleteLoan = (id: string) => {
    setLoans((prev) => prev.filter((l) => l.id !== id));
    if (viewingLoanId === id) setViewingLoanId(null);
  };

  const commitPaymentDraft = () => {
    const parsed = Number.parseFloat(paymentDraft.replace(/[$,\s]/g, ''));
    if (Number.isFinite(parsed) && parsed >= totalMinPayment) {
      const next = roundCents(parsed);
      setMonthlyPayment(next);
      setPaymentDraft(next.toFixed(2));
    } else {
      setPaymentDraft(effectivePayment.toFixed(2));
    }
    setEditingPayment(false);
  };

  const handleExportJson = () => {
    setBackupMenuOpen(false);
    try {
      const contents = exportBackupJson({
        version: 3,
        paymentType,
        monthlyPayment: effectivePayment,
        startDate,
        loans,
      });
      exportTextFile({
        defaultName: `unbury-backup-${new Date().toISOString().slice(0, 10)}.json`,
        contents,
        mimeType: 'application/json',
      });
      showToast('ok', 'Backup exported to JSON.');
    } catch (err) {
      showToast(
        'err',
        `Backup failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleImportJsonClick = () => {
    setBackupMenuOpen(false);
    const input = jsonFileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const handleJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const contents = await file.text();
      const res = parseBackupJson(contents);
      if (!res.ok) {
        showToast('err', res.error);
        return;
      }
      setLoans(res.state.loans);
      setPaymentType(res.state.paymentType);
      setMonthlyPayment(res.state.monthlyPayment);
      setPaymentDraft(res.state.monthlyPayment.toFixed(2));
      setStartDate(res.state.startDate);
      persistState(res.state);
      showToast('ok', `Restored ${res.state.loans.length} loans from JSON backup.`);
    } catch (err) {
      showToast(
        'err',
        `Restore failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleExportLoansCsv = () => {
    setBackupMenuOpen(false);
    if (loans.length === 0) {
      showToast('err', 'Add at least one loan before exporting CSV.');
      return;
    }
    try {
      exportTextFile({
        defaultName: `unbury-loans-${new Date().toISOString().slice(0, 10)}.csv`,
        contents: exportLoansToCsv(loans),
        mimeType: 'text/csv',
      });
      showToast('ok', 'Loans exported to CSV.');
    } catch (err) {
      showToast(
        'err',
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleImportLoansCsvClick = () => {
    setBackupMenuOpen(false);
    const input = csvFileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const contents = await file.text();
      const { loans: imported, errors } = importLoansFromCsv(contents);
      if (imported.length === 0) {
        showToast('err', errors[0] ?? 'No valid loans found in CSV.');
        return;
      }
      setLoans((prev) => [...prev, ...imported]);
      showToast(
        'ok',
        `Imported ${imported.length} loan${imported.length === 1 ? '' : 's'}${
          errors.length > 0 ? ` (${errors.length} skipped)` : ''
        }.`
      );
    } catch (err) {
      showToast(
        'err',
        `CSV import failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleExportScheduleCsv = () => {
    setBackupMenuOpen(false);
    if (calculation.status !== 'ok') {
      showToast('err', 'Add valid loans before exporting schedule.');
      return;
    }
    try {
      exportTextFile({
        defaultName: `unbury-schedule-${new Date().toISOString().slice(0, 10)}.csv`,
        contents: exportScheduleToCsv(calculation),
        mimeType: 'text/csv',
      });
      showToast('ok', 'Full payoff schedule exported to CSV.');
    } catch (err) {
      showToast(
        'err',
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const startYearOptions = useMemo(() => {
    const base = today.year;
    return Array.from({ length: 21 }, (_, i) => base - 10 + i);
  }, [today.year]);

  const asOfYearOptions = useMemo(() => {
    const minY = Math.min(today.year, startDate.year, asOfDate.year);
    const maxY = Math.max(
      today.year + 15,
      asOfDate.year,
      calculation.finalPayoffDate ? calculation.finalPayoffDate.year + 2 : today.year + 15
    );
    const count = Math.min(60, Math.max(10, maxY - minY + 1));
    return Array.from({ length: count }, (_, i) => minY + i);
  }, [today.year, startDate.year, asOfDate.year, calculation.finalPayoffDate]);

  const isViewingToday = compareYearMonth(asOfDate, today) === 0;
  const isViewingFuture = compareYearMonth(asOfDate, today) > 0;
  const hasProgress = calculation.status === 'ok' && progress.monthsElapsed > 0;

  const displayAvgApr = hasProgress ? progress.remainingWeightedApr : initialWeightedApr;

  const loanColorById = useMemo(() => {
    const map: Record<string, string> = {};
    if (calculation.status === 'ok' && calculation.loanResults.length > 0) {
      calculation.loanResults.forEach((lr, idx) => {
        map[lr.loan.id] = CHART_COLORS[idx % CHART_COLORS.length];
      });
    } else {
      loans.forEach((loan, idx) => {
        map[loan.id] = CHART_COLORS[idx % CHART_COLORS.length];
      });
    }
    return map;
  }, [calculation, loans]);

  return (
    <div className="unbury-root">
      {/* Editorial Folio Header */}
      <header className="folio-sheet unbury-header">
        <div className="unbury-header-copy">
          <div className="unbury-header-kicker-row">
            <a href="/projects" className="unbury-back-link">
              &larr; Projects
            </a>
            <span className="unbury-kicker-sep" aria-hidden="true">
              &middot;
            </span>
            <span className="folio-kicker" style={{ marginBottom: 0 }}>
              Interactive Utility &mdash; Debt Amortization Ledger
            </span>
          </div>
          <h1>Unbury</h1>
          <p className="folio-lead">
            Loan payoff calculator supporting Avalanche and Snowball schedules, target
            debt-free solving, and progress tracking. All data stays locally in your
            browser.
          </p>
        </div>

        <div className="unbury-header-actions">
          <span className="archive-tag">Saved Locally</span>

          <div className="unbury-menu-wrap" ref={backupMenuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={backupMenuOpen}
              onClick={() => setBackupMenuOpen((o) => !o)}
              className="archive-btn"
            >
              <span>Backup / Export</span>
              <ChevronDown size={14} />
            </button>

            {backupMenuOpen && (
              <div
                role="menu"
                aria-label="Backup and export options"
                className="unbury-dropdown"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportJson}
                  className="unbury-dropdown-item"
                >
                  Export Backup (JSON)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleImportJsonClick}
                  className="unbury-dropdown-item"
                >
                  Restore Backup (JSON)
                </button>
                <hr className="unbury-dropdown-sep" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleImportLoansCsvClick}
                  className="unbury-dropdown-item"
                >
                  Import Loans (CSV)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportLoansCsv}
                  className="unbury-dropdown-item"
                >
                  Export Loans (CSV)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportScheduleCsv}
                  className="unbury-dropdown-item"
                >
                  Export Full Schedule (CSV)
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 4-Column Key Figures Ledger Strip */}
      <section className="folio-sheet unbury-kpi-sheet" aria-label="Payoff summary">
        <div className="unbury-kpi-grid">
          <div className="unbury-kpi-cell">
            <span className="unbury-kpi-label">01 &middot; Principal Paid</span>
            <div
              data-testid="kpi-principal-paid"
              className="unbury-kpi-value unbury-tabular"
            >
              {formatDollars(
                calculation.status === 'ok' ? progress.principalPaidToDate : 0
              )}
            </div>
            <div className="unbury-kpi-sub unbury-tabular">
              {loans.length === 0
                ? 'Add a loan to begin'
                : progress.isComplete
                  ? `All ${formatDollars(totalPrincipal)} paid off`
                  : `${formatDollars(progress.principalRemaining)} remaining`}
            </div>
          </div>

          <div className="unbury-kpi-cell">
            <span className="unbury-kpi-label">02 &middot; Paid Off</span>
            <div data-testid="kpi-paid-off" className="unbury-kpi-value unbury-tabular">
              {calculation.status === 'ok'
                ? formatYearMonth(calculation.finalPayoffDate)
                : '—'}
            </div>
            <div className="unbury-kpi-sub">
              {loans.length === 0
                ? 'No active plan'
                : calculation.status !== 'ok'
                  ? 'Increase payment to pay off'
                  : progress.isComplete
                    ? `Debt free as of ${formatYearMonth(asOfDate)}`
                    : progress.isBeforeStart
                      ? `Starts ${formatYearMonth(startDate)} (${formatDebtFreeIn(progress.monthsRemaining).replace(/^Debt free in /, '')} plan)`
                      : formatDebtFreeIn(progress.monthsRemaining)}
            </div>
          </div>

          <div className="unbury-kpi-cell">
            <span className="unbury-kpi-label">03 &middot; Total Interest</span>
            <div
              data-testid="kpi-interest-paid"
              className="unbury-kpi-value unbury-tabular"
            >
              {calculation.status === 'ok'
                ? formatDollars(calculation.totalInterestPaid)
                : '—'}
            </div>
            <div className="unbury-kpi-sub unbury-tabular">
              {loans.length === 0
                ? 'Total plan interest'
                : calculation.status !== 'ok'
                  ? 'Awaiting valid schedule'
                  : hasProgress
                    ? `${formatDollars(progress.interestPaidToDate)} paid by ${formatYearMonth(asOfDate)}`
                    : calculation.totalInterestPaid === 0
                      ? 'Zero interest accrued'
                      : 'Lifetime interest cost'}
            </div>
          </div>

          <div className="unbury-kpi-cell">
            <span className="unbury-kpi-label">04 &middot; Avg. Interest Rate</span>
            <div data-testid="kpi-avg-apr" className="unbury-kpi-value unbury-tabular">
              {displayAvgApr.toFixed(2)}%
            </div>
            <div className="unbury-kpi-sub">
              {hasProgress && !progress.isComplete
                ? `Remaining rate as of ${formatYearMonth(asOfDate)}`
                : progress.isComplete
                  ? 'All balances settled'
                  : 'Weighted across all loans'}
            </div>
          </div>
        </div>
      </section>

      {/* Plan Progress Strip */}
      {calculation.status === 'ok' && (
        <section
          data-testid="plan-progress-card"
          className="folio-sheet unbury-progress-sheet"
          aria-label="Plan progress"
        >
          <div className="unbury-progress-top">
            <div>
              <span className="unbury-progress-title">
                {progress.isBeforeStart
                  ? `Plan starts ${formatYearMonth(startDate)}`
                  : isViewingToday
                    ? `Current Progress (${formatYearMonth(asOfDate)})`
                    : isViewingFuture
                      ? `Projected Progress (${formatYearMonth(asOfDate)})`
                      : `Progress as of ${formatYearMonth(asOfDate)}`}
              </span>
              <span className="unbury-progress-meta">
                {' '}
                &middot; Started {formatYearMonth(startDate)}
              </span>
            </div>

            <div className="unbury-progress-stats unbury-tabular">
              <span>
                <strong>{progress.loansPaidOffCount}</strong> of {progress.totalLoansCount}{' '}
                loans paid off
              </span>
              <strong data-testid="plan-progress-percent">
                {progress.percentComplete.toFixed(1)}% paid
              </strong>
            </div>
          </div>

          <div className="unbury-progress-track">
            <div
              className="unbury-progress-fill"
              style={{ width: `${progress.percentComplete}%` }}
            />
          </div>
        </section>
      )}

      {/* Main Two-Column Workspace */}
      <div className="unbury-workspace">
        {/* Left Sidebar: Payment Plan + My Loans */}
        <div className="unbury-sidebar">
          {/* Payment Plan Panel */}
          <section className="folio-sheet unbury-panel" aria-labelledby="payment-plan-h">
            <div className="unbury-panel-head">
              <div>
                <span className="folio-kicker">01 &middot; Parameters</span>
                <h2 id="payment-plan-h">Payment Plan</h2>
              </div>
            </div>

            <div className="unbury-control-stack">
              {/* Strategy Radio Group */}
              <div className="unbury-field-block">
                <div className="unbury-field-header">
                  <span className="unbury-field-label">
                    <span>Strategy</span>
                    <button
                      type="button"
                      aria-label="Payment plan type info"
                      onClick={() =>
                        setActiveTooltip((t) => (t === 'type' ? null : 'type'))
                      }
                      onMouseEnter={() => setActiveTooltip('type')}
                      onMouseLeave={() => setActiveTooltip(null)}
                      className="unbury-help-btn"
                    >
                      <HelpCircle size={13} />
                    </button>
                  </span>
                </div>

                {activeTooltip === 'type' && (
                  <div className="unbury-tooltip">
                    <strong>Avalanche</strong> pays the highest interest rate first to
                    minimize total interest. <strong>Snowball</strong> pays the smallest
                    balance first for earlier payoffs.
                  </div>
                )}

                <div
                  role="radiogroup"
                  aria-label="Payment Plan Type"
                  className="unbury-radio-group"
                >
                  <label className="unbury-radio-label">
                    <input
                      type="radio"
                      name="paymentPlanType"
                      checked={paymentType === 'avalanche'}
                      onChange={() => setPaymentType('avalanche')}
                      className="sr-only"
                    />
                    <span
                      className="unbury-radio-dot"
                      data-checked={paymentType === 'avalanche'}
                      aria-hidden="true"
                    />
                    <span>Highest Interest Rate (Avalanche)</span>
                  </label>

                  <label className="unbury-radio-label">
                    <input
                      type="radio"
                      name="paymentPlanType"
                      checked={paymentType === 'snowball'}
                      onChange={() => setPaymentType('snowball')}
                      className="sr-only"
                    />
                    <span
                      className="unbury-radio-dot"
                      data-checked={paymentType === 'snowball'}
                      aria-hidden="true"
                    />
                    <span>Lowest Principal (Snowball)</span>
                  </label>
                </div>
              </div>

              {/* Monthly Payment + 10x Slider + Target Date */}
              <div className="unbury-field-block">
                <div className="unbury-field-header">
                  <span className="unbury-field-label">
                    <span>Monthly Payment</span>
                    <button
                      type="button"
                      aria-label="Monthly payment info"
                      onClick={() =>
                        setActiveTooltip((t) => (t === 'payment' ? null : 'payment'))
                      }
                      onMouseEnter={() => setActiveTooltip('payment')}
                      onMouseLeave={() => setActiveTooltip(null)}
                      className="unbury-help-btn"
                    >
                      <HelpCircle size={13} />
                    </button>
                  </span>

                  <button
                    type="button"
                    disabled={loans.length === 0}
                    onClick={() => setTargetModalOpen(true)}
                    className="unbury-inline-link"
                  >
                    Target date
                  </button>
                </div>

                {activeTooltip === 'payment' && (
                  <div className="unbury-tooltip">
                    Total amount put toward all loans each month (minimum required:{' '}
                    {formatDollars(totalMinPayment)}). Click the dollar figure to type an
                    exact amount or drag the slider (up to 10&times; minimums).
                  </div>
                )}

                <div className="unbury-payment-row">
                  {editingPayment ? (
                    <input
                      type="number"
                      aria-label="Monthly Payment"
                      autoFocus
                      min={totalMinPayment}
                      step="any"
                      value={paymentDraft}
                      onChange={(e) => setPaymentDraft(e.target.value)}
                      onBlur={commitPaymentDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitPaymentDraft();
                        if (e.key === 'Escape') {
                          setPaymentDraft(effectivePayment.toFixed(2));
                          setEditingPayment(false);
                        }
                      }}
                      className="unbury-payment-input unbury-tabular"
                    />
                  ) : (
                    <button
                      type="button"
                      data-testid="monthly-payment-value"
                      disabled={loans.length === 0}
                      onClick={() => {
                        setPaymentDraft(effectivePayment.toFixed(2));
                        setEditingPayment(true);
                      }}
                      title="Click to type an exact monthly payment"
                      className="unbury-payment-btn unbury-tabular"
                    >
                      {formatDollars(effectivePayment)}
                    </button>
                  )}

                  <input
                    type="range"
                    aria-label="Monthly Payment slider"
                    disabled={loans.length === 0}
                    min={sliderMin}
                    max={sliderMax}
                    step={0.01}
                    value={sliderValue}
                    onChange={(e) => {
                      const raw = Number.parseFloat(e.target.value);
                      const val = roundCents(
                        Math.min(sliderMax, Math.max(sliderMin, raw))
                      );
                      setMonthlyPayment(val);
                      setPaymentDraft(val.toFixed(2));
                    }}
                    className="unbury-slider"
                    style={{
                      background: `linear-gradient(to right, #090909 0%, #090909 ${sliderPct}%, #dcdcdc ${sliderPct}%, #dcdcdc 100%)`,
                    }}
                  />
                </div>
              </div>

              {/* Plan Start Date & View Progress As Of */}
              <div className="unbury-divider-section">
                <div className="unbury-field-block">
                  <div className="unbury-field-header">
                    <span className="unbury-field-label">
                      <span>Plan Start Date</span>
                      <button
                        type="button"
                        aria-label="Plan start date info"
                        onClick={() =>
                          setActiveTooltip((t) => (t === 'start' ? null : 'start'))
                        }
                        onMouseEnter={() => setActiveTooltip('start')}
                        onMouseLeave={() => setActiveTooltip(null)}
                        className="unbury-help-btn"
                      >
                        <HelpCircle size={13} />
                      </button>
                    </span>
                  </div>

                  {activeTooltip === 'start' && (
                    <div className="unbury-tooltip">
                      Fix the month and year your payoff plan starts. Past start dates
                      automatically calculate progress through today.
                    </div>
                  )}

                  <div className="unbury-date-grid">
                    <select
                      aria-label="Plan start month"
                      value={startDate.month}
                      onChange={(e) =>
                        setStartDate({ ...startDate, month: Number(e.target.value) })
                      }
                      className="unbury-select"
                    >
                      {MONTH_OPTIONS.map((m, idx) => (
                        <option key={m} value={idx}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Plan start year"
                      value={startDate.year}
                      onChange={(e) =>
                        setStartDate({ ...startDate, year: Number(e.target.value) })
                      }
                      className="unbury-select unbury-tabular"
                    >
                      {startYearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="unbury-field-block">
                  <div className="unbury-field-header">
                    <span className="unbury-field-label">
                      <span>View Progress As Of</span>
                      <button
                        type="button"
                        aria-label="View progress date info"
                        onClick={() =>
                          setActiveTooltip((t) => (t === 'asOf' ? null : 'asOf'))
                        }
                        onMouseEnter={() => setActiveTooltip('asOf')}
                        onMouseLeave={() => setActiveTooltip(null)}
                        className="unbury-help-btn"
                      >
                        <HelpCircle size={13} />
                      </button>
                    </span>

                    {!isViewingToday && (
                      <button
                        type="button"
                        onClick={() => setAsOfDate(today)}
                        className="unbury-inline-link"
                      >
                        Today
                      </button>
                    )}
                  </div>

                  {activeTooltip === 'asOf' && (
                    <div className="unbury-tooltip">
                      Defaults to today ({formatYearMonth(today)}). Select any future
                      month to inspect projected balances and cleared loans.
                    </div>
                  )}

                  <div className="unbury-date-grid">
                    <select
                      aria-label="Progress as-of month"
                      value={asOfDate.month}
                      onChange={(e) =>
                        setAsOfDate({ ...asOfDate, month: Number(e.target.value) })
                      }
                      className="unbury-select"
                    >
                      {MONTH_OPTIONS.map((m, idx) => (
                        <option key={m} value={idx}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Progress as-of year"
                      value={asOfDate.year}
                      onChange={(e) =>
                        setAsOfDate({ ...asOfDate, year: Number(e.target.value) })
                      }
                      className="unbury-select unbury-tabular"
                    >
                      {asOfYearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* My Loans Panel */}
          <section className="folio-sheet unbury-panel" aria-labelledby="my-loans-h">
            <div className="unbury-panel-head">
              <div>
                <span className="folio-kicker">02 &middot; Accounts ({loans.length})</span>
                <h2 id="my-loans-h">My Loans</h2>
              </div>
              <button
                type="button"
                aria-label="Add loan"
                onClick={() => {
                  setEditingLoan(null);
                  setLoanModalOpen(true);
                }}
                className="archive-btn unbury-add-btn"
              >
                <Plus size={13} />
                <span>Add</span>
              </button>
            </div>

            {loans.length === 0 ? (
              <div className="unbury-empty-loans">
                No loans entered yet. Select <strong>+ Add</strong> above or restore a
                backup from <strong>Backup / Export</strong>.
              </div>
            ) : (
              <div className="unbury-loan-list">
                {loans.map((loan) => {
                  const loanProg = progress.byLoanId[loan.id];
                  const loanColor = loanColorById[loan.id] ?? '#090909';
                  return (
                    <div key={loan.id} className="unbury-loan-row">
                      <div className="unbury-loan-info">
                        <div className="unbury-loan-title-row">
                          <span
                            className="unbury-loan-swatch"
                            style={{ backgroundColor: loanColor }}
                            aria-hidden="true"
                          />
                          <span className="unbury-loan-name">{loan.name}</span>
                          {hasProgress && loanProg?.isPaidOff && (
                            <span className="archive-tag">Paid Off</span>
                          )}
                        </div>
                        <div className="unbury-loan-meta unbury-tabular">
                          {formatDollars(loan.balance)} at {loan.interest.toFixed(2)}%
                        </div>
                        {hasProgress && loanProg && !loanProg.isPaidOff && (
                          <div className="unbury-loan-progress">
                            <div className="unbury-loan-progress-labels unbury-tabular">
                              <span>{formatDollars(loanProg.remainingBalance)} left</span>
                              <span>{loanProg.percentPaid.toFixed(0)}%</span>
                            </div>
                            <div className="unbury-loan-progress-bar">
                              <div
                                className="unbury-loan-progress-fill"
                                style={{
                                  width: `${loanProg.percentPaid}%`,
                                  backgroundColor: loanColor,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="unbury-loan-actions">
                        <button
                          type="button"
                          disabled={calculation.status !== 'ok'}
                          aria-label={`View ${loan.name} schedule`}
                          title={
                            calculation.status === 'ok'
                              ? 'View monthly schedule'
                              : 'Increase monthly payment to view schedule'
                          }
                          onClick={() => setViewingLoanId(loan.id)}
                          className="unbury-icon-btn"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${loan.name}`}
                          title="Edit loan"
                          onClick={() => {
                            setEditingLoan(loan);
                            setLoanModalOpen(true);
                          }}
                          className="unbury-icon-btn"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${loan.name}`}
                          title="Delete loan"
                          onClick={() => handleDeleteLoan(loan.id)}
                          className="unbury-icon-btn"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Workspace: Main Tabbed Chart */}
        <div className="unbury-main">
          <LoanChartCard
            result={calculation}
            asOfDate={asOfDate}
            onAddLoan={() => {
              setEditingLoan(null);
              setLoanModalOpen(true);
            }}
          />
        </div>
      </div>

      {/* Modals */}
      <LoanFormModal
        open={loanModalOpen}
        editingLoan={editingLoan}
        defaultIndex={loans.length + 1}
        onClose={() => setLoanModalOpen(false)}
        onSave={handleSaveLoan}
      />

      <LoanDetailModal
        loanResult={viewedLoanResult}
        asOfDate={asOfDate}
        onClose={() => setViewingLoanId(null)}
      />

      <TargetDateModal
        open={targetModalOpen}
        loans={loans}
        currentMonthlyPayment={effectivePayment}
        paymentType={paymentType}
        startDate={startDate}
        onClose={() => setTargetModalOpen(false)}
        onApplyPayment={(nextPayment) => {
          setMonthlyPayment(nextPayment);
          setPaymentDraft(nextPayment.toFixed(2));
          showToast('ok', `Monthly payment set to ${formatDollars(nextPayment)}/mo.`);
        }}
      />

      {/* Persistent hidden file inputs (mounted in DOM for Safari/WebKit reliability) */}
      <input
        ref={jsonFileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Restore JSON backup file"
        onChange={handleJsonFileChange}
        className="sr-only"
        tabIndex={-1}
      />
      <input
        ref={csvFileInputRef}
        type="file"
        accept=".csv,.txt,text/csv"
        aria-label="Import loans CSV file"
        onChange={handleCsvFileChange}
        className="sr-only"
        tabIndex={-1}
      />

      {/* Toast Notification */}
      {toast && (
        <div role="status" data-kind={toast.kind} className="unbury-toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default UnburyApp;
