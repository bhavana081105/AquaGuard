import { useState } from 'react';
import { FileSpreadsheet, Keyboard } from 'lucide-react';
import { ManualEntryForm } from '../components/prediction/ManualEntryForm';
import { CsvUploadTab } from '../components/prediction/CsvUploadTab';
import type { BatchPredictionResult } from '../types';

export function DataSubmissionPage() {
  const [activeTab, setActiveTab] = useState<'manual' | 'csv'>('manual');
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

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
            Submit weekly village observations individually or upload a complete weekly CSV for ML prediction.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1" role="tablist" aria-label="Data submission mode">
          <button type="button" role="tab" aria-selected={activeTab === 'manual'} onClick={() => setActiveTab('manual')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${activeTab === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" /><span>Weekly Manual Entry</span>
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'csv'} onClick={() => setActiveTab('csv')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${activeTab === 'csv' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /><span>Weekly CSV Upload</span>
          </button>
        </div>
      </div>

      {batchNotice && activeTab === 'csv' && (
        <div role="status" className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">{batchNotice}</div>
      )}

      {activeTab === 'manual'
        ? <ManualEntryForm />
        : <CsvUploadTab onBatchComplete={handleBatchComplete} />}
    </div>
  );
}
