import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiService } from '../services/api';
import type { ForecastSeries, RiskLevel } from '../types';
import { RiskIndicator } from '../components/RiskBadge';

type DateRangeOption = 6 | 9 | 12;

export function ForecastingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [villages, setVillages] = useState<
    { villageId: string; villageName: string; district: string; predictedRisk: RiskLevel }[]
  >([]);
  const [series, setSeries] = useState<ForecastSeries | null>(null);
  const [rangeMonths, setRangeMonths] = useState<DateRangeOption>(12);
  const [loading, setLoading] = useState(true);

  const selectedVillageId = searchParams.get('village') ?? '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiService
      .getForecasts(selectedVillageId || undefined)
      .then((res) => {
        if (!active) return;
        setVillages(res.villages);
        setSeries(res.selected);
        if (!selectedVillageId) {
          setSearchParams({ village: res.selected.villageId }, { replace: true });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedVillageId, setSearchParams]);

  const chartData = useMemo(() => {
    if (!series) return [];
    const sliced = series.historical.slice(-rangeMonths);
    const points = sliced.map((p, idx) => ({
      label: p.label,
      reportedCases: p.reportedCases,
      // Connect dashed forecast line smoothly from the final historical point
      nextMonthForecast:
        idx === sliced.length - 1 ? p.reportedCases : (null as number | null),
      rainfallMm: p.rainfallMm,
      turbidityNtu: p.turbidityNtu,
      riskLevel: p.riskLevel,
      isForecast: false,
    }));

    points.push({
      label: `${series.nextMonthForecast.label} (Forecast)`,
      reportedCases: null as unknown as number,
      nextMonthForecast: series.nextMonthForecast.predictedCases,
      rainfallMm: 0,
      turbidityNtu: 0,
      riskLevel: series.nextMonthForecast.predictedRisk,
      isForecast: true,
    });

    return points;
  }, [series, rangeMonths]);

  const summary = useMemo(() => {
    if (!series) return null;
    const sliced = series.historical.slice(-rangeMonths);
    const latest = sliced[sliced.length - 1];
    const avg = sliced.reduce((s, p) => s + p.reportedCases, 0) / (sliced.length || 1);
    const delta = series.nextMonthForecast.predictedCases - latest.reportedCases;
    return {
      latestCases: latest.reportedCases,
      latestLabel: latest.label,
      periodAvg: avg.toFixed(1),
      delta,
      peak: Math.max(...sliced.map((p) => p.reportedCases)),
    };
  }, [series, rangeMonths]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Disease Forecasting
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Historical monthly reported cases alongside the single next-month forecast supported by
            the current prototype. Multi-month long-term projections are intentionally omitted.
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="forecast-village" className="text-xs font-medium text-slate-600">
            Village:
          </label>
          <select
            id="forecast-village"
            value={series?.villageId ?? selectedVillageId}
            onChange={(e) => setSearchParams({ village: e.target.value })}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            {villages.map((v) => (
              <option key={v.villageId} value={v.villageId}>
                {v.villageName} — {v.district} ({v.predictedRisk})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="group" aria-label="Historical date window">
          {([6, 9, 12] as DateRangeOption[]).map((months) => {
            const active = rangeMonths === months;
            return (
              <button
                key={months}
                type="button"
                onClick={() => setRangeMonths(months)}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Last {months} months
              </button>
            );
          })}
        </div>
      </div>

      {loading || !series || !summary ? (
        <div className="h-96 animate-pulse rounded-lg border border-slate-200 bg-white" />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-600">
                Latest observed ({summary.latestLabel})
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {summary.latestCases}
              </div>
              <div className="mt-1 text-xs text-slate-500">Synthetic reported cases</div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-600">
                Next-month forecast ({series.nextMonthForecast.label})
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-sky-800">
                {series.nextMonthForecast.predictedCases}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {summary.delta >= 0 ? '+' : ''}
                {summary.delta} vs latest month (mock)
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-600">Predicted risk tier</div>
              <div className="mt-2.5 text-base">
                <RiskIndicator risk={series.nextMonthForecast.predictedRisk} />
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Confidence: {series.nextMonthForecast.confidencePct}% (mock)
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-600">
                {rangeMonths}-month avg / peak
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {summary.periodAvg}{' '}
                <span className="text-sm font-normal text-slate-500">/ {summary.peak}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">Synthetic historical window</div>
            </div>
          </div>

          {/* Time series chart */}
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {series.villageName} — Monthly Case Trend &amp; Next-Month Forecast
                </h2>
                <p className="text-xs text-slate-500">
                  Solid line shows synthetic historical reported cases; dashed segment projects one
                  month ahead ({series.nextMonthForecast.label}) only.
                </p>
              </div>
              <span className="text-xs text-slate-500">Data scope: Synthetic sandbox</span>
            </div>

            <div className="mt-4 h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 12, right: 24, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Line
                    type="monotone"
                    dataKey="reportedCases"
                    name="Historical reported cases (synthetic)"
                    stroke="#0f766e"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#0f766e' }}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="nextMonthForecast"
                    name="Next-month forecast (mock)"
                    stroke="#0369a1"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={{ r: 5, fill: '#0369a1', stroke: '#ffffff', strokeWidth: 1.5 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Historical table */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Historical Observations &amp; Next-Month Projection
              </h2>
              <p className="text-xs text-slate-500">
                Monthly synthetic records for {series.villageName} ({series.district})
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Month</th>
                    <th className="px-5 py-3">Record type</th>
                    <th className="px-5 py-3 text-right">Cases</th>
                    <th className="px-5 py-3 text-right">Rainfall (mm)</th>
                    <th className="px-5 py-3 text-right">Turbidity (NTU)</th>
                    <th className="px-5 py-3">Risk tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {series.historical.slice(-rangeMonths).map((row) => (
                    <tr key={row.month} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-medium text-slate-900">{row.label}</td>
                      <td className="px-5 py-2.5 text-xs text-slate-600">Synthetic historical</td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {row.reportedCases}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.rainfallMm}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.turbidityNtu.toFixed(1)}
                      </td>
                      <td className="px-5 py-2.5 text-xs">
                        <RiskIndicator risk={row.riskLevel} showSuffix={false} />
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-sky-50/60">
                    <td className="px-5 py-3 font-semibold text-sky-950">
                      {series.nextMonthForecast.label}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-sky-800">
                      Next-month forecast (mock)
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-sky-900">
                      {series.nextMonthForecast.predictedCases}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-400">—</td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-400">—</td>
                    <td className="px-5 py-3 text-xs">
                      <RiskIndicator risk={series.nextMonthForecast.predictedRisk} showSuffix={false} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
