
import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  predictWeeklyCsv,
  type WeeklyPredictionResponse,
} from '../../services/api';
import { formatFileSize } from '../../utils/csvValidation';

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
];

type Props = {
  onBatchComplete?: (batch: import('../../types').BatchPredictionResult) => void;
};

export function CsvUploadTab({ onBatchComplete }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WeeklyPredictionResponse | null>(null);

  // Kept for compatibility with the existing parent component.
  void onBatchComplete;

  const handleFile = async (selectedFile: File) => {
    setError(null);
    setResult(null);

    if (!selectedFile.name.toLowerCase().endsWith('.csv')) {
      setFile(null);
      setError('Please select a CSV file.');
      return;
    }

    try {
      const content = await selectedFile.text();
      const firstLine = content.replace(/^\uFEFF/, '').split(/\r?\n/)[0];

      const headers = firstLine.split(',').map((column) => column.trim());
      const missingColumns = REQUIRED_COLUMNS.filter(
        (column) => !headers.includes(column)
      );

      if (missingColumns.length > 0) {
        setFile(null);
        setError(
          `This is not the required weekly dataset. Missing columns: ${missingColumns.join(', ')}`
        );
        return;
      }

      setFile(selectedFile);
    } catch {
      setFile(null);
      setError('Unable to read this CSV file.');
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);

    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) void handleFile(droppedFile);
  };

  const handleRunPrediction = async () => {
    if (!file) return;

    setError(null);
    setProcessing(true);
    setResult(null);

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
    setFile(null);
    setResult(null);
    setError(null);

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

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
      'top_shap_factors',
    ];

    const explanationMap = new Map(
      result.explanations.map((item) => [
        `${item.village_id}_${item.week_start}`,
        item.top_factors,
      ])
    );

    const rows = result.predictions.map((prediction) => {
      const factors =
        explanationMap.get(
          `${prediction.village_id}_${prediction.week_start}`
        ) ?? [];

      return [
        prediction.village_id,
        prediction.week_start,
        prediction.predicted_risk,
        prediction.probability_low,
        prediction.probability_medium,
        prediction.probability_high,
        prediction.probability_sum,
        JSON.stringify(factors),
      ];
    });

    const csv = [
      headers.join(','),
      ...rows.map((row) =>
        row
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'weekly_waterborne_risk_predictions.csv';
    link.click();

    URL.revokeObjectURL(url);
  };

  const counts = result
    ? {
        low: result.predictions.filter(
          (item) => item.predicted_risk === 'Low'
        ).length,
        medium: result.predictions.filter(
          (item) => item.predicted_risk === 'Medium'
        ).length,
        high: result.predictions.filter(
          (item) => item.predicted_risk === 'High'
        ).length,
      }
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Weekly Village Risk Prediction
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
              Upload weekly village observations to generate risk
              classifications, class probabilities and SHAP explanations
              using the trained ML pipeline.
            </p>
          </div>

          <span className="rounded-md bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
            Synthetic research dataset
          </span>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-6 rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
            dragging
              ? 'border-teal-600 bg-teal-50'
              : 'border-slate-300 bg-slate-50'
          }`}
        >
          <FileSpreadsheet className="mx-auto h-9 w-9 text-teal-700" />

          <p className="mt-3 text-sm font-semibold text-slate-800">
            Drag and drop your weekly CSV here
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Upload the 23-column weekly observation dataset.
          </p>

          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(event) => {
              const selectedFile = event.target.files?.[0];
              if (selectedFile) void handleFile(selectedFile);
            }}
          />

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Choose CSV file
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {file && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="h-7 w-7 text-teal-700" />
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {file.name}
                </p>
                <p className="text-xs text-slate-500">
                  {formatFileSize(file.size)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove file
            </button>
          </div>
        )}

        <div className="mt-5 rounded-md bg-blue-50 p-4 text-xs leading-5 text-blue-900">
          <p className="font-semibold">Important dataset requirements</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Use weekly observations, not the old monthly template.</li>
            <li>Include all 60 villages for each new observation week.</li>
            <li>The observation week must be later than the historical data.</li>
            <li>Use the same village IDs as the historical dataset.</li>
          </ul>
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
                {result.predictions.length} villages · {result.metadata.selected_model} · Week{' '}
                {result.metadata.new_observation_start}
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
                {result.predictions.map((prediction) => {
                  const explanation = result.explanations.find(
                    (item) =>
                      item.village_id === prediction.village_id &&
                      item.week_start === prediction.week_start
                  );

                  const riskStyle =
                    prediction.predicted_risk === 'High'
                      ? 'bg-red-100 text-red-800'
                      : prediction.predicted_risk === 'Medium'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800';

                  return (
                    <tr key={`${prediction.village_id}-${prediction.week_start}`}>
                      <td className="px-4 py-3 font-mono font-medium text-slate-800">
                        {prediction.village_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {prediction.week_start}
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
                        {explanation ? (
                          <details className="text-left">
                            <summary className="cursor-pointer font-semibold text-teal-800">
                              View factors
                            </summary>
                            <div className="mt-2 min-w-64 space-y-2">
                              {explanation.top_factors.map((factor, index) => (
                                <div
                                  key={`${factor.feature}-${index}`}
                                  className="rounded bg-slate-50 p-2"
                                >
                                  <p className="font-medium text-slate-800">
                                    {factor.feature}
                                  </p>
                                  <p className="mt-1 text-slate-500">
                                    SHAP: {factor.shap_value.toFixed(4)} ·{' '}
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
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 bg-slate-50 p-5">
            <p className="text-xs font-semibold text-slate-800">
              Model and dataset information
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <p>Model: {result.metadata.selected_model}</p>
              <p>Schema version: {result.metadata.schema_version}</p>
              <p>Historical rows: {result.metadata.history_rows}</p>
              <p>New observation rows: {result.metadata.new_observation_rows}</p>
              <p>Raw features: {result.metadata.raw_feature_count}</p>
              <p>Transformed features: {result.metadata.transformed_feature_count}</p>
            </div>
            <p className="mt-3 text-xs leading-5 text-amber-800">
              {result.metadata.warning}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
