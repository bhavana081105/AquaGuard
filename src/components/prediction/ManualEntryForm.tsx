import { useState, type FormEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  OBSERVATION_MONTH,
  TELANGANA_DISTRICTS,
  WATER_SOURCE_TYPES,
} from '../../data/syntheticData';
import type { PredictionInput, WaterSourceType } from '../../types';
import { validatePredictionInput } from '../../utils/csvValidation';

const DEFAULT_FORM: PredictionInput = {
  villageId: 'TG-SYN-005',
  villageName: 'Fictional_Village_005',
  district: 'Khammam',
  latitude: 17.2473,
  longitude: 80.1514,
  observationMonth: OBSERVATION_MONTH,
  population: 4650,
  waterSourceType: 'Surface Tank',
  rainfallMm: 228,
  temperatureC: 32.6,
  humidityPct: 83,
  sanitationCoveragePct: 42,
  waterSupplyInterruptionHours: 28,
  stagnantWaterSites: 12,
  waterPh: 6.0,
  turbidityNtu: 9.2,
  tdsMgL: 780,
  residualChlorineMgL: 0.05,
  ecoliMpn: 22,
  reportedCasesCurrentMonth: 29,
};

const LOW_RISK_SAMPLE: PredictionInput = {
  villageId: 'TG-SYN-003',
  villageName: 'Fictional_Village_003',
  district: 'Adilabad',
  latitude: 19.2186,
  longitude: 78.6512,
  observationMonth: OBSERVATION_MONTH,
  population: 4120,
  waterSourceType: 'Piped Supply',
  rainfallMm: 62,
  temperatureC: 29.5,
  humidityPct: 58,
  sanitationCoveragePct: 86,
  waterSupplyInterruptionHours: 3,
  stagnantWaterSites: 1,
  waterPh: 7.2,
  turbidityNtu: 1.4,
  tdsMgL: 310,
  residualChlorineMgL: 0.52,
  ecoliMpn: 0,
  reportedCasesCurrentMonth: 3,
};

const NEW_VILLAGE_NO_HISTORY_SAMPLE: PredictionInput = {
  villageId: 'TG-NEW-901',
  villageName: 'Fictional_New_Village_901',
  district: 'Warangal',
  latitude: 17.9123,
  longitude: 79.6451,
  observationMonth: OBSERVATION_MONTH,
  population: 2900,
  waterSourceType: 'Borewell',
  rainfallMm: 85,
  temperatureC: 30.7,
  humidityPct: 64,
  sanitationCoveragePct: 65,
  waterSupplyInterruptionHours: 8,
  stagnantWaterSites: 3,
  waterPh: 7.1,
  turbidityNtu: 2.8,
  tdsMgL: 440,
  residualChlorineMgL: 0.31,
  ecoliMpn: 2,
  reportedCasesCurrentMonth: 6,
};

type FormErrors = Partial<Record<keyof PredictionInput, string>>;

interface ManualEntryFormProps {
  submitting: boolean;
  apiError: string | null;
  onSubmitObservation: (input: PredictionInput) => Promise<void>;
  onResetResult: () => void;
}

export function ManualEntryForm({
  submitting,
  apiError,
  onSubmitObservation,
  onResetResult,
}: ManualEntryFormProps) {
  const [form, setForm] = useState<PredictionInput>(DEFAULT_FORM);
  const [errors, setErrors] = useState<FormErrors>({});

  const updateField = <K extends keyof PredictionInput>(key: K, value: PredictionInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationErrors = validatePredictionInput(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    await onSubmitObservation(form);
  };

  const handleReset = () => {
    setForm(DEFAULT_FORM);
    setErrors({});
    onResetResult();
  };

  const inputClass = (field: keyof PredictionInput) =>
    `mt-1 w-full rounded-md border px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 ${
      errors[field]
        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
        : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
    }`;

  const Req = () => (
    <span className="ml-0.5 text-red-600" aria-hidden="true">
      *
    </span>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-lg border border-slate-200 bg-white p-6"
      noValidate
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div className="text-xs text-slate-500">
          Submit one complete monthly observation. Engineered ML features (38 total) are reserved
          for the external FastAPI backend.
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setForm(LOW_RISK_SAMPLE);
              setErrors({});
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Low-risk sample
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(DEFAULT_FORM);
              setErrors({});
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            High-risk sample
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(NEW_VILLAGE_NO_HISTORY_SAMPLE);
              setErrors({});
            }}
            className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-medium text-amber-900 hover:bg-amber-100"
          >
            No-history village
          </button>
        </div>
      </div>

      {/* 1. Village Information */}
      <section>
        <h2 className="font-display text-sm font-semibold text-slate-900">Village Information</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="m-villageId" className="block text-xs font-medium text-slate-700">
              Village ID
              <Req />
            </label>
            <input
              id="m-villageId"
              type="text"
              required
              value={form.villageId}
              onChange={(e) => updateField('villageId', e.target.value)}
              className={`${inputClass('villageId')} font-mono`}
            />
            {errors.villageId && <p className="mt-1 text-xs text-red-700">{errors.villageId}</p>}
          </div>

          <div>
            <label htmlFor="m-villageName" className="block text-xs font-medium text-slate-700">
              Village name
              <Req />
            </label>
            <input
              id="m-villageName"
              type="text"
              required
              value={form.villageName}
              onChange={(e) => updateField('villageName', e.target.value)}
              className={inputClass('villageName')}
            />
            {errors.villageName && (
              <p className="mt-1 text-xs text-red-700">{errors.villageName}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-district" className="block text-xs font-medium text-slate-700">
              District
              <Req />
            </label>
            <select
              id="m-district"
              value={form.district}
              onChange={(e) => updateField('district', e.target.value)}
              className={inputClass('district')}
            >
              {TELANGANA_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {errors.district && <p className="mt-1 text-xs text-red-700">{errors.district}</p>}
          </div>

          <div>
            <label htmlFor="m-latitude" className="block text-xs font-medium text-slate-700">
              Latitude (°N)
              <Req />
            </label>
            <input
              id="m-latitude"
              type="number"
              step="0.0001"
              value={form.latitude}
              onChange={(e) => updateField('latitude', Number(e.target.value))}
              className={`${inputClass('latitude')} font-mono tabular-nums`}
            />
            {errors.latitude && <p className="mt-1 text-xs text-red-700">{errors.latitude}</p>}
          </div>

          <div>
            <label htmlFor="m-longitude" className="block text-xs font-medium text-slate-700">
              Longitude (°E)
              <Req />
            </label>
            <input
              id="m-longitude"
              type="number"
              step="0.0001"
              value={form.longitude}
              onChange={(e) => updateField('longitude', Number(e.target.value))}
              className={`${inputClass('longitude')} font-mono tabular-nums`}
            />
            {errors.longitude && <p className="mt-1 text-xs text-red-700">{errors.longitude}</p>}
          </div>

          <div>
            <label htmlFor="m-month" className="block text-xs font-medium text-slate-700">
              Observation month
              <Req />
            </label>
            <input
              id="m-month"
              type="month"
              value={form.observationMonth}
              onChange={(e) => updateField('observationMonth', e.target.value)}
              className={`${inputClass('observationMonth')} font-mono`}
            />
            {errors.observationMonth && (
              <p className="mt-1 text-xs text-red-700">{errors.observationMonth}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-population" className="block text-xs font-medium text-slate-700">
              Population (residents)
              <Req />
            </label>
            <input
              id="m-population"
              type="number"
              value={form.population}
              onChange={(e) => updateField('population', Number(e.target.value))}
              className={`${inputClass('population')} font-mono tabular-nums`}
            />
            {errors.population && <p className="mt-1 text-xs text-red-700">{errors.population}</p>}
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* 2. Weather Information */}
      <section>
        <h2 className="font-display text-sm font-semibold text-slate-900">Weather Information</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="m-rainfall" className="block text-xs font-medium text-slate-700">
              Rainfall (mm/month)
              <Req />
            </label>
            <input
              id="m-rainfall"
              type="number"
              step="1"
              value={form.rainfallMm}
              onChange={(e) => updateField('rainfallMm', Number(e.target.value))}
              className={`${inputClass('rainfallMm')} font-mono tabular-nums`}
            />
            {errors.rainfallMm && <p className="mt-1 text-xs text-red-700">{errors.rainfallMm}</p>}
          </div>

          <div>
            <label htmlFor="m-temperature" className="block text-xs font-medium text-slate-700">
              Temperature (°C)
              <Req />
            </label>
            <input
              id="m-temperature"
              type="number"
              step="0.1"
              value={form.temperatureC}
              onChange={(e) => updateField('temperatureC', Number(e.target.value))}
              className={`${inputClass('temperatureC')} font-mono tabular-nums`}
            />
            {errors.temperatureC && (
              <p className="mt-1 text-xs text-red-700">{errors.temperatureC}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-humidity" className="block text-xs font-medium text-slate-700">
              Humidity (%)
              <Req />
            </label>
            <input
              id="m-humidity"
              type="number"
              step="1"
              value={form.humidityPct}
              onChange={(e) => updateField('humidityPct', Number(e.target.value))}
              className={`${inputClass('humidityPct')} font-mono tabular-nums`}
            />
            {errors.humidityPct && (
              <p className="mt-1 text-xs text-red-700">{errors.humidityPct}</p>
            )}
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* 3. Water Quality Information */}
      <section>
        <h2 className="font-display text-sm font-semibold text-slate-900">
          Water Quality Information
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="m-waterSource" className="block text-xs font-medium text-slate-700">
              Water source type
              <Req />
            </label>
            <select
              id="m-waterSource"
              value={form.waterSourceType}
              onChange={(e) => updateField('waterSourceType', e.target.value as WaterSourceType)}
              className={inputClass('waterSourceType')}
            >
              {WATER_SOURCE_TYPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {errors.waterSourceType && (
              <p className="mt-1 text-xs text-red-700">{errors.waterSourceType}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-ph" className="block text-xs font-medium text-slate-700">
              pH (0–14)
              <Req />
            </label>
            <input
              id="m-ph"
              type="number"
              step="0.1"
              value={form.waterPh}
              onChange={(e) => updateField('waterPh', Number(e.target.value))}
              className={`${inputClass('waterPh')} font-mono tabular-nums`}
            />
            {errors.waterPh && <p className="mt-1 text-xs text-red-700">{errors.waterPh}</p>}
          </div>

          <div>
            <label htmlFor="m-turbidity" className="block text-xs font-medium text-slate-700">
              Turbidity (NTU)
              <Req />
            </label>
            <input
              id="m-turbidity"
              type="number"
              step="0.1"
              value={form.turbidityNtu}
              onChange={(e) => updateField('turbidityNtu', Number(e.target.value))}
              className={`${inputClass('turbidityNtu')} font-mono tabular-nums`}
            />
            {errors.turbidityNtu && (
              <p className="mt-1 text-xs text-red-700">{errors.turbidityNtu}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-tds" className="block text-xs font-medium text-slate-700">
              Total dissolved solids (mg/L)
              <Req />
            </label>
            <input
              id="m-tds"
              type="number"
              step="1"
              value={form.tdsMgL}
              onChange={(e) => updateField('tdsMgL', Number(e.target.value))}
              className={`${inputClass('tdsMgL')} font-mono tabular-nums`}
            />
            {errors.tdsMgL && <p className="mt-1 text-xs text-red-700">{errors.tdsMgL}</p>}
          </div>

          <div>
            <label htmlFor="m-chlorine" className="block text-xs font-medium text-slate-700">
              Residual chlorine (mg/L)
              <Req />
            </label>
            <input
              id="m-chlorine"
              type="number"
              step="0.01"
              value={form.residualChlorineMgL}
              onChange={(e) => updateField('residualChlorineMgL', Number(e.target.value))}
              className={`${inputClass('residualChlorineMgL')} font-mono tabular-nums`}
            />
            {errors.residualChlorineMgL && (
              <p className="mt-1 text-xs text-red-700">{errors.residualChlorineMgL}</p>
            )}
          </div>

          <div>
            <label htmlFor="m-ecoli" className="block text-xs font-medium text-slate-700">
              E. coli (MPN/100mL)
              <Req />
            </label>
            <input
              id="m-ecoli"
              type="number"
              step="1"
              value={form.ecoliMpn}
              onChange={(e) => updateField('ecoliMpn', Number(e.target.value))}
              className={`${inputClass('ecoliMpn')} font-mono tabular-nums`}
            />
            {errors.ecoliMpn && <p className="mt-1 text-xs text-red-700">{errors.ecoliMpn}</p>}
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* 4. Sanitation & Disease Surveillance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-8">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Sanitation Information
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="m-sanitation" className="block text-xs font-medium text-slate-700">
                Sanitation coverage (%)
                <Req />
              </label>
              <input
                id="m-sanitation"
                type="number"
                step="1"
                value={form.sanitationCoveragePct}
                onChange={(e) => updateField('sanitationCoveragePct', Number(e.target.value))}
                className={`${inputClass('sanitationCoveragePct')} font-mono tabular-nums`}
              />
              {errors.sanitationCoveragePct && (
                <p className="mt-1 text-xs text-red-700">{errors.sanitationCoveragePct}</p>
              )}
            </div>

            <div>
              <label htmlFor="m-interruption" className="block text-xs font-medium text-slate-700">
                Water supply interruption (hrs/mo)
                <Req />
              </label>
              <input
                id="m-interruption"
                type="number"
                step="1"
                value={form.waterSupplyInterruptionHours}
                onChange={(e) =>
                  updateField('waterSupplyInterruptionHours', Number(e.target.value))
                }
                className={`${inputClass('waterSupplyInterruptionHours')} font-mono tabular-nums`}
              />
              {errors.waterSupplyInterruptionHours && (
                <p className="mt-1 text-xs text-red-700">{errors.waterSupplyInterruptionHours}</p>
              )}
            </div>

            <div>
              <label htmlFor="m-stagnant" className="block text-xs font-medium text-slate-700">
                Stagnant water sites (count)
                <Req />
              </label>
              <input
                id="m-stagnant"
                type="number"
                step="1"
                value={form.stagnantWaterSites}
                onChange={(e) => updateField('stagnantWaterSites', Number(e.target.value))}
                className={`${inputClass('stagnantWaterSites')} font-mono tabular-nums`}
              />
              {errors.stagnantWaterSites && (
                <p className="mt-1 text-xs text-red-700">{errors.stagnantWaterSites}</p>
              )}
            </div>
          </div>
        </section>

        <section className="lg:col-span-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Disease Surveillance
          </h2>
          <div className="mt-3">
            <label htmlFor="m-cases" className="block text-xs font-medium text-slate-700">
              Reported current-month cases
              <Req />
            </label>
            <input
              id="m-cases"
              type="number"
              step="1"
              value={form.reportedCasesCurrentMonth}
              onChange={(e) => updateField('reportedCasesCurrentMonth', Number(e.target.value))}
              className={`${inputClass('reportedCasesCurrentMonth')} font-mono tabular-nums`}
            />
            {errors.reportedCasesCurrentMonth && (
              <p className="mt-1 text-xs text-red-700">{errors.reportedCasesCurrentMonth}</p>
            )}
          </div>
        </section>
      </div>

      {apiError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {apiError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset form</span>
        </button>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
        >
          {submitting ? 'Submitting observation...' : 'Submit Observation & Predict'}
        </button>
      </div>
    </form>
  );
}
