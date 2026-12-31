import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Save } from 'lucide-react';
import {
  weeklyManualService,
  type WeeklyBatchProgress,
  type WeeklyManualEntryPayload,
  type WeeklyVillage,
  type WeeklyPredictionResponse,
} from '../../services/api';

const MEASUREMENTS = [
  { key: 'rainfall_mm', label: 'Rainfall (mm/week)', step: '0.1' },
  { key: 'temperature_c', label: 'Temperature (°C)', step: '0.1' },
  { key: 'humidity_percent', label: 'Humidity (%)', step: '0.1' },
  { key: 'sanitation_coverage_percent', label: 'Sanitation coverage (%)', step: '0.1' },
  { key: 'water_supply_interruption_days', label: 'Water interruption (days/week)', step: '0.1' },
  { key: 'stagnant_water_sites', label: 'Stagnant water sites (count)', step: '1' },
  { key: 'turbidity_ntu', label: 'Turbidity (NTU)', step: '0.1' },
  { key: 'e_coli_cfu_100ml', label: 'E. coli (CFU/100 mL)', step: '1' },
  { key: 'residual_chlorine_mg_l', label: 'Residual chlorine (mg/L)', step: '0.001' },
  { key: 'ph', label: 'pH', step: '0.01' },
  { key: 'tds_mg_l', label: 'TDS (mg/L)', step: '0.1' },
  { key: 'diarrhoea_cases_reported', label: 'Diarrhoea cases reported', step: '1' },
  { key: 'fever_cases_reported', label: 'Fever cases reported', step: '1' },
] as const;

type MeasurementKey = (typeof MEASUREMENTS)[number]['key'];
type MeasurementValues = Record<MeasurementKey, string>;

const EMPTY_VALUES: MeasurementValues = {
  rainfall_mm: '', temperature_c: '', humidity_percent: '',
  sanitation_coverage_percent: '', water_supply_interruption_days: '',
  stagnant_water_sites: '', turbidity_ntu: '', e_coli_cfu_100ml: '',
  residual_chlorine_mg_l: '', ph: '', tds_mg_l: '',
  diarrhoea_cases_reported: '', fever_cases_reported: '',
};

function currentMonday(): string {
  const now = new Date();
  const day = now.getDay();
  now.setDate(now.getDate() - ((day + 6) % 7));
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isMonday(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).getDay() === 1;
}

export function ManualEntryForm() {
  const [weekStart, setWeekStart] = useState(currentMonday);
  const [villages, setVillages] = useState<WeeklyVillage[]>([]);
  const [selectedVillageId, setSelectedVillageId] = useState('');
  const [values, setValues] = useState<MeasurementValues>(EMPTY_VALUES);
  const [floodFlag, setFloodFlag] = useState('0');
  const [progress, setProgress] = useState<WeeklyBatchProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [predictionResult, setPredictionResult] = useState<WeeklyPredictionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedVillage = useMemo(
    () => villages.find((village) => village.village_id === selectedVillageId) ?? null,
    [villages, selectedVillageId]
  );
  const missingIds = useMemo(
    () => new Set(progress?.missing_village_ids ?? villages.map((village) => village.village_id)),
    [progress, villages]
  );
  const alreadySaved = Boolean(selectedVillageId && !missingIds.has(selectedVillageId));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([weeklyManualService.getVillages(), weeklyManualService.getProgress(weekStart)])
      .then(([villageResult, batchProgress]) => {
        if (!active) return;
        setVillages(villageResult.villages);
        setProgress(batchProgress);
        setSelectedVillageId((current) => {
          if (current && villageResult.villages.some((v) => v.village_id === current) &&
              batchProgress.missing_village_ids.includes(current)) return current;
          return batchProgress.missing_village_ids[0] ?? villageResult.villages[0]?.village_id ?? '';
        });
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load weekly villages.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [weekStart]);

  const refreshProgress = async () => {
    const latest = await weeklyManualService.getProgress(weekStart);
    setProgress(latest);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPredictionResult(null);
    if (!isMonday(weekStart)) {
      setError('Choose a Monday as the week start date.');
      return;
    }
    if (!selectedVillage) {
      setError('Select a registered village.');
      return;
    }
    if (alreadySaved) {
      setError('This village already has an entry for the selected week.');
      return;
    }

    const payload = Object.fromEntries(
      MEASUREMENTS.map(({ key }) => [key, values[key].trim() === '' ? null : Number(values[key])])
    ) as Pick<WeeklyManualEntryPayload, MeasurementKey>;
    const invalidField = MEASUREMENTS.find(({ key }) =>
      values[key].trim() !== '' && !Number.isFinite(Number(values[key]))
    );
    if (invalidField) {
      setError(`Enter a valid number for ${invalidField.label.toLowerCase()}.`);
      return;
    }

    setSaving(true);
    try {
      const result = await weeklyManualService.saveEntry({
        week_start: weekStart,
        village_id: selectedVillage.village_id,
        flood_flag: Number(floodFlag),
        ...payload,
      });
      setProgress({
        ...result,
        batch: { id: result.batch_id, week_start: result.week_start, status: 'draft' },
      });
      setNotice(`Saved ${selectedVillage.village_id}. ${result.completed_villages} of 60 villages are complete. No prediction has been run.`);
      setValues(EMPTY_VALUES);
      setFloodFlag('0');
      setSelectedVillageId(result.missing_village_ids[0] ?? selectedVillage.village_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save this weekly observation.');
    } finally {
      setSaving(false);
    }
  };

  const completed = progress?.completed_villages ?? 0;
  const percent = Math.round((completed / 60) * 100);

  const handlePredict = async () => {
    if (!progress?.batch?.id || !progress.ready_for_prediction) return;
    setError(null);
    setNotice(null);
    setPredicting(true);
    try {
      const result = await weeklyManualService.runPrediction(progress.batch.id);
      setPredictionResult(result);
      setNotice('All 60 village predictions and their SHAP explanations were generated and saved.');
      await refreshProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Weekly prediction could not be completed.');
      await refreshProgress().catch(() => undefined);
    } finally {
      setPredicting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-6 xl:col-span-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">Weekly village observation</h2>
            <p className="mt-1 text-xs text-slate-500">Enter weekly measurements. Registered village details are read-only.</p>
          </div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Synthetic research data</span>
        </div>

        {error && <div role="alert" className="flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
        {notice && <div role="status" className="flex gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" />{notice}</div>}

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading registered villages and weekly progress…</div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="weekly-start" className="block text-xs font-medium text-slate-700">Week starting (Monday)</label>
                <input id="weekly-start" type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" required />
                {weekStart && !isMonday(weekStart) && <p className="mt-1 text-xs text-red-600">Select a Monday.</p>}
              </div>
              <div>
                <label htmlFor="weekly-village" className="block text-xs font-medium text-slate-700">Village to enter</label>
                <select id="weekly-village" value={selectedVillageId} onChange={(e) => { setSelectedVillageId(e.target.value); setValues(EMPTY_VALUES); setNotice(null); }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" required>
                  {villages.map((village) => <option key={village.village_id} value={village.village_id}>
                    {village.village_id} — {village.village_name} ({village.district}){!missingIds.has(village.village_id) ? ' · Saved' : ''}
                  </option>)}
                </select>
              </div>
            </div>

            {selectedVillage && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Registered village details · read-only</h3>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div><p className="text-slate-500">District</p><p className="mt-1 font-medium text-slate-900">{selectedVillage.district}</p></div>
                  <div><p className="text-slate-500">Population</p><p className="mt-1 font-medium text-slate-900">{selectedVillage.population.toLocaleString()}</p></div>
                  <div><p className="text-slate-500">Water source</p><p className="mt-1 font-medium text-slate-900">{selectedVillage.water_source_type}</p></div>
                  <div><p className="text-slate-500">Water source ID</p><p className="mt-1 font-mono font-medium text-slate-900">{selectedVillage.water_source_id}</p></div>
                  <div><p className="text-slate-500">Latitude</p><p className="mt-1 font-mono font-medium text-slate-900">{selectedVillage.latitude}</p></div>
                  <div><p className="text-slate-500">Longitude</p><p className="mt-1 font-mono font-medium text-slate-900">{selectedVillage.longitude}</p></div>
                </div>
              </div>
            )}

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">Weekly measurements</h3>
              <p className="mt-1 text-xs text-slate-500">Leave a measurement blank if it was not collected; the existing ML preprocessing pipeline handles missing numeric values.</p>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {MEASUREMENTS.map(({ key, label, step }) => (
                  <div key={key}>
                    <label htmlFor={key} className="block text-xs font-medium text-slate-700">{label}</label>
                    <input id={key} type="number" min="0" step={step} value={values[key]}
                      onChange={(e) => setValues((current) => ({ ...current, [key]: e.target.value }))}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Not recorded" />
                  </div>
                ))}
                <div>
                  <label htmlFor="flood-flag" className="block text-xs font-medium text-slate-700">Flood observed this week? <span className="text-red-600">*</span></label>
                  <select id="flood-flag" value={floodFlag} onChange={(e) => setFloodFlag(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="0">No (0)</option><option value="1">Yes (1)</option>
                  </select>
                </div>
              </div>
            </div>

            {alreadySaved && <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">An observation for this village and week is already saved. Choose another village.</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={() => { setValues(EMPTY_VALUES); setFloodFlag('0'); setNotice(null); }}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Clear measurements</button>
              <button type="submit" disabled={saving || loading || alreadySaved || !selectedVillage || !isMonday(weekStart)}
                className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">
                <Save className="h-4 w-4" />{saving ? 'Saving draft…' : 'Save weekly observation'}
              </button>
            </div>
          </form>
        )}
      </section>

      <aside className="space-y-5 xl:col-span-4">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">Weekly batch progress</h2>
            <button type="button" onClick={() => refreshProgress().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to refresh progress.'))}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Refresh batch progress"><RefreshCw className="h-4 w-4" /></button>
          </div>
          <div className="mt-4 flex items-end justify-between">
            <p className="text-3xl font-bold tabular-nums text-slate-900">{completed}<span className="text-base font-medium text-slate-400"> / 60</span></p>
            <p className="text-xs font-semibold text-slate-600">{percent}% complete</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${percent}%` }} /></div>
          <p className="mt-3 text-xs text-slate-500">{progress?.batch ? `Batch status: ${progress.batch.status}` : 'No draft batch exists for this week yet.'}</p>
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            ML prediction stays locked until all 60 supported villages have an observation. Saving entries only stores draft data.
          </div>
          {progress?.ready_for_prediction && (
            <div className="mt-4 space-y-3">
              <p className="text-xs font-semibold text-emerald-700">All 60 entries are present. You can now run the weekly ML model.</p>
              <button type="button" onClick={handlePredict} disabled={predicting}
                className="w-full rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
                {predicting ? 'Running weekly ML prediction…' : 'Run ML Prediction for all 60 villages'}
              </button>
            </div>
          )}
          {predictionResult && (
            <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-800">Prediction results · {predictionResult.predictions.length} villages</p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                {(['Low', 'Medium', 'High'] as const).map((risk) => (
                  <div key={risk} className="rounded bg-white p-2">
                    <p className="text-slate-500">{risk}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      {predictionResult.predictions.filter((item) => item.predicted_risk === risk).length}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-600">SHAP explanations: {predictionResult.explanations.length}. {predictionResult.persistence?.message}</p>
              <p className="mt-2 text-xs text-amber-800">Synthetic research output only; not a confirmed outbreak or validated public-health warning.</p>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Village entry checklist</h3>
          <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
            {villages.map((village) => {
              const saved = !missingIds.has(village.village_id);
              return <div key={village.village_id} className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs">
                <span className="truncate text-slate-700">{village.village_id} · {village.district}</span>
                {saved ? <span className="shrink-0 font-medium text-emerald-700">Saved</span> : <span className="shrink-0 text-slate-400">Pending</span>}
              </div>;
            })}
            {villages.length === 0 && <p className="text-xs text-slate-500">No registered villages are available.</p>}
          </div>
        </section>
      </aside>
    </div>
  );
}
