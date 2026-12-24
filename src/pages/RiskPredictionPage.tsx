import { useState, type FormEvent } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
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
import {
  OBSERVATION_MONTH,
  TELANGANA_DISTRICTS,
  WATER_SOURCE_TYPES,
} from '../data/syntheticData';
import { apiService } from '../services/api';
import type { PredictionInput, PredictionOutput, WaterSourceType } from '../types';
import { formatMonthLabel, RiskIndicator } from '../components/RiskBadge';

const DEFAULT_FORM: PredictionInput = {
  villageId: 'TG-SYN-099',
  villageName: 'Fictional_Village_099',
  district: 'Khammam',
  latitude: 17.345,
  longitude: 80.215,
  observationMonth: OBSERVATION_MONTH,
  population: 3200,
  waterSourceType: 'Open Well',
  rainfallMm: 165,
  temperatureC: 31.8,
  humidityPct: 75,
  sanitationCoveragePct: 52,
  waterSupplyInterruptionHours: 18,
  stagnantWaterSites: 7,
  waterPh: 6.4,
  turbidityNtu: 6.8,
  tdsMgL: 680,
  residualChlorineMgL: 0.14,
  ecoliMpn: 11,
  reportedCasesCurrentMonth: 18,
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

const MEDIUM_RISK_SAMPLE: PredictionInput = {
  villageId: 'TG-SYN-008',
  villageName: 'Fictional_Village_008',
  district: 'Khammam',
  latitude: 17.7104,
  longitude: 80.8931,
  observationMonth: OBSERVATION_MONTH,
  population: 2540,
  waterSourceType: 'Open Well',
  rainfallMm: 138,
  temperatureC: 31.2,
  humidityPct: 71,
  sanitationCoveragePct: 58,
  waterSupplyInterruptionHours: 14,
  stagnantWaterSites: 5,
  waterPh: 6.7,
  turbidityNtu: 4.9,
  tdsMgL: 580,
  residualChlorineMgL: 0.21,
  ecoliMpn: 5,
  reportedCasesCurrentMonth: 12,
};

type FormErrors = Partial<Record<keyof PredictionInput, string>>;

function validate(form: PredictionInput): FormErrors {
  const errors: FormErrors = {};
  if (!form.villageId.trim()) errors.villageId = 'Village ID is required.';
  if (!form.villageName.trim()) errors.villageName = 'Village name is required.';
  if (form.latitude < 15.5 || form.latitude > 20.5)
    errors.latitude = 'Enter a Telangana-range latitude (15.5 – 20.5).';
  if (form.longitude < 77.0 || form.longitude > 82.0)
    errors.longitude = 'Enter a Telangana-range longitude (77.0 – 82.0).';
  if (!/^\d{4}-\d{2}$/.test(form.observationMonth))
    errors.observationMonth = 'Select a valid observation month.';
  if (form.population < 50 || form.population > 100000)
    errors.population = 'Population must be between 50 and 100,000.';
  if (form.rainfallMm < 0 || form.rainfallMm > 1000)
    errors.rainfallMm = 'Rainfall must be 0 – 1,000 mm.';
  if (form.temperatureC < 5 || form.temperatureC > 50)
    errors.temperatureC = 'Temperature must be 5 – 50 °C.';
  if (form.humidityPct < 0 || form.humidityPct > 100)
    errors.humidityPct = 'Humidity must be 0 – 100%.';
  if (form.sanitationCoveragePct < 0 || form.sanitationCoveragePct > 100)
    errors.sanitationCoveragePct = 'Sanitation coverage must be 0 – 100%.';
  if (form.waterSupplyInterruptionHours < 0 || form.waterSupplyInterruptionHours > 744)
    errors.waterSupplyInterruptionHours = 'Must be 0 – 744 hours/month.';
  if (form.stagnantWaterSites < 0 || form.stagnantWaterSites > 200)
    errors.stagnantWaterSites = 'Must be 0 – 200 sites.';
  if (form.waterPh < 0 || form.waterPh > 14) errors.waterPh = 'pH must be between 0 and 14.';
  if (form.turbidityNtu < 0 || form.turbidityNtu > 100)
    errors.turbidityNtu = 'Turbidity must be 0 – 100 NTU.';
  if (form.tdsMgL < 0 || form.tdsMgL > 5000) errors.tdsMgL = 'TDS must be 0 – 5,000 mg/L.';
  if (form.residualChlorineMgL < 0 || form.residualChlorineMgL > 5)
    errors.residualChlorineMgL = 'Residual chlorine must be 0 – 5 mg/L.';
  if (form.ecoliMpn < 0 || form.ecoliMpn > 1000)
    errors.ecoliMpn = 'E. coli count must be 0 – 1,000 MPN/100mL.';
  if (form.reportedCasesCurrentMonth < 0 || form.reportedCasesCurrentMonth > 5000)
    errors.reportedCasesCurrentMonth = 'Reported cases must be 0 – 5,000.';
  return errors;
}

export function RiskPredictionPage() {
  const [form, setForm] = useState<PredictionInput>(DEFAULT_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictionOutput | null>(null);

  const updateField = <K extends keyof PredictionInput>(key: K, value: PredictionInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApiError(null);
    const nextErrors = validate(form);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiService.submitPrediction(form);
      setResult(response);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Could not reach the prediction service. Verify configuration.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setForm(DEFAULT_FORM);
    setErrors({});
    setApiError(null);
    setResult(null);
  };

  const inputClass = (field: keyof PredictionInput) =>
    `mt-1 w-full rounded-md border px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 ${
      errors[field]
        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
        : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Monthly Risk Prediction
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Submit raw monthly village observations. Engineered spatiotemporal and lag features
            will be computed later by the external Python FastAPI backend.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Load sample:</span>
          <button
            type="button"
            onClick={() => {
              setForm(LOW_RISK_SAMPLE);
              setErrors({});
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Low-risk profile
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(MEDIUM_RISK_SAMPLE);
              setErrors({});
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Medium-risk profile
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(DEFAULT_FORM);
              setErrors({});
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            High-risk profile
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form column */}
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 xl:col-span-7"
          noValidate
        >
          {/* Section 1: Village Metadata */}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              1. Village Identification &amp; Location
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Use fictional IDs and coordinates within the synthetic sandbox.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="villageId" className="block text-xs font-medium text-slate-700">
                  Village ID
                </label>
                <input
                  id="villageId"
                  type="text"
                  value={form.villageId}
                  onChange={(e) => updateField('villageId', e.target.value)}
                  className={`${inputClass('villageId')} font-mono`}
                />
                {errors.villageId && (
                  <p className="mt-1 text-xs text-red-700">{errors.villageId}</p>
                )}
              </div>

              <div>
                <label htmlFor="villageName" className="block text-xs font-medium text-slate-700">
                  Village name
                </label>
                <input
                  id="villageName"
                  type="text"
                  value={form.villageName}
                  onChange={(e) => updateField('villageName', e.target.value)}
                  className={inputClass('villageName')}
                />
                {errors.villageName && (
                  <p className="mt-1 text-xs text-red-700">{errors.villageName}</p>
                )}
              </div>

              <div>
                <label htmlFor="district" className="block text-xs font-medium text-slate-700">
                  District
                </label>
                <select
                  id="district"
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
              </div>

              <div>
                <label
                  htmlFor="observationMonth"
                  className="block text-xs font-medium text-slate-700"
                >
                  Observation month
                </label>
                <input
                  id="observationMonth"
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
                <label htmlFor="latitude" className="block text-xs font-medium text-slate-700">
                  Latitude (°N)
                </label>
                <input
                  id="latitude"
                  type="number"
                  step="0.0001"
                  value={form.latitude}
                  onChange={(e) => updateField('latitude', Number(e.target.value))}
                  className={`${inputClass('latitude')} font-mono tabular-nums`}
                />
                {errors.latitude && <p className="mt-1 text-xs text-red-700">{errors.latitude}</p>}
              </div>

              <div>
                <label htmlFor="longitude" className="block text-xs font-medium text-slate-700">
                  Longitude (°E)
                </label>
                <input
                  id="longitude"
                  type="number"
                  step="0.0001"
                  value={form.longitude}
                  onChange={(e) => updateField('longitude', Number(e.target.value))}
                  className={`${inputClass('longitude')} font-mono tabular-nums`}
                />
                {errors.longitude && (
                  <p className="mt-1 text-xs text-red-700">{errors.longitude}</p>
                )}
              </div>

              <div>
                <label htmlFor="population" className="block text-xs font-medium text-slate-700">
                  Population (residents)
                </label>
                <input
                  id="population"
                  type="number"
                  min={50}
                  max={100000}
                  value={form.population}
                  onChange={(e) => updateField('population', Number(e.target.value))}
                  className={`${inputClass('population')} font-mono tabular-nums`}
                />
                {errors.population && (
                  <p className="mt-1 text-xs text-red-700">{errors.population}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="waterSourceType"
                  className="block text-xs font-medium text-slate-700"
                >
                  Primary water source type
                </label>
                <select
                  id="waterSourceType"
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
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Section 2: Weather & Sanitation */}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              2. Environmental, Weather &amp; Infrastructure
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="rainfallMm" className="block text-xs font-medium text-slate-700">
                  Rainfall (mm/month)
                </label>
                <input
                  id="rainfallMm"
                  type="number"
                  step="1"
                  value={form.rainfallMm}
                  onChange={(e) => updateField('rainfallMm', Number(e.target.value))}
                  className={`${inputClass('rainfallMm')} font-mono tabular-nums`}
                />
                {errors.rainfallMm && (
                  <p className="mt-1 text-xs text-red-700">{errors.rainfallMm}</p>
                )}
              </div>

              <div>
                <label htmlFor="temperatureC" className="block text-xs font-medium text-slate-700">
                  Temperature (°C)
                </label>
                <input
                  id="temperatureC"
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
                <label htmlFor="humidityPct" className="block text-xs font-medium text-slate-700">
                  Humidity (%)
                </label>
                <input
                  id="humidityPct"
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

              <div>
                <label
                  htmlFor="sanitationCoveragePct"
                  className="block text-xs font-medium text-slate-700"
                >
                  Sanitation coverage (%)
                </label>
                <input
                  id="sanitationCoveragePct"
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
                <label
                  htmlFor="waterSupplyInterruptionHours"
                  className="block text-xs font-medium text-slate-700"
                >
                  Supply interruption (hrs/mo)
                </label>
                <input
                  id="waterSupplyInterruptionHours"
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
                <label
                  htmlFor="stagnantWaterSites"
                  className="block text-xs font-medium text-slate-700"
                >
                  Stagnant water sites (count)
                </label>
                <input
                  id="stagnantWaterSites"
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
          </div>

          <hr className="border-slate-200" />

          {/* Section 3: Water Quality & Disease Cases */}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              3. Water-Quality Readings &amp; Reported Cases
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="waterPh" className="block text-xs font-medium text-slate-700">
                  Water pH (0–14)
                </label>
                <input
                  id="waterPh"
                  type="number"
                  step="0.1"
                  value={form.waterPh}
                  onChange={(e) => updateField('waterPh', Number(e.target.value))}
                  className={`${inputClass('waterPh')} font-mono tabular-nums`}
                />
                {errors.waterPh && <p className="mt-1 text-xs text-red-700">{errors.waterPh}</p>}
              </div>

              <div>
                <label htmlFor="turbidityNtu" className="block text-xs font-medium text-slate-700">
                  Turbidity (NTU)
                </label>
                <input
                  id="turbidityNtu"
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
                <label htmlFor="tdsMgL" className="block text-xs font-medium text-slate-700">
                  Total dissolved solids (mg/L)
                </label>
                <input
                  id="tdsMgL"
                  type="number"
                  step="1"
                  value={form.tdsMgL}
                  onChange={(e) => updateField('tdsMgL', Number(e.target.value))}
                  className={`${inputClass('tdsMgL')} font-mono tabular-nums`}
                />
                {errors.tdsMgL && <p className="mt-1 text-xs text-red-700">{errors.tdsMgL}</p>}
              </div>

              <div>
                <label
                  htmlFor="residualChlorineMgL"
                  className="block text-xs font-medium text-slate-700"
                >
                  Residual chlorine (mg/L)
                </label>
                <input
                  id="residualChlorineMgL"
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
                <label htmlFor="ecoliMpn" className="block text-xs font-medium text-slate-700">
                  E. coli (MPN/100mL)
                </label>
                <input
                  id="ecoliMpn"
                  type="number"
                  step="1"
                  value={form.ecoliMpn}
                  onChange={(e) => updateField('ecoliMpn', Number(e.target.value))}
                  className={`${inputClass('ecoliMpn')} font-mono tabular-nums`}
                />
                {errors.ecoliMpn && <p className="mt-1 text-xs text-red-700">{errors.ecoliMpn}</p>}
              </div>

              <div>
                <label
                  htmlFor="reportedCasesCurrentMonth"
                  className="block text-xs font-medium text-slate-700"
                >
                  Reported cases (current month)
                </label>
                <input
                  id="reportedCasesCurrentMonth"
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
            </div>
          </div>

          {apiError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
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
              {submitting ? 'Generating mock preview...' : 'Predict Next-Month Risk'}
            </button>
          </div>
        </form>

        {/* Results column */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-6 xl:col-span-5">
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Prediction Result Panel
              </h2>
              <p className="text-xs text-slate-500">Data scope: Synthetic sandbox</p>
            </div>
            <span className="text-xs font-medium text-amber-800">Mock result only</span>
          </div>

          {!result ? (
            <div className="flex flex-1 flex-col items-center justify-center py-14 text-center">
              <p className="max-w-xs text-sm text-slate-600">
                Complete the monthly village inputs and click{' '}
                <span className="font-semibold text-slate-900">Predict Next-Month Risk</span> to
                preview the mock sandbox output structure.
              </p>
              <p className="mt-3 max-w-xs text-xs text-slate-500">
                This frontend does not run an ML model. Real inference will be executed by the
                external Python FastAPI service.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-6">
              {/* Mock notice */}
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  Illustrative mock prediction returned by the frontend sandbox for UI testing. Not
                  produced by real ML inference or verified public health data.
                </span>
              </div>

              {/* Headline metrics */}
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-600">Predicted risk level</div>
                  <div className="mt-1.5 text-lg font-semibold">
                    <RiskIndicator risk={result.predictedRisk} />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Forecast: {formatMonthLabel(result.forecastMonth)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-600">Predicted next-month cases</div>
                  <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                    {result.predictedCasesNextMonth}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Confidence: {result.predictionConfidencePct}% (mock)
                  </div>
                </div>
              </div>

              {/* Probability distribution */}
              <div>
                <h3 className="text-xs font-semibold text-slate-700">
                  Risk Class Probabilities (Mock)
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

              {/* Top 5 contributing features chart */}
              <div>
                <h3 className="text-xs font-semibold text-slate-700">
                  Top 5 Contributing Features (Illustrative SHAP-style weights)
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
                        width={132}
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
                      <Bar dataKey="contribution" name="Mock contribution" radius={[0, 3, 3, 0]}>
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
              </div>

              {/* Top 5 feature list */}
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold text-slate-700">Feature Summary</h3>
                <ul className="mt-2 divide-y divide-slate-100 text-xs">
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

              <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500 flex justify-between gap-2">
                <span>Data scope: {result.dataScope}</span>
                <span className="font-mono">{result.villageId}</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
