import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Check, Eye } from 'lucide-react';
import { TELANGANA_DISTRICTS } from '../data/syntheticData';
import { apiService } from '../services/api';
import type { AlertItem, AlertStatus } from '../types';
import { AlertStatusText, RiskIndicator } from '../components/RiskBadge';

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<'All' | 'High' | 'Medium'>('All');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AlertStatus>('All');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiService
      .getAlerts()
      .then((list) => {
        if (active) setAlerts(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (severityFilter !== 'All' && alert.predictedRisk !== severityFilter) return false;
      if (districtFilter !== 'All' && alert.district !== districtFilter) return false;
      if (statusFilter !== 'All' && alert.status !== statusFilter) return false;
      return true;
    });
  }, [alerts, severityFilter, districtFilter, statusFilter]);

  const counts = useMemo(
    () => ({
      total: alerts.length,
      newCount: alerts.filter((a) => a.status === 'New').length,
      highCount: alerts.filter((a) => a.predictedRisk === 'High').length,
      resolvedCount: alerts.filter((a) => a.status === 'Resolved').length,
    }),
    [alerts]
  );

  const handleStatusChange = async (alertId: string, nextStatus: AlertStatus) => {
    setUpdatingId(alertId);
    try {
      const updated = await apiService.updateAlertStatus(alertId, nextStatus);
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? updated : a)));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Early Warning Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generated from mock prediction results: high-risk records create high-priority alerts
            and medium-risk records create warning alerts. These are not verified disease outbreaks.
          </p>
        </div>
        <span className="text-xs font-medium text-amber-800">
          Mock alerts (in-memory session) — future alerts will persist in Supabase PostgreSQL via
          FastAPI
        </span>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Total mock alerts</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {counts.total}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">New (unreviewed)</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-red-700">
            {counts.newCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">High-risk warnings</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-red-700">
            {counts.highCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Resolved</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {counts.resolvedCount}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="group" aria-label="Filter by severity">
          {(['All', 'High', 'Medium'] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                severityFilter === sev
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sev === 'All' ? 'All severities' : `${sev} risk`}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by district"
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        >
          <option value="All">All districts</option>
          {TELANGANA_DISTRICTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | AlertStatus)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        >
          <option value="All">All statuses</option>
          <option value="New">New</option>
          <option value="Reviewed">Reviewed</option>
          <option value="Resolved">Resolved</option>
        </select>
      </div>

      {/* Alert list */}
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
      ) : filteredAlerts.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">No mock alerts match your filters.</p>
          <button
            type="button"
            onClick={() => {
              setSeverityFilter('All');
              setDistrictFilter('All');
              setStatusFilter('All');
            }}
            className="mt-3 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAlerts.map((alert) => {
            const isUpdating = updatingId === alert.id;
            return (
              <article
                key={alert.id}
                className="rounded-lg border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{alert.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{alert.alertDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{alert.source}</span>
                    </div>
                    <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                      {alert.villageName}
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-600">
                      {alert.district} district · Predicted next-month cases:{' '}
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {alert.predictedCasesNextMonth}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <RiskIndicator risk={alert.predictedRisk} className="text-sm" />
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <span>Status:</span>
                      <AlertStatusText status={alert.status} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-4">
                    <h3 className="text-xs font-semibold text-slate-700">Trigger summary</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {alert.triggerSummary}
                    </p>
                  </div>

                  <div className="lg:col-span-5">
                    <h3 className="text-xs font-semibold text-slate-700">
                      Recommended preventive actions (prototype checklist)
                    </h3>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                      {alert.recommendedActions.map((action, idx) => (
                        <li key={idx}>{action}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-col justify-end gap-2 lg:col-span-3 lg:items-end">
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      {alert.status === 'New' && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleStatusChange(alert.id, 'Reviewed')}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark reviewed</span>
                        </button>
                      )}
                      {alert.status !== 'Resolved' ? (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleStatusChange(alert.id, 'Resolved')}
                          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark resolved</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleStatusChange(alert.id, 'New')}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                        >
                          Reopen alert
                        </button>
                      )}
                    </div>
                    <Link
                      to={`/explainability?village=${encodeURIComponent(alert.villageId)}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
                    >
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Inspect contributing features</span>
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
