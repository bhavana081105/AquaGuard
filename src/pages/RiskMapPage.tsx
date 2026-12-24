import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Search, TrendingUp, X } from 'lucide-react';
import {
  AVAILABLE_OBSERVATION_MONTHS,
  OBSERVATION_MONTH,
  TELANGANA_DISTRICTS,
} from '../data/syntheticData';
import { apiService } from '../services/api';
import type { RiskLevel, VillageRecord } from '../types';
import { formatMonthLabel, RiskIndicator } from '../components/RiskBadge';
import { VillageMap } from '../components/VillageMap';

const RISK_FILTERS: ('All' | RiskLevel)[] = ['All', 'High', 'Medium', 'Low'];

export function RiskMapPage() {
  const [villages, setVillages] = useState<VillageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskLevel>('All');
  const [monthFilter, setMonthFilter] = useState<string>(OBSERVATION_MONTH);
  const [selectedVillage, setSelectedVillage] = useState<VillageRecord | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiService
      .getMapData(monthFilter)
      .then((data) => {
        if (!active) return;
        setVillages(data);
        setSelectedVillage(
          (prev) =>
            (prev && data.find((v) => v.villageId === prev.villageId)) ||
            data.find((v) => v.predictedRisk === 'High') ||
            data[0] ||
            null
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthFilter]);

  const filteredVillages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return villages.filter((v) => {
      if (districtFilter !== 'All' && v.district !== districtFilter) return false;
      if (riskFilter !== 'All' && v.predictedRisk !== riskFilter) return false;
      if (!q) return true;
      return (
        v.villageName.toLowerCase().includes(q) ||
        v.villageId.toLowerCase().includes(q) ||
        v.district.toLowerCase().includes(q)
      );
    });
  }, [villages, search, districtFilter, riskFilter]);

  useEffect(() => {
    if (
      selectedVillage &&
      !filteredVillages.some((v) => v.villageId === selectedVillage.villageId)
    ) {
      setSelectedVillage(filteredVillages[0] ?? null);
    }
  }, [filteredVillages, selectedVillage]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Geospatial Risk Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Interactive Leaflet map displaying fictional Telangana villages from synthetic
            prediction records. Markers are not verified disease outbreaks.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500">
          OpenStreetMap tiles · Synthetic coordinates only
        </span>
      </div>

      {/* Filters toolbar: Search, District, Observation month, Risk */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search fictional village name, ID, or district..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter by observation month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        >
          {AVAILABLE_OBSERVATION_MONTHS.map((m) => (
            <option key={m} value={m}>
              Month: {formatMonthLabel(m)}
            </option>
          ))}
        </select>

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

        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="group" aria-label="Filter by risk level">
          {RISK_FILTERS.map((level) => {
            const active = riskFilter === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() => setRiskFilter(level)}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {level}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main map + inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {loading ? (
            <div className="h-[520px] animate-pulse rounded-lg border border-slate-200 bg-white" />
          ) : (
            <VillageMap
              villages={filteredVillages}
              heightClass="h-[520px]"
              selectedVillageId={selectedVillage?.villageId ?? null}
              onSelectVillage={(v) => setSelectedVillage(v)}
            />
          )}
        </div>

        {/* Selected village inspector */}
        <aside className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-4">
          {selectedVillage ? (
            <div className="flex h-full flex-col p-5">
              <div className="border-b border-slate-100 pb-4">
                <div className="text-xs font-mono text-slate-500">
                  {selectedVillage.villageId} · {formatMonthLabel(selectedVillage.observationMonth)}
                </div>
                <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                  {selectedVillage.villageName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>{selectedVillage.district} district</span>
                  <span aria-hidden="true">·</span>
                  <span>Synthetic / fictional</span>
                </div>
              </div>

              <dl className="mt-4 divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Predicted risk</dt>
                  <dd>
                    <RiskIndicator risk={selectedVillage.predictedRisk} />
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Predicted next-month cases</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {selectedVillage.predictedCasesNextMonth}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Prediction confidence</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {selectedVillage.predictionConfidencePct}%
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Latitude / Longitude</dt>
                  <dd className="font-mono text-xs tabular-nums text-slate-800">
                    {selectedVillage.latitude.toFixed(4)}, {selectedVillage.longitude.toFixed(4)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Current-month cases</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {selectedVillage.reportedCasesCurrentMonth}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Water source</dt>
                  <dd className="text-slate-800">{selectedVillage.waterSourceType}</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Rainfall / Turbidity</dt>
                  <dd className="font-mono text-xs tabular-nums text-slate-800">
                    {selectedVillage.rainfallMm} mm · {selectedVillage.turbidityNtu.toFixed(1)} NTU
                  </dd>
                </div>
              </dl>

              <div className="mt-auto grid grid-cols-2 gap-2.5 pt-5">
                <Link
                  to={`/explainability?village=${encodeURIComponent(selectedVillage.villageId)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                >
                  <Activity className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span>Explainability</span>
                </Link>
                <Link
                  to={`/forecasting?village=${encodeURIComponent(selectedVillage.villageId)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
                >
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Forecast</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No villages match the current filters</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDistrictFilter('All');
                  setRiskFilter('All');
                  setMonthFilter(OBSERVATION_MONTH);
                }}
                className="mt-3 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Reset filters
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Quick selectable village list */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Matching Fictional Villages ({filteredVillages.length}) — {formatMonthLabel(monthFilter)}
          </h2>
          <span className="text-xs text-slate-500">Click a row to center the map</span>
        </div>
        <div className="max-h-64 overflow-y-auto overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Village</th>
                <th className="px-4 py-2.5 font-semibold">District</th>
                <th className="px-4 py-2.5 font-semibold">Synthetic coordinates</th>
                <th className="px-4 py-2.5 font-semibold">Risk</th>
                <th className="px-4 py-2.5 font-semibold text-right">Predicted cases</th>
                <th className="px-4 py-2.5 font-semibold text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVillages.map((v) => {
                const isSelected = selectedVillage?.villageId === v.villageId;
                return (
                  <tr
                    key={v.villageId}
                    onClick={() => setSelectedVillage(v)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900">{v.villageName}</td>
                    <td className="px-4 py-2.5 text-slate-600">{v.district}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                      {v.latitude.toFixed(4)}, {v.longitude.toFixed(4)}
                    </td>
                    <td className="px-4 py-2.5">
                      <RiskIndicator risk={v.predictedRisk} showSuffix={false} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {v.predictedCasesNextMonth}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {v.predictionConfidencePct}%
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
