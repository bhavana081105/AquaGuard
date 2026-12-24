import { AlertTriangle, CheckCircle2, Database, Info, Server } from 'lucide-react';
import { API_CONFIG } from '../services/config';
import type { AlertStatus, RiskLevel } from '../types';

export const RISK_PALETTE: Record<
  RiskLevel,
  { hex: string; textClass: string; iconClass: string; barHex: string }
> = {
  Low: {
    hex: '#15803d',
    textClass: 'text-emerald-700',
    iconClass: 'text-emerald-600',
    barHex: '#16a34a',
  },
  Medium: {
    hex: '#b45309',
    textClass: 'text-amber-700',
    iconClass: 'text-amber-600',
    barHex: '#d97706',
  },
  High: {
    hex: '#b91c1c',
    textClass: 'text-red-700',
    iconClass: 'text-red-600',
    barHex: '#dc2626',
  },
};

export function RiskIndicator({
  risk,
  showSuffix = true,
  className = '',
}: {
  risk: RiskLevel;
  showSuffix?: boolean;
  className?: string;
}) {
  const palette = RISK_PALETTE[risk];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${palette.textClass} ${className}`}
    >
      {risk === 'High' && <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${palette.iconClass}`} />}
      {risk === 'Medium' && <Info className={`h-3.5 w-3.5 shrink-0 ${palette.iconClass}`} />}
      {risk === 'Low' && <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${palette.iconClass}`} />}
      <span>{showSuffix ? `${risk} risk` : risk}</span>
    </span>
  );
}

export function AlertStatusText({ status }: { status: AlertStatus }) {
  if (status === 'New') {
    return <span className="text-xs font-semibold text-red-700">New</span>;
  }
  if (status === 'Reviewed') {
    return <span className="text-xs font-semibold text-amber-700">Reviewed</span>;
  }
  return <span className="text-xs font-semibold text-emerald-700">Resolved</span>;
}

export function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return yyyyMm;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function DataSourceIndicator({ compact = false }: { compact?: boolean }) {
  const isMock = API_CONFIG.useMockApi;
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
        compact ? 'text-xs' : 'text-[13px]'
      } ${isMock ? 'text-amber-900' : 'text-teal-800'}`}
      title={isMock ? 'Using local mock API services' : `Connected to ${API_CONFIG.baseUrl}`}
    >
      {isMock ? (
        <Database className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
      ) : (
        <Server className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
      )}
      <span>{API_CONFIG.dataSourceLabel}</span>
    </span>
  );
}

export function ResearchDisclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`border-b border-amber-200 bg-amber-50/80 text-amber-950 ${
        compact ? 'px-4 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-[13px]'
      }`}
      role="note"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex items-center gap-2 font-medium">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>Research prototype using synthetic data. Not for real-world public health decisions.</span>
        </span>
        <DataSourceIndicator compact />
      </div>
    </div>
  );
}
