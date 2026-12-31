import { useState } from 'react';
import { FileSpreadsheet, Keyboard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiService } from '../services/api';
import type { BatchPredictionResult, PredictionInput, PredictionOutput } from '../types';
import { ManualEntryForm } from '../components/prediction/ManualEntryForm';
import { CsvUploadTab } from '../components/prediction/CsvUploadTab';
import { PredictionResultCard } from '../components/prediction/PredictionResultCard';

export function DataSubmissionPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'manual' | 'csv'>('manual');
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [manualResult, setManualResult] = useState<PredictionOutput | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const handleManualSubmit = async (input: PredictionInput) => {
    setApiError(null);
    setSubmitting(true);
    try {
      const response = await apiService.submitManualObservation(input, user);
      setManualResult(response);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to submit observation to the service.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchComplete = (batch: BatchPredictionResult) => {
    setBatchNotice(
      `Processed ${batch.summary.total} valid rows from ${batch.uploadedFile.filename} in demo mode (${batch.alertsGenerated.length} mock alert${batch.alertsGenerated.length === 1 ? '' : 's'} created).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Data Submission &amp; Risk Prediction
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Enter a single observation in mock monthly mode or upload a weekly CSV file to run
            village-level risk predictions via the FastAPI ML service.
          </p>
        </div>

        {/* Two tabs */}
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Data submission mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            onClick={() => setActiveTab('manual')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'manual'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Manual Data Entry</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'csv'}
            onClick={() => setActiveTab('csv')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'csv'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV File Upload</span>
          </button>
        </div>
      </div>

      {batchNotice && activeTab === 'csv' && (
        <div
          role="status"
          className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900"
        >
          {batchNotice}
        </div>
      )}

      {activeTab === 'manual' ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <ManualEntryForm
              submitting={submitting}
              apiError={apiError}
              onSubmitObservation={handleManualSubmit}
              onResetResult={() => setManualResult(null)}
            />
          </div>
          <div className="flex flex-col xl:col-span-5">
            <PredictionResultCard result={manualResult} />
          </div>
        </div>
      ) : (
        <CsvUploadTab onBatchComplete={handleBatchComplete} />
      )}
    </div>
  );
}
