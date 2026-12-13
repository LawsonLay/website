import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CalculationResult, YearMonth } from '../types';
import {
  CHART_COLORS,
  formatDollars,
  formatSlashDate,
  formatYearMonth,
  monthsBetween,
  roundCents,
} from '../format';

export type ChartTab =
  | 'principalRemaining'
  | 'totalInterestPaid'
  | 'monthlyPayments'
  | 'percentTowardsPrincipal';

type StackStyle = 'stacked' | 'stream' | 'expanded';

interface LoanChartCardProps {
  result: CalculationResult;
  asOfDate: YearMonth;
  onAddLoan?: () => void;
}

const TABS: { id: ChartTab; label: string }[] = [
  { id: 'principalRemaining', label: 'Principal Remaining' },
  { id: 'totalInterestPaid', label: 'Total Interest Paid' },
  { id: 'monthlyPayments', label: 'Monthly Payments' },
  { id: 'percentTowardsPrincipal', label: 'Percent Towards Principal' },
];

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadItem[];
  isPercent: boolean;
  isExpanded: boolean;
}

const EditorialTooltip: React.FC<CustomTooltipProps> = ({
  active,
  label,
  payload,
  isPercent,
  isExpanded,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const formatVal = (v: number) => {
    if (isPercent) return `${v.toFixed(1)}%`;
    if (isExpanded) return `${(v * 100).toFixed(1)}%`;
    return formatDollars(v);
  };

  return (
    <div className="unbury-chart-tooltip">
      <div className="unbury-chart-tooltip-date unbury-tabular">{label}</div>
      {payload.map((entry, idx) => (
        <div key={`${entry.name ?? idx}`} className="unbury-chart-tooltip-row">
          <span className="unbury-chart-tooltip-name">
            <span
              className="unbury-legend-swatch"
              style={{
                backgroundColor: entry.color || '#090909',
                borderColor: entry.color || '#090909',
              }}
            />
            <span>{entry.name}</span>
          </span>
          <strong className="unbury-tabular">
            {formatVal(typeof entry.value === 'number' ? entry.value : 0)}
          </strong>
        </div>
      ))}
    </div>
  );
};

export const LoanChartCard: React.FC<LoanChartCardProps> = ({
  result,
  asOfDate,
  onAddLoan,
}) => {
  const [activeTab, setActiveTab] = useState<ChartTab>('principalRemaining');
  const [stackStyle, setStackStyle] = useState<StackStyle>('stacked');
  const [hiddenLoans, setHiddenLoans] = useState<Record<string, boolean>>({});

  const visibleLoanResults = useMemo(
    () => result.loanResults.filter((lr) => !hiddenLoans[lr.loan.id]),
    [result.loanResults, hiddenLoans]
  );

  const { chartData, markerDateLabel } = useMemo(() => {
    if (result.status !== 'ok' || result.loanResults.length === 0) {
      return { chartData: [], markerDateLabel: null as string | null };
    }
    const maxLen = Math.max(...result.loanResults.map((r) => r.schedule.length));
    const step = maxLen > 180 ? Math.ceil(maxLen / 140) : 1;

    const longest = result.loanResults.reduce((a, b) =>
      a.schedule.length >= b.schedule.length ? a : b
    );

    const buildRow = (idx: number) => {
      const row: Record<string, string | number> = {
        dateLabel: formatSlashDate(longest.schedule[idx].date),
      };
      let totalPay = 0;
      let totalPrinc = 0;

      for (const lr of result.loanResults) {
        const entry = lr.schedule[idx];
        if (!entry) {
          if (activeTab === 'totalInterestPaid') {
            row[lr.loan.id] = lr.totalInterestPaid;
          } else {
            row[lr.loan.id] = 0;
          }
          continue;
        }
        totalPay += entry.payment;
        totalPrinc += entry.principalPaid;

        if (activeTab === 'principalRemaining') {
          row[lr.loan.id] = entry.principalRemaining;
        } else if (activeTab === 'totalInterestPaid') {
          row[lr.loan.id] = entry.totalInterestPaid;
        } else if (activeTab === 'monthlyPayments') {
          row[lr.loan.id] = entry.payment;
        }
      }

      const rawPct =
        totalPay > 0 ? roundCents((totalPrinc / totalPay) * 100) : 100;
      const pctPrincipal = Math.min(100, Math.max(0, rawPct));
      row.percentPrincipal = pctPrincipal;
      row.percentInterest = roundCents(Math.max(0, 100 - pctPrincipal));
      return row;
    };

    const includedIndices = new Set<number>();
    for (let i = 0; i < maxLen; i += step) {
      includedIndices.add(i);
    }
    if (maxLen > 0) includedIndices.add(maxLen - 1);

    const elapsed = monthsBetween(result.startDate, asOfDate);
    let markerLabel: string | null = null;
    if (elapsed > 0 && elapsed < maxLen) {
      includedIndices.add(elapsed);
      markerLabel = formatSlashDate(longest.schedule[elapsed].date);
    }

    const sortedIndices = Array.from(includedIndices).sort((a, b) => a - b);
    const points = sortedIndices.map((idx) => buildRow(idx));
    return { chartData: points, markerDateLabel: markerLabel };
  }, [result, activeTab, asOfDate]);

  const yAxisMax = useMemo(() => {
    if (chartData.length === 0) return 0;
    if (activeTab === 'monthlyPayments') {
      let max = 0;
      for (const row of chartData) {
        for (const lr of visibleLoanResults) {
          const val = Number(row[lr.loan.id] ?? 0);
          if (val > max) max = val;
        }
      }
      return roundCents(max);
    }
    if (activeTab === 'principalRemaining' || activeTab === 'totalInterestPaid') {
      let max = 0;
      for (const row of chartData) {
        let sum = 0;
        for (const lr of visibleLoanResults) {
          sum += Number(row[lr.loan.id] ?? 0);
        }
        if (sum > max) max = sum;
      }
      return Math.ceil(max);
    }
    return 100;
  }, [chartData, visibleLoanResults, activeTab]);

  const toggleLoanVisibility = (id: string) => {
    setHiddenLoans((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isStackedAreaTab =
    activeTab === 'principalRemaining' || activeTab === 'totalInterestPaid';

  const stackOffset =
    stackStyle === 'expanded'
      ? 'expand'
      : stackStyle === 'stream'
        ? 'wiggle'
        : 'none';

  const formatAreaYAxis = (value: number) => {
    if (stackStyle === 'expanded') {
      return `${Math.round(value * 100)}%`;
    }
    return `$${Math.round(value).toLocaleString('en-US')}`;
  };

  const markerText = formatYearMonth(asOfDate);
  const axisTickStyle = {
    fontSize: 11,
    fill: '#242424',
    fontFamily: "'Times New Roman', Times, serif",
  };

  return (
    <section className="folio-sheet unbury-chart-sheet" aria-label="Payoff trajectory charts">
      <div role="tablist" aria-label="Chart views" className="unbury-tab-bar">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className="unbury-tab-btn"
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="unbury-chart-body">
        {result.status !== 'ok' || result.loanResults.length === 0 ? (
          <div className="unbury-chart-empty">
            <span className="folio-kicker">
              {result.status === 'impossible' ? 'Schedule Notice' : 'Awaiting Entries'}
            </span>
            <h3>
              {result.status === 'impossible'
                ? 'Monthly payment is below accruing interest.'
                : 'No loans recorded yet.'}
            </h3>
            <p>
              {result.status === 'impossible'
                ? 'Raise your monthly payment in the Payment Plan panel so principal reduces each month.'
                : 'Add your loans in the ledger to plot amortization trajectories, compare Avalanche versus Snowball schedules, and track payoff progress.'}
            </p>
            {result.status !== 'impossible' && onAddLoan && (
              <button
                type="button"
                className="archive-btn"
                onClick={onAddLoan}
                style={{ marginTop: '0.45rem' }}
              >
                + Add First Loan
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="unbury-chart-toolbar">
              {isStackedAreaTab ? (
                <div
                  role="radiogroup"
                  aria-label="Chart stack mode"
                  className="unbury-stack-modes"
                >
                  {(
                    [
                      { id: 'stacked', label: 'Stacked' },
                      { id: 'stream', label: 'Stream' },
                      { id: 'expanded', label: 'Expanded' },
                    ] as const
                  ).map((mode) => {
                    const checked = stackStyle === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => setStackStyle(mode.id)}
                        className="unbury-stack-btn"
                      >
                        <span className="unbury-stack-box" aria-hidden="true" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="folio-kicker" style={{ marginBottom: 0 }}>
                  {activeTab === 'monthlyPayments'
                    ? 'Per-Loan Monthly Allocation & Rollover'
                    : 'Monthly Payment Share'}
                </span>
              )}

              <div className="unbury-legend">
                {activeTab === 'percentTowardsPrincipal' ? (
                  <>
                    <span className="unbury-legend-btn" style={{ cursor: 'default' }}>
                      <span
                        className="unbury-legend-swatch"
                        style={{ backgroundColor: '#16a34a', borderColor: '#16a34a' }}
                      />
                      <span>Principal %</span>
                    </span>
                    <span className="unbury-legend-btn" style={{ cursor: 'default' }}>
                      <span
                        className="unbury-legend-swatch"
                        style={{ backgroundColor: '#ea580c', borderColor: '#ea580c' }}
                      />
                      <span>Interest %</span>
                    </span>
                  </>
                ) : (
                  result.loanResults.map((lr, idx) => {
                    const color = CHART_COLORS[idx % CHART_COLORS.length];
                    const hidden = !!hiddenLoans[lr.loan.id];
                    return (
                      <button
                        key={lr.loan.id}
                        type="button"
                        onClick={() => toggleLoanVisibility(lr.loan.id)}
                        data-hidden={hidden}
                        className="unbury-legend-btn"
                        title="Click to toggle series"
                      >
                        <span
                          className="unbury-legend-swatch"
                          style={{ backgroundColor: color, borderColor: color }}
                        />
                        <span>{lr.loan.name}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="unbury-chart-canvas">
              <ResponsiveContainer width="100%" height="100%">
                {activeTab === 'monthlyPayments' ? (
                  <LineChart
                    data={chartData}
                    margin={{ top: 28, right: 18, left: 10, bottom: 6 }}
                  >
                    <CartesianGrid stroke="#e6e6e6" strokeDasharray="2 2" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={axisTickStyle}
                      minTickGap={38}
                      stroke="#a8a8a8"
                    />
                    <YAxis
                      domain={[0, yAxisMax || 'auto']}
                      tickFormatter={(v: number) => formatDollars(v)}
                      tick={axisTickStyle}
                      stroke="#a8a8a8"
                      width={76}
                    />
                    <Tooltip
                      content={<EditorialTooltip isPercent={false} isExpanded={false} />}
                    />
                    {markerDateLabel && (
                      <ReferenceLine
                        x={markerDateLabel}
                        stroke="#090909"
                        strokeDasharray="4 3"
                        strokeWidth={1.5}
                        label={{
                          value: markerText,
                          position: 'top',
                          offset: 8,
                          fill: '#090909',
                          fontSize: 11,
                          fontFamily: "'Times New Roman', Times, serif",
                        }}
                      />
                    )}
                    {visibleLoanResults.map((lr) => {
                      const origIdx = result.loanResults.findIndex(
                        (r) => r.loan.id === lr.loan.id
                      );
                      const color = CHART_COLORS[origIdx % CHART_COLORS.length];
                      return (
                        <Line
                          key={lr.loan.id}
                          type="linear"
                          dataKey={lr.loan.id}
                          name={lr.loan.name}
                          stroke={color}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4, fill: color, stroke: '#ffffff' }}
                        />
                      );
                    })}
                  </LineChart>
                ) : activeTab === 'percentTowardsPrincipal' ? (
                  <AreaChart
                    data={chartData}
                    margin={{ top: 28, right: 18, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid stroke="#e6e6e6" strokeDasharray="2 2" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={axisTickStyle}
                      minTickGap={38}
                      stroke="#a8a8a8"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v: number) => `${v}%`}
                      tick={axisTickStyle}
                      stroke="#a8a8a8"
                      width={52}
                    />
                    <Tooltip
                      content={<EditorialTooltip isPercent={true} isExpanded={false} />}
                    />
                    {markerDateLabel && (
                      <ReferenceLine
                        x={markerDateLabel}
                        stroke="#090909"
                        strokeDasharray="4 3"
                        strokeWidth={1.5}
                        label={{
                          value: markerText,
                          position: 'top',
                          offset: 8,
                          fill: '#090909',
                          fontSize: 11,
                          fontFamily: "'Times New Roman', Times, serif",
                        }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="percentPrincipal"
                      name="Principal %"
                      stackId="pct"
                      stroke="#16a34a"
                      fill="#16a34a"
                      fillOpacity={0.78}
                    />
                    <Area
                      type="monotone"
                      dataKey="percentInterest"
                      name="Interest %"
                      stackId="pct"
                      stroke="#ea580c"
                      fill="#ea580c"
                      fillOpacity={0.75}
                    />
                  </AreaChart>
                ) : (
                  <AreaChart
                    data={chartData}
                    stackOffset={stackOffset}
                    margin={{ top: 28, right: 18, left: 10, bottom: 6 }}
                  >
                    <CartesianGrid stroke="#e6e6e6" strokeDasharray="2 2" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={axisTickStyle}
                      minTickGap={38}
                      stroke="#a8a8a8"
                    />
                    <YAxis
                      domain={
                        stackStyle === 'expanded'
                          ? [0, 1]
                          : stackStyle === 'stream'
                            ? ['auto', 'auto']
                            : [0, yAxisMax || 'auto']
                      }
                      tickFormatter={formatAreaYAxis}
                      tick={axisTickStyle}
                      stroke="#a8a8a8"
                      width={68}
                    />
                    <Tooltip
                      content={
                        <EditorialTooltip
                          isPercent={false}
                          isExpanded={stackStyle === 'expanded'}
                        />
                      }
                    />
                    {markerDateLabel && (
                      <ReferenceLine
                        x={markerDateLabel}
                        stroke="#090909"
                        strokeDasharray="4 3"
                        strokeWidth={1.5}
                        label={{
                          value: markerText,
                          position: 'top',
                          offset: 8,
                          fill: '#090909',
                          fontSize: 11,
                          fontFamily: "'Times New Roman', Times, serif",
                        }}
                      />
                    )}
                    {visibleLoanResults.map((lr) => {
                      const origIdx = result.loanResults.findIndex(
                        (r) => r.loan.id === lr.loan.id
                      );
                      const color = CHART_COLORS[origIdx % CHART_COLORS.length];
                      return (
                        <Area
                          key={lr.loan.id}
                          type="monotone"
                          stackId="1"
                          dataKey={lr.loan.id}
                          name={lr.loan.name}
                          stroke={color}
                          fill={color}
                          fillOpacity={0.8}
                          strokeWidth={1.25}
                        />
                      );
                    })}
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
