import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { weeklyDashboardService } from '../services/api';
import type { RiskLevel, WeeklyDashboardStats } from '../types';
import { AlertStatusText, RiskIndicator } from '../components/RiskBadge';
import { WeeklyVillageMap } from '../components/WeeklyVillageMap';

function formatWeek(value: string | null): string {
  if (!value) return 'No completed prediction week yet';
  const date = new Date(`${value}T00:00:00`);
  return `Week of ${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<WeeklyDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    weeklyDashboardService.getDashboard()
      .then((data) => {
        if (active) {
          setStats(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load weekly dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user?.id, user?.role]);

  if (loading) {
    return <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white" />)}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
        <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
      </div>
    </div>;
  }

  if (error || !stats) {
    return <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-900">
      {error ?? 'Unable to load weekly dashboard.'}
    </div>;
  }

  const hasPredictions = Boolean(stats.latest_week);
  const riskCounts = stats.risk_counts;
  const totalPredicted = stats.predicted_villages || 0;
  const cards = [
    { label: 'Model-supported villages', value: stats.total_villages, note: 'Current synthetic model scope', color: 'text-slate-900' },
    { label: 'Villages predicted', value: totalPredicted, note: hasPredictions ? formatWeek(stats.latest_week) : 'No completed weekly batch', color: 'text-sky-800' },
    { label: 'Medium-risk villages', value: riskCounts.medium, note: totalPredicted ? `${Math.round(riskCounts.medium / totalPredicted * 100)}% of predicted villages` : 'Awaiting predictions', color: 'text-amber-700' },
    { label: 'High-risk villages', value: riskCounts.high, note: totalPredicted ? `${Math.round(riskCounts.high / totalPredicted * 100)}% of predicted villages` : 'Awaiting predictions', color: 'text-red-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">{user?.role ?? 'User'} Overview</h1>
          <p className="mt-1 text-sm text-slate-600">An ML-Based Geospatial Early Warning System for Water-Borne Disease Risk Assessment in Rural Areas.</p>
          <p className="mt-1 text-xs text-slate-500">{formatWeek(stats.latest_week)} · Synthetic research data only</p>
        </div>
        <Link to="/predict" className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
          Submit weekly data <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
        <strong>Research prototype:</strong> all currently registered villages and observations are synthetic. Risk classifications are experimental model outputs, not confirmed outbreaks or real-world public-health advice.
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => <div key={card.label} className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">{card.label}</div>
          <div className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${card.color}`}>{card.value}</div>
          <div className="mt-1 text-xs text-slate-500">{card.note}</div>
        </div>)}
      </div>

      {!hasPredictions ? (
        <section className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600"><Info className="h-5 w-5" /></div>
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">No completed weekly predictions yet</h2>
          <p className="mt-1 text-sm text-slate-600">Draft submissions are not included in dashboard statistics. Complete all supported village entries for a week and run the model to populate this dashboard.</p>
          <Link to="/predict" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline">Open weekly data submission <ArrowRight className="h-4 w-4" /></Link>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div><h2 className="font-display text-base font-semibold text-slate-900">Weekly Risk Trends</h2><p className="text-xs text-slate-500">Number of villages in each risk tier by processed week</p></div>
                <span className="text-xs text-slate-500">Synthetic history</span>
              </div>
              <div className="mt-4 h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.weekly_trends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                    <Tooltip /><Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Line type="monotone" dataKey="high" name="High risk" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="medium" name="Medium risk" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="low" name="Low risk" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-slate-900">District-wise Risk Distribution</h2>
              <p className="text-xs text-slate-500">Latest processed week · {stats.district_distribution.length} districts in your access scope</p>
              <div className="mt-4 h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.district_distribution} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="district" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} interval={0} angle={-18} textAnchor="end" height={48} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} />
                    <Tooltip /><Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="low" name="Low" stackId="a" fill="#16a34a" />
                    <Bar dataKey="medium" name="Medium" stackId="a" fill="#d97706" />
                    <Bar dataKey="high" name="High" stackId="a" fill="#dc2626" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div><h2 className="font-display text-base font-semibold text-slate-900">Weekly Geospatial Risk Map</h2><p className="text-xs text-slate-500">Village locations colored by latest model risk class</p></div>
                <Link to="/map" className="text-xs font-semibold text-teal-700 hover:underline">Open full map</Link>
              </div>
              <WeeklyVillageMap villages={stats.villages} />
            </section>
            <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div><h2 className="font-display text-base font-semibold text-slate-900">Recent Weekly Alerts</h2><p className="text-xs text-slate-500">Medium/high model signals · Not verified outbreaks</p></div>
                <Link to="/alerts" className="text-xs font-semibold text-teal-700 hover:underline">Review alerts</Link>
              </div>
              <div className="flex-1 divide-y divide-slate-100">
                {stats.recent_alerts.length === 0 ? <p className="py-6 text-sm text-slate-500">No alerts for the latest available records.</p> : stats.recent_alerts.map((alert) => (
                  <div key={alert.id} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex items-start justify-between gap-2">
                      <div><div className="text-sm font-semibold text-slate-900">{alert.village_name}</div><div className="text-xs text-slate-500">{alert.district} · {alert.week_start}</div></div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0"><RiskIndicator risk={alert.predicted_risk as RiskLevel} showSuffix={false} className="text-xs" /><AlertStatusText status={alert.status} /></div>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{alert.trigger_summary}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
