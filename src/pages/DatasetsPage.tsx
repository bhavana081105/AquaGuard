import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { apiService } from '../services/api';
import type { UploadedFileRecord } from '../types';
import { formatFileSize } from '../utils/csvValidation';

export function DatasetsPage() {
  const [files, setFiles] = useState<UploadedFileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiService
      .getUploadedFiles()
      .then((list) => {
        if (active) setFiles(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDelete = async (fileId: string) => {
    setBusyId(fileId);
    try {
      await apiService.deleteUploadedFile(fileId);
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Uploaded Datasets
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Administrator view of uploaded CSV observation batches and validation counts (demo
            in-memory list).
          </p>
        </div>
        <Link
          to="/predict"
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Upload new CSV</span>
        </Link>
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="h-56 animate-pulse bg-white" />
        ) : files.length === 0 ? (
          <div className="p-12 text-center">
            <FileSpreadsheet className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-700">No uploaded CSV datasets in session</p>
            <Link
              to="/predict"
              className="mt-3 inline-block rounded-md border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Go to CSV File Upload
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Filename</th>
                  <th className="px-5 py-3">Uploaded by</th>
                  <th className="px-5 py-3">Months</th>
                  <th className="px-5 py-3 text-right">Rows (valid / invalid)</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{file.filename}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {file.id} · {formatFileSize(file.sizeBytes)}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <div className="font-medium text-slate-800">{file.uploadedByName}</div>
                      <div>{file.uploadedByRole}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      {file.observationMonthRange}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                      <span className="text-slate-900">{file.totalRows}</span>{' '}
                      <span className="text-slate-500">
                        ({file.validRows} / {file.invalidRows})
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-teal-800">{file.status}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === file.id}
                        onClick={() => handleDelete(file.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
