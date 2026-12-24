import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiService } from '../services/api';
import type { ExplainabilityData, VillageRecord } from '../types';
import { formatMonthLabel, RiskIndicator } from '../components/RiskBadge';

export function ExplainableAIPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [villages, setVillages] = useState<VillageRecord[]>([]);
  const [data, setData] = useState<ExplainabilityData | null>(null);
  const [loading, setLoading] = useState(true);

  const selectedVillageId = searchParams.get('village') ?? '';

  useEffect(() => {
    let active = true;
    apiService.getVillageRecords().then((list) => {
      if (!active) return;
      setVillages(list);
      if (!selectedVillageId && list.length > 0) {
        const defaultVillage = list.find((v) => v.predictedRisk === 'High') ?? list[0];
        setSearchParams({ village: defaultVillage.villageId }, { replace: true });
      }
    });
    return () => {
      active = false;
    };
  }, [selectedVillageId, setSearchParams]);

  useEffect(() => {
    let active = true;
    if (!selectedVillageId) return;
    setLoading(true);
    apiService
      .getPredictionExplanation(selectedVillageId)
      .then((explanation) => {
        if (active) setData(explanation);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedVillageId]);

  const handleVillageChange = (villageId: string) => {
    setSearchParams({ village: villageId });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Explainable AI
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            SHAP-style local feature attribution illustrating how monthly environmental and
            water-quality inputs move a prediction relative to the baseline. All values shown are
            mock sample explanations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="xai-village" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Select village:
          </label>
          <select
            id="xai-village"
            value={selectedVillageId}
            onChange={(e) => handleVillageChange(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            {villages.map((v) => (
              <option key={v.villageId} value={v.villageId}>
                {v.villageName} — {v.district} ({v.predictedRisk})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading || !data ? (
        <div className="h-96 animate-pulse rounded-lg border border-slate-200 bg-white" />
      ) : (
        <>
          {/* Summary KPIs & probabilities */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="font-mono text-xs text-slate-500">
                    {data.villageId} · Observation {formatMonthLabel(data.observationMonth)}
                  </div>
                  <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
                    {data.villageName}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {data.district} district · Forecast month: {data.forecastMonth} · Mock data
                  </p>
                </div>
                <div className="text-right">
                  <RiskIndicator risk={data.predictedRisk} className="text-sm" />
                  <div className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                    {data.predictedCasesNextMonth} predicted cases · {data.predictionConfidencePct}%
                    confidence
                  </div>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-slate-700">{data.summary}</p>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Risk Probability Distribution
              </h2>
              <p className="text-xs text-slate-500">Mock class probabilities for {data.forecastMonth}</p>

              <div className="mt-4 space-y-3 text-sm">
                {[
                  { label: 'Low risk', value: data.probabilities.low, bar: 'bg-emerald-600' },
                  { label: 'Medium risk', value: data.probabilities.medium, bar: 'bg-amber-500' },
                  { label: 'High risk', value: data.probabilities.high, bar: 'bg-red-600' },
                ].map((item) => {
                  const pct = Math.round(item.value * 100);
                  return (
                    <div key={item.label}>
                      <div className="mb-1 flex justify-between text-xs font-medium text-slate-700">
                        <span>{item.label}</span>
                        <span className="font-mono tabular-nums">{pct}%</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full ${item.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Sample baseline score: <span className="font-mono">{data.baseRiskScore.toFixed(2)}</span>
              </div>
            </section>
          </div>

          {/* SHAP-style horizontal feature contribution chart */}
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  SHAP-Style Feature Contribution Chart
                </h2>
                <p className="text-xs text-slate-500">
                  Positive values (red) push risk upward; negative values (teal) push risk downward
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-600" aria-hidden="true" />
                  Increases risk
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-teal-700" aria-hidden="true" />
                  Decreases risk
                </span>
              </div>
            </div>

            <div className="mt-4 h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.contributions}
                  layout="vertical"
                  margin={{ top: 8, right: 28, left: 16, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    label={{
                      value: 'Mock contribution weight (relative to synthetic baseline)',
                      position: 'insideBottom',
                      offset: -2,
                      fontSize: 11,
                      fill: '#64748b',
                    }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={175}
                    tick={{ fontSize: 12, fill: '#1e293b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine x={0} stroke="#475569" strokeWidth={1.5} />
                  <Tooltip
                    formatter={(val: unknown) => [
                      `${Number(val) >= 0 ? '+' : ''}${Number(val).toFixed(3)}`,
                      'Contribution (mock)',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="contribution" name="Contribution" radius={[0, 3, 3, 0]}>
                    {data.contributions.map((entry) => (
                      <Cell
                        key={entry.feature}
                        fill={entry.contribution >= 0 ? '#dc2626' : '#0f766e'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Plain-English explanations table */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Feature-by-Feature Interpretation (Mock Data)
              </h2>
              <p className="text-xs text-slate-500">
                Simple explanations designed to help field teams and health officers understand
                predicted drivers once connected to the real SHAP pipeline.
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {data.contributions.map((item) => {
                const isUp = item.contribution >= 0;
                return (
                  <div
                    key={item.feature}
                    className="grid grid-cols-1 gap-3 px-5 py-4 md:grid-cols-12 md:items-center"
                  >
                    <div className="md:col-span-3">
                      <div className="text-sm font-semibold text-slate-900">{item.label}</div>
                      <div className="font-mono text-xs text-slate-500">{item.valueDisplay}</div>
                    </div>

                    <div className="md:col-span-2">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-sm font-semibold tabular-nums ${
                          isUp ? 'text-red-700' : 'text-teal-700'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {isUp ? '+' : ''}
                        {item.contribution.toFixed(3)}
                      </span>
                      <div className="text-[11px] text-slate-500">
                        {isUp ? 'Increases risk' : 'Decreases risk'}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600 md:col-span-7">
                      {item.explanation}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
