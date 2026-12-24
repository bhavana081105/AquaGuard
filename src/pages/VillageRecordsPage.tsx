import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TELANGANA_DISTRICTS } from '../data/syntheticData';
import { apiService } from '../services/api';
import type { PredictionOutput, RiskLevel, VillageRecord } from '../types';
import { ROLE_PERMISSIONS } from '../utils/rbac';
import { formatMonthLabel, RiskIndicator } from '../components/RiskBadge';

type SortKey =
  | 'villageId'
  | 'villageName'
  | 'district'
  | 'reportedCasesCurrentMonth'
  | 'predictedCasesNextMonth'
  | 'predictedRisk';

const RISK_ORDER: Record<RiskLevel, number> = { Low: 1, Medium: 2, High: 3 };
const PAGE_SIZE = 8;

export function VillageRecordsPage() {
  const { user } = useAuth();
  const role = user?.role ?? 'Field Worker';
  const permissions = ROLE_PERMISSIONS[role];
  const isFieldWorker = role === 'Field Worker';

  const [tab, setTab] = useState<'records' | 'history'>(isFieldWorker ? 'history' : 'records');
  const [records, setRecords] = useState<VillageRecord[]>([]);
  const [history, setHistory] = useState<PredictionOutput[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskLevel>('All');
  const [sortKey, setSortKey] = useState<SortKey>('predictedCasesNextMonth');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [activeRecord, setActiveRecord] = useState<VillageRecord | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      isFieldWorker ? Promise.resolve([]) : apiService.getVillageRecords(),
      apiService.getPredictionHistory(isFieldWorker ? user?.email : undefined),
    ])
      .then(([recList, histList]) => {
        if (!active) return;
        setRecords(recList);
        setHistory(histList);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isFieldWorker, user?.email]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (districtFilter !== 'All' && r.district !== districtFilter) return false;
      if (riskFilter !== 'All' && r.predictedRisk !== riskFilter) return false;
      if (!q) return true;
      return (
        r.villageId.toLowerCase().includes(q) ||
        r.villageName.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'predictedRisk') {
        cmp = RISK_ORDER[a.predictedRisk] - RISK_ORDER[b.predictedRisk];
      } else if (
        sortKey === 'reportedCasesCurrentMonth' ||
        sortKey === 'predictedCasesNextMonth'
      ) {
        cmp = a[sortKey] - b[sortKey];
      } else {
        cmp = a[sortKey].localeCompare(b[sortKey]);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [records, search, districtFilter, riskFilter, sortKey, sortAsc]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((h) => {
      if (districtFilter !== 'All' && h.district !== districtFilter) return false;
      if (riskFilter !== 'All' && h.predictedRisk !== riskFilter) return false;
      if (!q) return true;
      return (
        h.villageId.toLowerCase().includes(q) ||
        h.villageName.toLowerCase().includes(q) ||
        h.district.toLowerCase().includes(q)
      );
    });
  }, [history, search, districtFilter, riskFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'villageId' || key === 'villageName' || key === 'district');
    }
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {isFieldWorker ? 'My Submitted Records & Predictions' : 'Village Records & Prediction History'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isFieldWorker
              ? `Showing observations and prediction results submitted by ${user?.email} in this demo session.`
              : 'Searchable synthetic Telangana village records and mock prediction history.'}
          </p>
        </div>

        {!isFieldWorker && (
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'records'}
              onClick={() => setTab('records')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'records'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Village Records ({records.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              onClick={() => setTab('history')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Prediction History ({history.length})
            </button>
          </div>
        )}
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by village ID, name, or district..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter by district"
          value={districtFilter}
          onChange={(e) => {
            setDistrictFilter(e.target.value);
            setPage(1);
          }}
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
          aria-label="Filter by predicted risk"
          value={riskFilter}
          onChange={(e) => {
            setRiskFilter(e.target.value as 'All' | RiskLevel);
            setPage(1);
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        >
          <option value="All">All risk tiers</option>
          <option value="High">High risk</option>
          <option value="Medium">Medium risk</option>
          <option value="Low">Low risk</option>
        </select>
      </div>

      {/* Content */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="h-80 animate-pulse bg-white" />
        ) : tab === 'history' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Prediction ID</th>
                  <th className="px-4 py-3">Village</th>
                  <th className="px-4 py-3">District</th>
                  <th className="px-4 py-3">Obs → Forecast</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Predicted risk</th>
                  <th className="px-4 py-3 text-right">Predicted cases</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                      No prediction history records found.{' '}
                      <Link to="/predict" className="font-semibold text-teal-700 hover:underline">
                        Submit an observation
                      </Link>{' '}
                      to generate a mock result.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.id}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.villageName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{item.villageId}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.district}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.observationMonth} → {item.forecastMonth}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 capitalize">
                        {item.submissionSource ?? 'manual'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {item.predictedRisk ? (
                          <RiskIndicator risk={item.predictedRisk} showSuffix={false} />
                        ) : (
                          <span className="text-amber-800 font-medium">N/A</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {item.predictedCasesNextMonth ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {item.predictionStatus === 'insufficient_history'
                          ? 'Insufficient history'
                          : 'Completed (mock)'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    {(
                      [
                        { key: 'villageId', label: 'Village ID' },
                        { key: 'villageName', label: 'Village name' },
                        { key: 'district', label: 'District' },
                      ] as const
                    ).map((col) => (
                      <th key={col.key} className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                        >
                          <span>{col.label}</span>
                          <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </th>
                    ))}
                    <th className="px-4 py-3 whitespace-nowrap">Observation month</th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('reportedCasesCurrentMonth')}
                        className="inline-flex items-center justify-end gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Reported (current)</span>
                        <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('predictedCasesNextMonth')}
                        className="inline-flex items-center justify-end gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Predicted (next)</span>
                        <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('predictedRisk')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Predicted risk</span>
                        <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                        No records match the current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((record) => (
                      <tr key={record.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {record.villageId}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {record.villageName}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{record.district}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {formatMonthLabel(record.observationMonth)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                          {record.reportedCasesCurrentMonth}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {record.predictedCasesNextMonth}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <RiskIndicator risk={record.predictedRisk} showSuffix={false} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveRecord(record)}
                            className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
              <span>
                Showing{' '}
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {filteredAndSorted.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)}
                </span>{' '}
                of{' '}
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {filteredAndSorted.length}
                </span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="font-mono tabular-nums text-slate-700">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Details Modal */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-modal-title"
          onClick={() => setActiveRecord(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <div className="font-mono text-xs text-slate-500">
                  {activeRecord.villageId} · Synthetic sandbox record
                </div>
                <h2
                  id="record-modal-title"
                  className="mt-1 font-display text-lg font-semibold text-slate-900"
                >
                  {activeRecord.villageName}
                </h2>
                <div className="mt-0.5 text-xs text-slate-600">
                  {activeRecord.district} district · Observation{' '}
                  {formatMonthLabel(activeRecord.observationMonth)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close record details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-slate-500">Predicted risk</div>
                  <div className="mt-1 text-sm">
                    <RiskIndicator risk={activeRecord.predictedRisk} />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Reported / Predicted</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeRecord.reportedCasesCurrentMonth} /{' '}
                    {activeRecord.predictedCasesNextMonth} cases
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Confidence (mock)</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeRecord.predictionConfidencePct}%
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-3">
                {[
                  ['Latitude', activeRecord.latitude.toFixed(4)],
                  ['Longitude', activeRecord.longitude.toFixed(4)],
                  ['Population', activeRecord.population.toLocaleString()],
                  ['Water source', activeRecord.waterSourceType],
                  ['Rainfall', `${activeRecord.rainfallMm} mm`],
                  ['Temperature', `${activeRecord.temperatureC.toFixed(1)} °C`],
                  ['Humidity', `${activeRecord.humidityPct}%`],
                  ['Sanitation coverage', `${activeRecord.sanitationCoveragePct}%`],
                  ['Supply interruption', `${activeRecord.waterSupplyInterruptionHours} hrs/mo`],
                  ['Stagnant water sites', String(activeRecord.stagnantWaterSites)],
                  ['Water pH', activeRecord.waterPh.toFixed(1)],
                  ['Turbidity', `${activeRecord.turbidityNtu.toFixed(1)} NTU`],
                  ['TDS', `${activeRecord.tdsMgL} mg/L`],
                  ['Residual chlorine', `${activeRecord.residualChlorineMgL.toFixed(2)} mg/L`],
                  ['E. coli', `${activeRecord.ecoliMpn} MPN/100mL`],
                ].map(([label, val]) => (
                  <div key={label} className="border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="mt-0.5 font-mono font-medium tabular-nums text-slate-900">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>

              {permissions.canViewExplainability && (
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <Link
                    to={`/explainability?village=${encodeURIComponent(activeRecord.villageId)}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Activity className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    <span>Open Explainable AI</span>
                  </Link>
                  <Link
                    to={`/forecasting?village=${encodeURIComponent(activeRecord.villageId)}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Forecasting</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
