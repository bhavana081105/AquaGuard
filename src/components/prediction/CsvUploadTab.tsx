import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  predictWeeklyCsv,
  type WeeklyPredictionResponse,
} from '../../services/api';
import {
  downloadTextFile,
  formatFileSize,
  parseCsvLine,
} from '../../utils/csvValidation';

const EXPECTED_VILLAGES_PER_WEEK = 60;
const REFERENCE_HISTORY_LATEST_NOTE = '2025-12-08';
const SYNTHETIC_WARNING_FALLBACK =
  'Predictions are based on a synthetic training dataset and are for research/demo purposes, not operational public-health use.';

/**
 * Exact 22 raw input columns required by
 * ML_Final_Package/inference/infer_waterborne_risk.py (RAW_REQUIRED).
 */
const REQUIRED_COLUMNS = [
  'village_id',
  'week_start',
  'week_of_year',
  'population',
  'latitude',
  'longitude',
  'water_source_id',
  'water_source_type',
  'rainfall_mm',
  'temperature_c',
  'humidity_percent',
  'flood_flag',
  'sanitation_coverage_percent',
  'water_supply_interruption_days',
  'stagnant_water_sites',
  'turbidity_ntu',
  'e_coli_cfu_100ml',
  'residual_chlorine_mg_l',
  'ph',
  'tds_mg_l',
  'diarrhoea_cases_reported',
  'fever_cases_reported',
] as const;

/**
 * Optional future/evaluation columns automatically ignored by the inference script.
 */
const TARGET_COLUMNS = [
  'cases_next_14d',
  'outbreak_next_14d',
  'risk_level_next_14d',
  'eval_only_outbreak_event_id',
] as const;

type RiskFilter = 'All' | 'High' | 'Medium' | 'Low';

type WeeklyCsvSummary = {
  totalRows: number;
  weekCount: number;
  earliestWeek: string;
  latestWeek: string;
  villagesPerWeek: number;
  warnings: string[];
};

function normalizeWeekDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoDateMatch) {
    const [, year, month, day] = isoDateMatch;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      parsed.getUTCFullYear() === Number(year) &&
      parsed.getUTCMonth() === Number(month) - 1 &&
      parsed.getUTCDate() === Number(day)
    ) {
      return `${year}-${month}-${day}`;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function makeRowKey(villageId: string, weekStart: string): string {
  return `${String(villageId).trim()}__${String(weekStart).trim().slice(0, 10)}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function validateWeeklyCsv(content: string): {
  error: string | null;
  summary: WeeklyCsvSummary | null;
} {
  const cleaned = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned.split('\n').filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { error: 'The selected CSV file is empty.', summary: null };
  }

  const headers = parseCsvLine(lines[0]).map((column) => column.trim());
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));

  if (missingColumns.length > 0) {
    return {
      error: `Missing ${missingColumns.length} required weekly column${
        missingColumns.length === 1 ? '' : 's'
      }: ${missingColumns.join(', ')}`,
      summary: null,
    };
  }

  if (lines.length < 2) {
    return {
      error: 'The CSV header is valid, but the file contains no observation rows.',
      summary: null,
    };
  }

  const villageIdIdx = headers.indexOf('village_id');
  const weekStartIdx = headers.indexOf('week_start');

  const seenPairs = new Set<string>();
  const villagesByWeek = new Map<string, Set<string>>();
  const warnings: string[] = [];

  const targetColumnsFound = TARGET_COLUMNS.filter((col) => headers.includes(col));
  if (targetColumnsFound.length > 0) {
    warnings.push(
      `Detected target column(s) (${targetColumnsFound.join(', ')}). The inference pipeline automatically ignores them.`
    );
  }

  for (let i = 1; i < lines.length; i += 1) {
    const rowNumber = i + 1;
    const cells = parseCsvLine(lines[i]);
    const villageId = (cells[villageIdIdx] ?? '').trim();
    const rawWeek = (cells[weekStartIdx] ?? '').trim();

    if (!villageId) {
      return {
        error: `Row ${rowNumber} is missing a village_id value.`,
        summary: null,
      };
    }

    const normalizedWeek = normalizeWeekDate(rawWeek);
    if (!normalizedWeek) {
      return {
        error: `Row ${rowNumber} has an invalid week_start date ("${rawWeek || 'empty'}"). Use YYYY-MM-DD format.`,
        summary: null,
      };
    }

    const pairKey = `${villageId}__${normalizedWeek}`;
    if (seenPairs.has(pairKey)) {
      return {
        error: `Duplicate observation found for village "${villageId}" on week ${normalizedWeek} (row ${rowNumber}).`,
        summary: null,
      };
    }
    seenPairs.add(pairKey);

    let weekVillages = villagesByWeek.get(normalizedWeek);
    if (!weekVillages) {
      weekVillages = new Set<string>();
      villagesByWeek.set(normalizedWeek, weekVillages);
    }
    weekVillages.add(villageId);
  }

  const sortedWeeks = [...villagesByWeek.keys()].sort();
  const incompleteWeeks: string[] = [];

  for (const week of sortedWeeks) {
    const count = villagesByWeek.get(week)?.size ?? 0;
    if (count !== EXPECTED_VILLAGES_PER_WEEK) {
      incompleteWeeks.push(`${week} (${count} unique village${count === 1 ? '' : 's'})`);
    }
  }

  if (incompleteWeeks.length > 0) {
    const preview = incompleteWeeks.slice(0, 5).join(', ');
    const more = incompleteWeeks.length > 5 ? ` and ${incompleteWeeks.length - 5} more` : '';
    return {
      error: `Every uploaded week must contain all ${EXPECTED_VILLAGES_PER_WEEK} villages for spatial peer feature calculation. Found: ${preview}${more}.`,
      summary: null,
    };
  }

  const earliestWeek = sortedWeeks[0];
  const latestWeek = sortedWeeks[sortedWeeks.length - 1];

  if (earliestWeek <= REFERENCE_HISTORY_LATEST_NOTE) {
    warnings.push(
      `Earliest uploaded week (${earliestWeek}) is on or before ${REFERENCE_HISTORY_LATEST_NOTE}. The backend rejects weeks that are not strictly later than its historical reference dataset.`
    );
  }

  return {
    error: null,
    summary: {
      totalRows: lines.length - 1,
      weekCount: sortedWeeks.length,
      earliestWeek,
      latestWeek,
      villagesPerWeek: EXPECTED_VILLAGES_PER_WEEK,
      warnings,
    },
  };
}

type Props = {
  onBatchComplete?: (batch: import('../../types').BatchPredictionResult) => void;
};

export function CsvUploadTab({ onBatchComplete }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<WeeklyCsvSummary | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WeeklyPredictionResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('All');

  // Kept for compatibility with the existing parent component.
  void onBatchComplete;

  const handleFile = async (selectedFile: File) => {
    if (processing) return;

    setError(null);
    setResult(null);
    setSummary(null);
    setSearchQuery('');
    setRiskFilter('All');

    if (!selectedFile.name.toLowerCase().endsWith('.csv')) {
      setFile(null);
      setError('Please select a CSV file.');
      return;
    }

    if (selectedFile.size === 0) {
      setFile(null);
      setError('The selected CSV file is empty.');
      return;
    }

    try {
      const content = await selectedFile.text();
      const validation = validateWeeklyCsv(content);

      if (validation.error || !validation.summary) {
        setFile(null);
        setError(validation.error ?? 'Invalid weekly CSV file.');
        return;
      }

      setFile(selectedFile);
      setSummary(validation.summary);
    } catch {
      setFile(null);
      setError('Unable to read this CSV file.');
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);

    if (processing) return;

    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) void handleFile(droppedFile);
  };

  const handleRunPrediction = async () => {
    if (!file || processing) return;

    setError(null);
    setProcessing(true);
    setResult(null);
    setSearchQuery('');
    setRiskFilter('All');

    try {
      const response = await predictWeeklyCsv(file);
      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Weekly prediction failed.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleClear = () => {
    if (processing) return;

    setFile(null);
    setSummary(null);
    setResult(null);
    setError(null);
    setSearchQuery('');
    setRiskFilter('All');

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const explanationMap = useMemo(() => {
    const map = new Map<string, WeeklyPredictionResponse['explanations'][number]>();
    if (!result) return map;

    for (const item of result.explanations) {
      map.set(makeRowKey(item.village_id, item.week_start), item);
    }
    return map;
  }, [result]);

  const counts = useMemo(() => {
    if (!result) return null;
    return {
      low: result.predictions.filter((item) => item.predicted_risk === 'Low').length,
      medium: result.predictions.filter((item) => item.predicted_risk === 'Medium').length,
      high: result.predictions.filter((item) => item.predicted_risk === 'High').length,
    };
  }, [result]);

  const filteredPredictions = useMemo(() => {
    if (!result) return [];
    const query = searchQuery.trim().toLowerCase();

    return result.predictions.filter((prediction) => {
      if (riskFilter !== 'All' && prediction.predicted_risk !== riskFilter) {
        return false;
      }
      if (!query) return true;
      return (
        String(prediction.village_id).toLowerCase().includes(query) ||
        String(prediction.week_start).toLowerCase().includes(query)
      );
    });
  }, [result, riskFilter, searchQuery]);

  const handleDownloadResults = () => {
    if (!result) return;

    const headers = [
      'village_id',
      'week_start',
      'predicted_risk',
      'probability_low',
      'probability_medium',
      'probability_high',
      'probability_sum',
      'explained_class',
      'top_shap_factors',
    ];

    const rows = result.predictions.map((prediction) => {
      const explanation = explanationMap.get(
        makeRowKey(prediction.village_id, prediction.week_start)
      );

      return [
        prediction.village_id,
        String(prediction.week_start).slice(0, 10),
        prediction.predicted_risk,
        prediction.probability_low,
        prediction.probability_medium,
        prediction.probability_high,
        prediction.probability_sum,
        explanation?.explained_class ?? '',
        JSON.stringify(explanation?.top_factors ?? []),
      ];
    });

    const csv = [
      headers.join(','),
      ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ].join('\n');

    downloadTextFile('weekly_waterborne_risk_predictions.csv', csv);
  };

  const weekRangeLabel = result
    ? result.metadata.new_observation_start === result.metadata.new_observation_end
      ? `Week ${result.metadata.new_observation_start}`
      : `Weeks ${result.metadata.new_observation_start} to ${result.metadata.new_observation_end}`
    : '';

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Weekly Village Risk Prediction
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
              Upload weekly village observations to generate village-wise risk
              classifications, Low/Medium/High probabilities and SHAP explanations
              via the FastAPI ML pipeline (<span className="font-mono">POST /predict</span>).
            </p>
          </div>

          <span className="rounded-md bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
            Synthetic research dataset
          </span>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!processing) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-6 rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
            dragging
              ? 'border-teal-600 bg-teal-50'
              : 'border-slate-300 bg-slate-50'
          } ${processing ? 'opacity-60' : ''}`}
        >
          <FileSpreadsheet className="mx-auto h-9 w-9 text-teal-700" />

          <p className="mt-3 text-sm font-semibold text-slate-800">
            Drag and drop your weekly CSV here
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Upload the {REQUIRED_COLUMNS.length}-column weekly observation dataset containing all{' '}
            {EXPECTED_VILLAGES_PER_WEEK} villages for every uploaded week.
          </p>

          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            disabled={processing}
            className="hidden"
            onChange={(event) => {
              const selectedFile = event.target.files?.[0];
              if (selectedFile) void handleFile(selectedFile);
            }}
          />

          <button
            type="button"
            disabled={processing}
            onClick={() => inputRef.current?.click()}
            className="mt-4 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Choose CSV file
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {file && summary && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-7 w-7 text-teal-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatFileSize(file.size)} · {summary.totalRows} rows ·{' '}
                    {summary.weekCount} week{summary.weekCount === 1 ? '' : 's'} (
                    {summary.earliestWeek === summary.latestWeek
                      ? summary.earliestWeek
                      : `${summary.earliestWeek} to ${summary.latestWeek}`}
                    ) · {summary.villagesPerWeek} villages/week
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={processing}
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove file
              </button>
            </div>

            {summary.warnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <ul className="space-y-1">
                  {summary.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 rounded-md bg-blue-50 p-4 text-xs leading-5 text-blue-900">
          <p className="font-semibold">Important dataset requirements</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>All {EXPECTED_VILLAGES_PER_WEEK} villages per week:</strong> Every uploaded{' '}
              <span className="font-mono">week_start</span> must include all{' '}
              {EXPECTED_VILLAGES_PER_WEEK} reference villages (required to compute spatial peer
              lag features for same-source and nearby villages).
            </li>
            <li>
              Use the {REQUIRED_COLUMNS.length}-column weekly observation schema (not the legacy
              monthly template).
            </li>
            <li>
              Do not duplicate <span className="font-mono">(village_id, week_start)</span> pairs.
            </li>
            <li>
              Observation dates must be strictly later than the historical reference dataset
              (through {REFERENCE_HISTORY_LATEST_NOTE}).
            </li>
            <li>
              Use the same village IDs and water source types as the historical reference dataset.
            </li>
            <li>
              Future target columns (e.g., <span className="font-mono">risk_level_next_14d</span>)
              are not required and are automatically ignored if present.
            </li>
          </ul>

          <details className="mt-3">
            <summary className="cursor-pointer font-semibold text-blue-950">
              View all {REQUIRED_COLUMNS.length} required columns
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {REQUIRED_COLUMNS.map((column) => (
                <code
                  key={column}
                  className="rounded bg-white/80 px-2 py-0.5 font-mono text-[11px] text-blue-950"
                >
                  {column}
                </code>
              ))}
            </div>
          </details>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={!file || processing}
            onClick={handleRunPrediction}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {processing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {processing ? 'Generating predictions...' : 'Run Weekly Prediction'}
          </button>
        </div>
      </section>

      {result && counts && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-teal-700" />
                Weekly ML Prediction Results
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {result.predictions.length} village-week prediction
                {result.predictions.length === 1 ? '' : 's'} · {result.metadata.selected_model} ·{' '}
                {weekRangeLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadResults}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download results CSV
            </button>
          </div>

          <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-6 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{result.metadata.warning || SYNTHETIC_WARNING_FALLBACK}</span>
          </div>

          <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-3">
            <div className="rounded-md bg-emerald-50 p-4">
              <p className="text-xs text-emerald-800">Low risk</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-900">
                {counts.low}
              </p>
            </div>
            <div className="rounded-md bg-amber-50 p-4">
              <p className="text-xs text-amber-800">Medium risk</p>
              <p className="mt-1 text-2xl font-semibold text-amber-900">
                {counts.medium}
              </p>
            </div>
            <div className="rounded-md bg-red-50 p-4">
              <p className="text-xs text-red-800">High risk</p>
              <p className="mt-1 text-2xl font-semibold text-red-900">
                {counts.high}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Filter by village ID or week..."
                className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1">
              {(['All', 'High', 'Medium', 'Low'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setRiskFilter(level)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    riskFilter === level
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] border-collapse text-left text-xs">
              <thead className="border-y border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Village ID</th>
                  <th className="px-4 py-3 font-semibold">Week</th>
                  <th className="px-4 py-3 font-semibold">Predicted risk</th>
                  <th className="px-4 py-3 text-right font-semibold">Low probability</th>
                  <th className="px-4 py-3 text-right font-semibold">Medium probability</th>
                  <th className="px-4 py-3 text-right font-semibold">High probability</th>
                  <th className="px-4 py-3 text-right font-semibold">SHAP factors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPredictions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No village predictions match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredPredictions.map((prediction) => {
                    const rowKey = makeRowKey(prediction.village_id, prediction.week_start);
                    const explanation = explanationMap.get(rowKey);

                    const riskStyle =
                      prediction.predicted_risk === 'High'
                        ? 'bg-red-100 text-red-800'
                        : prediction.predicted_risk === 'Medium'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800';

                    return (
                      <tr key={rowKey}>
                        <td className="px-4 py-3 font-mono font-medium text-slate-800">
                          {prediction.village_id}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {String(prediction.week_start).slice(0, 10)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-1 font-semibold ${riskStyle}`}>
                            {prediction.predicted_risk}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {(prediction.probability_low * 100).toFixed(2)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {(prediction.probability_medium * 100).toFixed(2)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {(prediction.probability_high * 100).toFixed(2)}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          {explanation && explanation.top_factors.length > 0 ? (
                            <details className="text-left">
                              <summary className="cursor-pointer font-semibold text-teal-800">
                                View factors ({explanation.top_factors.length})
                              </summary>
                              <div className="mt-2 min-w-64 space-y-2">
                                <p className="text-[11px] text-slate-500">
                                  Explains predicted class:{' '}
                                  <span className="font-semibold text-slate-700">
                                    {explanation.explained_class}
                                  </span>
                                </p>
                                {explanation.top_factors.map((factor, index) => (
                                  <div
                                    key={`${factor.feature}-${index}`}
                                    className="rounded bg-slate-50 p-2"
                                  >
                                    <p className="font-medium text-slate-800">
                                      {factor.feature}
                                    </p>
                                    <p className="mt-1 text-slate-500">
                                      SHAP: {factor.shap_value >= 0 ? '+' : ''}
                                      {factor.shap_value.toFixed(4)} ·{' '}
                                      {factor.direction.replace(/_/g, ' ')}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </details>
                          ) : (
                            <span className="text-slate-400">Unavailable</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 bg-slate-50 p-5">
            <p className="text-xs font-semibold text-slate-800">
              Model and dataset information
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <p>Model: {result.metadata.selected_model}</p>
              <p>Schema version: {result.metadata.schema_version ?? 'Unspecified'}</p>
              <p>History latest week: {result.metadata.history_latest_week}</p>
              <p>
                Uploaded range:{' '}
                {result.metadata.new_observation_start === result.metadata.new_observation_end
                  ? result.metadata.new_observation_start
                  : `${result.metadata.new_observation_start} to ${result.metadata.new_observation_end}`}
              </p>
              <p>Historical rows: {result.metadata.history_rows}</p>
              <p>New observation rows: {result.metadata.new_observation_rows}</p>
              <p>Prediction rows: {result.metadata.prediction_rows}</p>
              <p>Raw features: {result.metadata.raw_feature_count}</p>
              <p>Transformed features: {result.metadata.transformed_feature_count}</p>
            </div>
            {result.metadata.training_data_note && (
              <p className="mt-2 text-xs text-slate-600">
                Training note: {result.metadata.training_data_note}
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-amber-800">
              {result.metadata.warning || SYNTHETIC_WARNING_FALLBACK}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
