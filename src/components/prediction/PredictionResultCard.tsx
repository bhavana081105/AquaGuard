import { AlertTriangle, Info } from 'lucide-react';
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
import type { PredictionOutput } from '../../types';
import { formatMonthLabel, RiskIndicator } from '../RiskBadge';

export function PredictionResultCard({ result }: { result: PredictionOutput | null }) {
  if (!result) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="max-w-xs text-sm text-slate-600">
          Complete the monthly observation and click{' '}
          <span className="font-semibold text-slate-900">Submit Observation &amp; Predict</span>{' '}
          to view the result here.
        </p>
        <p className="mt-3 max-w-xs text-xs text-slate-500">
          This frontend does not run a machine learning model. Predictions in demo mode are
          illustrative mock outputs only.
        </p>
      </div>
    );
  }

  const isInsufficient = result.predictionStatus === 'insufficient_history';

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Prediction Result
          </h2>
          <p className="text-xs text-slate-500">
            {result.villageName} · <span className="font-mono">{result.villageId}</span> ·{' '}
            {result.district} district
          </p>
        </div>
        <span
          className={`text-xs font-semibold ${
            isInsufficient
              ? 'text-amber-800'
              : result.isMockResult
                ? 'text-amber-800'
                : 'text-teal-800'
          }`}
        >
          {isInsufficient
            ? 'Status: Insufficient historical data'
            : result.isMockResult
              ? 'Status: Completed (mock result)'
              : 'Status: Completed'}
        </span>
      </div>

      {/* Month metadata */}
      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-slate-500">Observation month</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-900">
            {formatMonthLabel(result.observationMonth)}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-slate-500">Predicted next month</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-900">
            {formatMonthLabel(result.forecastMonth)}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 col-span-2 sm:col-span-1">
          <div className="text-slate-500">Data scope</div>
          <div className="mt-0.5 font-semibold text-slate-900">{result.dataScope}</div>
        </div>
      </div>

      {isInsufficient ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <div className="font-semibold">Additional historical observations required</div>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">
              {result.statusMessage}
            </p>
            <p className="mt-2 text-xs text-amber-800">
              Upload prior monthly CSV records for <span className="font-mono">{result.villageId}</span>{' '}
              in the CSV File Upload tab so the backend can compute lag and rolling-window ML
              features instead of issuing an arbitrary prediction.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Demo mode output generated from mock rules for UI preview. Not an actual ML model
              prediction or verified disease outbreak.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs text-slate-600">Predicted risk tier</div>
              <div className="mt-1.5 text-lg font-semibold">
                {result.predictedRisk && <RiskIndicator risk={result.predictedRisk} />}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Confidence: {result.predictionConfidencePct}% (mock)
              </div>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs text-slate-600">Predicted disease case count</div>
              <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {result.predictedCasesNextMonth}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                For {formatMonthLabel(result.forecastMonth)}
              </div>
            </div>
          </div>

          {result.probabilities && (
            <div>
              <h3 className="text-xs font-semibold text-slate-700">
                Risk Probability Distribution (Mock)
              </h3>
              <div className="mt-3 space-y-2.5 text-xs">
                {[
                  { label: 'Low risk', value: result.probabilities.low, color: 'bg-emerald-600' },
                  {
                    label: 'Medium risk',
                    value: result.probabilities.medium,
                    color: 'bg-amber-500',
                  },
                  { label: 'High risk', value: result.probabilities.high, color: 'bg-red-600' },
                ].map((item) => {
                  const pct = Math.round(item.value * 100);
                  return (
                    <div key={item.label}>
                      <div className="mb-1 flex justify-between text-slate-700">
                        <span>{item.label}</span>
                        <span className="font-mono font-medium tabular-nums">{pct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {result.topFeatures.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-slate-700">
                Top 5 Contributing Features &amp; SHAP Contribution Chart (Mock)
              </h3>
              <div className="mt-2 h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.topFeatures}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={136}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine x={0} stroke="#64748b" />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="contribution" name="Mock SHAP weight" radius={[0, 3, 3, 0]}>
                      {result.topFeatures.map((entry) => (
                        <Cell
                          key={entry.feature}
                          fill={entry.contribution >= 0 ? '#dc2626' : '#0f766e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-xs">
                {result.topFeatures.map((f) => (
                  <li key={f.feature} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <div className="font-medium text-slate-900">{f.label}</div>
                      <div className="text-slate-500">{f.valueDisplay}</div>
                    </div>
                    <span
                      className={`font-mono font-medium tabular-nums ${
                        f.contribution >= 0 ? 'text-red-700' : 'text-teal-700'
                      }`}
                    >
                      {f.contribution >= 0 ? '+' : ''}
                      {f.contribution.toFixed(3)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
