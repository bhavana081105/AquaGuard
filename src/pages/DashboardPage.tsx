import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileSpreadsheet, Keyboard, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { apiService } from '../services/api';
import type { DashboardStats, PredictionOutput, VillageRecord } from '../types';
import { getRoleSummaryText } from '../utils/rbac';
import { AlertStatusText, formatMonthLabel, RiskIndicator } from '../components/RiskBadge';
import { VillageMap } from '../components/VillageMap';

function FieldWorkerDashboard() {
  const { user } = useAuth();
  const [history, setHistory] = useState<PredictionOutput[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiService
      .getPredictionHistory(user?.email)
      .then((list) => {
        if (active) setHistory(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.email]);

  const completed = history.filter((h) => h.predictionStatus !== 'insufficient_history');
  const insufficient = history.filter((h) => h.predictionStatus === 'insufficient_history');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Field Worker Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {getRoleSummaryText('Field Worker')}
        </p>
      </div>

      {/* Primary submission actions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          to="/predict"
          className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 transition-colors hover:border-teal-700"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Manual Data Entry
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Enter one complete monthly village observation across weather, water quality,
                sanitation, and surveillance cases.
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Keyboard className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 group-hover:underline">
            Start manual submission
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/predict"
          className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 transition-colors hover:border-teal-700"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                CSV Batch Upload
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Upload historical and current monthly CSV observations, validate rows, and submit
                for batch risk prediction.
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 group-hover:underline">
            Open CSV uploader
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>
      </div>

      {/* Personal submission metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Your submitted records</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {history.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Scoped to {user?.email}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Completed mock predictions</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-teal-800">
            {completed.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Synthetic sandbox results</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Need historical data</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-amber-700">
            {insufficient.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Prior months requested</div>
        </div>
      </div>

      {/* Personal recent submissions */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Your Recent Submissions &amp; Prediction Results
            </h2>
            <p className="text-xs text-slate-500">
              Alert administration and user management are restricted to Health Officers and
              Administrators.
            </p>
          </div>
          <Link
            to="/records"
            className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
          >
            View all my records
          </Link>
        </div>

        {loading ? (
          <div className="h-44 animate-pulse bg-white" />
        ) : history.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              You have not submitted any village observations in this session yet.
            </p>
            <Link
              to="/predict"
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Submit your first observation
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Village</th>
                  <th className="px-5 py-3 font-semibold">Month</th>
                  <th className="px-5 py-3 font-semibold">Source</th>
                  <th className="px-5 py-3 font-semibold">Predicted risk</th>
                  <th className="px-5 py-3 font-semibold text-right">Predicted cases</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.slice(0, 6).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{item.villageName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{item.district}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-600">
                      {formatMonthLabel(item.observationMonth)}
                    </td>
                    <td className="px-5 py-3 text-slate-600 capitalize">
                      {item.submissionSource ?? 'manual'}
                    </td>
                    <td className="px-5 py-3">
                      {item.predictedRisk ? (
                        <RiskIndicator risk={item.predictedRisk} showSuffix={false} />
                      ) : (
                        <span className="text-amber-800">Needs history</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-900">
                      {item.predictedCasesNextMonth ?? '—'}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {item.predictionStatus === 'insufficient_history'
                        ? 'Insufficient history'
                        : 'Completed (mock)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role ?? 'Health Officer';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [villages, setVillages] = useState<VillageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role === 'Field Worker') return;
    let active = true;
    setLoading(true);
    Promise.all([apiService.getDashboardStats(), apiService.getMapData()])
      .then(([statsData, mapData]) => {
        if (!active) return;
        setStats(statsData);
        setVillages(mapData);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role]);

  if (role === 'Field Worker') {
    return <FieldWorkerDashboard />;
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
          <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        {error ?? 'Unable to load dashboard statistics.'}
      </div>
    );
  }

  const obsLabel = formatMonthLabel(stats.observationMonth);
  const forecastLabel = formatMonthLabel(stats.forecastMonth);

  const kpis = [
    {
      label: 'Total monitored villages',
      value: stats.totalVillages,
      detail: `Synthetic · ${obsLabel}`,
      valueColor: 'text-slate-900',
    },
    {
      label: 'Low-risk villages',
      value: stats.lowRiskCount,
      detail: `${Math.round((stats.lowRiskCount / (stats.totalVillages || 1)) * 100)}% of sample`,
      valueColor: 'text-emerald-700',
    },
    {
      label: 'Medium-risk villages',
      value: stats.mediumRiskCount,
      detail: `${Math.round((stats.mediumRiskCount / (stats.totalVillages || 1)) * 100)}% of sample`,
      valueColor: 'text-amber-700',
    },
    {
      label: 'High-risk villages',
      value: stats.highRiskCount,
      detail: `${Math.round((stats.highRiskCount / (stats.totalVillages || 1)) * 100)}% of sample`,
      valueColor: 'text-red-700',
    },
    {
      label: 'Predicted cases (next month)',
      value: stats.totalPredictedCasesNextMonth,
      detail: `Mock forecast · ${forecastLabel}`,
      valueColor: 'text-sky-800',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header row with exact project identity */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {role} Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            An ML-Based Geospatial Early Warning System for Water-Borne Disease Risk Assessment in
            Rural Areas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/predict"
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <span>Submit data &amp; predict</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Administrator-only operational overview */}
      {role === 'Administrator' && stats.adminSummary && (
        <section className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Users className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Demo user profiles</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {stats.adminSummary.totalUsers}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({stats.adminSummary.activeUsers} active)
              </span>
            </div>
            <Link to="/users" className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:underline">
              Manage users &amp; roles
            </Link>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Uploaded CSV datasets</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {stats.adminSummary.uploadedFilesCount}
            </div>
            <Link to="/datasets" className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:underline">
              Manage datasets
            </Link>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-600">Prediction history records</div>
            <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {stats.adminSummary.predictionHistoryCount}
            </div>
            <Link to="/records" className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:underline">
              Open prediction history
            </Link>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-600">Role scope</div>
            <div className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Full access to administration, dataset review, records, SHAP explanations, and alerts.
            </div>
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border border-slate-200 bg-white px-5 py-4">
            <div className="text-xs font-medium text-slate-600">{kpi.label}</div>
            <div className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${kpi.valueColor}`}>
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-slate-500">{kpi.detail}</div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Monthly Risk Trends
              </h2>
              <p className="text-xs text-slate-500">
                Number of fictional villages by risk tier (Apr 2025 – Mar 2026)
              </p>
            </div>
            <span className="text-xs text-slate-500">Synthetic history</span>
          </div>

          <div className="mt-4 h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.monthlyTrends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Line type="monotone" dataKey="high" name="High risk" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="medium" name="Medium risk" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="low" name="Low risk" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                District-wise Risk Distribution
              </h2>
              <p className="text-xs text-slate-500">
                Current cycle breakdown across 6 sample districts
              </p>
            </div>
            <span className="text-xs text-slate-500">Mock data</span>
          </div>

          <div className="mt-4 h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.districtDistribution} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="district" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} interval={0} angle={-18} textAnchor="end" height={44} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '4px' }} />
                <Bar dataKey="low" name="Low" stackId="a" fill="#16a34a" />
                <Bar dataKey="medium" name="Medium" stackId="a" fill="#d97706" />
                <Bar dataKey="high" name="High" stackId="a" fill="#dc2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Map Preview & Recent Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Interactive Risk Map Preview
              </h2>
              <p className="text-xs text-slate-500">
                Synthetic village markers in Telangana, India
              </p>
            </div>
            <Link to="/map" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap">
              Open full map
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <VillageMap villages={villages} heightClass="h-[340px]" interactive={false} />
        </section>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Recent Alerts
              </h2>
              <p className="text-xs text-slate-500">
                Derived from mock predictions · Not verified outbreaks
              </p>
            </div>
            <Link to="/alerts" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap">
              Review alerts
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {stats.recentAlerts.map((alert) => (
              <div key={alert.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{alert.villageName}</div>
                    <div className="text-xs text-slate-500">
                      {alert.district} · {alert.alertDate} · Predicted{' '}
                      <span className="font-mono text-slate-700 tabular-nums">
                        {alert.predictedCasesNextMonth}
                      </span>{' '}
                      cases
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <RiskIndicator risk={alert.predictedRisk} showSuffix={false} className="text-xs" />
                    <AlertStatusText status={alert.status} />
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {alert.triggerSummary}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Water Quality Summary */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Water-Quality Summary
            </h2>
            <p className="text-xs text-slate-500">
              Mean parameter readings across {stats.totalVillages} fictional village records
            </p>
          </div>
          <Link to="/records" className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap">
            Inspect records
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Parameter</th>
                <th className="px-5 py-3 text-right">Sample mean</th>
                <th className="px-5 py-3">Reference range</th>
                <th className="px-5 py-3 text-right">Outside reference</th>
                <th className="px-5 py-3">Share outside range</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.waterQualitySummary.map((item) => {
                const pct = Math.round((item.exceedingCount / (item.totalCount || 1)) * 100);
                return (
                  <tr key={item.metric} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{item.metric}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-800">
                      {item.average} <span className="text-xs text-slate-500">{item.unit}</span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      {item.safeReference}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-800">
                      {item.exceedingCount} / {item.totalCount}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full ${
                              pct >= 50
                                ? 'bg-red-600'
                                : pct >= 25
                                  ? 'bg-amber-500'
                                  : 'bg-teal-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
