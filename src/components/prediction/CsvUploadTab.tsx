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
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/api';
import type { BatchPredictionResult, CsvValidationResult } from '../../types';
import {
  buildPredictionResultsCsv,
  buildSampleCsvTemplate,
  downloadTextFile,
  formatFileSize,
} from '../../utils/csvValidation';
import { formatMonthLabel, RiskIndicator } from '../RiskBadge';

export function CsvUploadTab({
  onBatchComplete,
}: {
  onBatchComplete?: (batch: BatchPredictionResult) => void;
}) {
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [validating, setValidating] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<CsvValidationResult | null>(null);
  const [batchResult, setBatchResult] = useState<BatchPredictionResult | null>(null);

  const handleDownloadTemplate = () => {
    downloadTextFile('synthetic_village_observations_template.csv', buildSampleCsvTemplate());
  };

  const handleFile = async (file: File) => {
    setError(null);
    setBatchResult(null);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setError('Please upload a valid .csv file.');
      return;
    }

    setValidating(true);
    try {
      const text = await file.text();
      const result = await apiService.validateCsv(text, file.name, file.size);
      setValidation(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read or validate CSV file.');
    } finally {
      setValidating(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleLoadSampleInline = async () => {
    const csv = buildSampleCsvTemplate();
    setError(null);
    setBatchResult(null);
    setValidating(true);
    try {
      const result = await apiService.validateCsv(
        csv,
        'sample_historical_and_current_synthetic.csv',
        new Blob([csv]).size
      );
      setValidation(result);
    } finally {
      setValidating(false);
    }
  };

  const handleRunBatch = async () => {
    if (!validation || validation.validRows.length === 0) return;
    setError(null);
    setProcessing(true);
    try {
      const res = await apiService.submitBatchPredictions(
        validation.validRows,
        {
          filename: validation.filename,
          sizeBytes: validation.fileSizeBytes,
          totalRows: validation.totalRows,
          invalidRows: validation.invalidRows.length,
        },
        user
      );
      setBatchResult(res);
      onBatchComplete?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch prediction request failed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleClear = () => {
    setValidation(null);
    setBatchResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDownloadResults = () => {
    if (!batchResult) return;
    downloadTextFile(
      `prediction_results_${batchResult.uploadedFile.filename}`,
      buildPredictionResultsCsv(batchResult.results)
    );
  };

  return (
    <div className="space-y-6">
      {/* Header actions */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Batch CSV Upload (Historical &amp; Current Monthly Observations)
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
              Upload one or more historical monthly observations alongside current-month records so
              the future FastAPI backend can generate lag and rolling-window ML features. Raw fields
              only — engineered ML features are never uploaded manually.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSampleInline}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Load sample CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download CSV template</span>
            </button>
          </div>
        </div>

        {/* Drag & drop upload area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-teal-700 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <Upload className="h-8 w-8 text-teal-700" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Drag and drop your CSV file here, or select from your computer
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Accepted format: .csv with the 20 raw village-month observation columns
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 rounded-md bg-white px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50"
          >
            Choose CSV file
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {validating && (
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
            <span>Validating CSV format and row values...</span>
          </div>
        )}
      </section>

      {/* Validation summary & preview */}
      {validation && (
        <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="h-6 w-6 text-teal-700 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold text-slate-900">{validation.filename}</div>
                <div className="text-xs text-slate-500">
                  {formatFileSize(validation.fileSizeBytes)} · {validation.totalRows} data row
                  {validation.totalRows === 1 ? '' : 's'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove file</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs text-slate-500">Total rows</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                {validation.totalRows}
              </div>
            </div>
            <div className="rounded-md border border-emerald-200 bg-emerald-50/60 px-4 py-3">
              <div className="text-xs text-emerald-800">Valid rows ready</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-800">
                {validation.validRows.length}
              </div>
            </div>
            <div className="rounded-md border border-red-200 bg-red-50/60 px-4 py-3">
              <div className="text-xs text-red-800">Invalid rows flagged</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-800">
                {validation.invalidRows.length}
              </div>
            </div>
          </div>

          {/* Row-level validation errors */}
          {validation.missingHeaders.length > 0 && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-900">
              <div className="font-semibold">Missing required CSV columns:</div>
              <p className="mt-1 font-mono">{validation.missingHeaders.join(', ')}</p>
            </div>
          )}

          {validation.invalidRows.length > 0 && validation.missingHeaders.length === 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50/50 p-4">
              <h3 className="text-xs font-semibold text-red-900">
                Row-level validation errors ({validation.invalidRows.length} row
                {validation.invalidRows.length === 1 ? '' : 's'})
              </h3>
              <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto text-xs text-red-800">
                {validation.invalidRows.map((inv) => (
                  <li key={inv.rowNumber} className="leading-relaxed">
                    <span className="font-mono font-semibold">Row {inv.rowNumber}:</span>{' '}
                    {inv.errors.map((e) => `${e.field} (${e.message})`).join('; ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* First 5 preview rows */}
          {validation.previewRows.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold text-slate-700">
                Preview (first {validation.previewRows.length} rows)
              </h3>
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Village ID</th>
                      <th className="px-3 py-2 font-semibold">Village name</th>
                      <th className="px-3 py-2 font-semibold">District</th>
                      <th className="px-3 py-2 font-semibold">Month</th>
                      <th className="px-3 py-2 font-semibold">Source</th>
                      <th className="px-3 py-2 font-semibold text-right">Turbidity</th>
                      <th className="px-3 py-2 font-semibold text-right">Chlorine</th>
                      <th className="px-3 py-2 font-semibold text-right">E. coli</th>
                      <th className="px-3 py-2 font-semibold text-right">Cases</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validation.previewRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-slate-700">{row.village_id}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{row.village_name}</td>
                        <td className="px-3 py-2 text-slate-600">{row.district}</td>
                        <td className="px-3 py-2 font-mono text-slate-600">{row.observation_month}</td>
                        <td className="px-3 py-2 text-slate-600">{row.water_source_type}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {row.turbidity_ntu}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {row.residual_chlorine_mg_l}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {row.ecoli_mpn}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          {row.reported_cases_current_month}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Submit batch button */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">
              {validation.validRows.length > 0
                ? 'Valid rows will be submitted as a batch mock prediction.'
                : 'Fix validation errors before submitting.'}
            </span>
            <button
              type="button"
              disabled={processing || validation.validRows.length === 0}
              onClick={handleRunBatch}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
            >
              {processing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {processing
                  ? 'Processing batch...'
                  : `Run Batch Prediction (${validation.validRows.length} rows)`}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Batch Prediction Results */}
      {batchResult && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>Batch Prediction Results (Mock Demo Output)</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {batchResult.summary.high} high · {batchResult.summary.medium} medium ·{' '}
                {batchResult.summary.low} low · {batchResult.summary.insufficientHistory}{' '}
                insufficient history · {batchResult.alertsGenerated.length} mock alert
                {batchResult.alertsGenerated.length === 1 ? '' : 's'} generated
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadResults}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download results CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Village</th>
                  <th className="px-4 py-3 font-semibold">District</th>
                  <th className="px-4 py-3 font-semibold">Observation</th>
                  <th className="px-4 py-3 font-semibold">Next month</th>
                  <th className="px-4 py-3 font-semibold">Predicted risk</th>
                  <th className="px-4 py-3 font-semibold text-right">Predicted cases</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batchResult.results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{r.villageName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{r.villageId}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.district}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {formatMonthLabel(r.observationMonth)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {formatMonthLabel(r.forecastMonth)}
                    </td>
                    <td className="px-4 py-3">
                      {r.predictedRisk ? (
                        <RiskIndicator risk={r.predictedRisk} showSuffix={false} />
                      ) : (
                        <span className="text-amber-800 font-medium">Not generated</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                      {r.predictedCasesNextMonth ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.predictionStatus === 'insufficient_history' ? (
                        <span className="font-medium text-amber-800">
                          Insufficient historical data
                        </span>
                      ) : (
                        <span>Completed (mock)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
