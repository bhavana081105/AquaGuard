import type {
  AlertItem,
  AlertStatus,
  AuthUser,
  BatchPredictionResult,
  CsvValidationResult,
  DashboardStats,
  ExplainabilityData,
  ForecastSeries,
  PredictionInput,
  PredictionOutput,
  RiskLevel,
  UploadedFileRecord,
  UserProfile,
  UserRole,
  VillageRecord,
} from '../types';
import { API_CONFIG } from './config';
import { mockApiService } from './mockApi';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

/**
 * Future FastAPI backend HTTP client.
 * Configure VITE_API_BASE_URL (default: http://localhost:8000) and set
 * VITE_USE_MOCK_API=false once the external Python FastAPI + Supabase service is running.
 *
 * Authentication, authorization, ML inference, feature engineering (38 engineered features),
 * CSV persistence, and PostgreSQL read/write operations will be enforced by FastAPI + Supabase.
 * No Supabase service-role keys or database passwords exist in frontend code.
 */
async function httpRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_CONFIG.baseUrl.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const message = await response.text().catch(() => response.statusText);
    throw new Error(`API error (${response.status}): ${message}`);
  }

  return response.json() as Promise<T>;
}

export const fastApiService = {
  getDashboardStats(): Promise<DashboardStats> {
    return httpRequest<DashboardStats>('/api/dashboard/stats');
  },

  getVillageRecords(): Promise<VillageRecord[]> {
    return httpRequest<VillageRecord[]>('/api/villages/records');
  },

  getMapData(observationMonth?: string): Promise<VillageRecord[]> {
    const query = observationMonth
      ? `?observation_month=${encodeURIComponent(observationMonth)}`
      : '';
    return httpRequest<VillageRecord[]>(`/api/map/villages${query}`);
  },

  submitManualObservation(
    input: PredictionInput,
    _actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    return httpRequest<PredictionOutput>('/api/observations/submit', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  submitPrediction(
    input: PredictionInput,
    _actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    return httpRequest<PredictionOutput>('/api/predict', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  validateCsv(
    csvText: string,
    filename: string,
    fileSizeBytes: number
  ): Promise<CsvValidationResult> {
    return httpRequest<CsvValidationResult>('/api/uploads/csv/validate', {
      method: 'POST',
      body: JSON.stringify({ csv_text: csvText, filename, file_size_bytes: fileSizeBytes }),
    });
  },

  submitBatchPredictions(
    validRows: PredictionInput[],
    fileMeta: { filename: string; sizeBytes: number; totalRows: number; invalidRows: number },
    _actor?: AuthUser | null
  ): Promise<BatchPredictionResult> {
    return httpRequest<BatchPredictionResult>('/api/predict/batch', {
      method: 'POST',
      body: JSON.stringify({ rows: validRows, file_meta: fileMeta }),
    });
  },

  getPredictionHistory(filterEmail?: string): Promise<PredictionOutput[]> {
    const query = filterEmail ? `?submitted_by=${encodeURIComponent(filterEmail)}` : '';
    return httpRequest<PredictionOutput[]>(`/api/predictions/history${query}`);
  },

  getUploadedFiles(): Promise<UploadedFileRecord[]> {
    return httpRequest<UploadedFileRecord[]>('/api/uploads');
  },

  deleteUploadedFile(fileId: string): Promise<void> {
    return httpRequest<void>(`/api/uploads/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  },

  getPredictionExplanation(villageId?: string): Promise<ExplainabilityData> {
    const query = villageId ? `?village_id=${encodeURIComponent(villageId)}` : '';
    return httpRequest<ExplainabilityData>(`/api/explainability${query}`);
  },

  getForecasts(villageId?: string): Promise<{
    villages: { villageId: string; villageName: string; district: string; predictedRisk: RiskLevel }[];
    selected: ForecastSeries;
  }> {
    const query = villageId ? `?village_id=${encodeURIComponent(villageId)}` : '';
    return httpRequest(`/api/forecasts${query}`);
  },

  getAlerts(): Promise<AlertItem[]> {
    return httpRequest<AlertItem[]>('/api/alerts');
  },

  updateAlertStatus(alertId: string, status: AlertStatus): Promise<AlertItem> {
    return httpRequest<AlertItem>(`/api/alerts/${encodeURIComponent(alertId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  getUsers(): Promise<UserProfile[]> {
    return httpRequest<UserProfile[]>('/api/admin/users');
  },

  updateUserRole(userId: string, role: UserRole): Promise<UserProfile> {
    return httpRequest<UserProfile>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  toggleUserActive(userId: string): Promise<UserProfile> {
    return httpRequest<UserProfile>(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
    });
  },
};

/**
 * Typed auth service interface ready for future Supabase Auth integration.
 */
export const authServiceConfig = {
  provider: API_CONFIG.useMockApi ? 'Demo mock authentication' : 'Supabase Auth (via FastAPI)',
};

export const apiService = API_CONFIG.useMockApi ? mockApiService : fastApiService;

export interface WeeklyVillage {
  id: string;
  village_id: string;
  village_name: string;
  district: string;
  latitude: number;
  longitude: number;
  population: number;
  water_source_type: string;
  water_source_id: string;
  is_synthetic: boolean;
  data_scope: string;
}

export interface WeeklyBatchProgress {
  batch: { id: string; week_start: string; status: string } | null;
  completed_villages: number;
  expected_villages: number;
  missing_village_ids: string[];
  ready_for_prediction: boolean;
}

export interface WeeklyManualEntryPayload {
  week_start: string;
  village_id: string;
  rainfall_mm: number | null;
  temperature_c: number | null;
  humidity_percent: number | null;
  flood_flag: number;
  sanitation_coverage_percent: number | null;
  water_supply_interruption_days: number | null;
  stagnant_water_sites: number | null;
  turbidity_ntu: number | null;
  e_coli_cfu_100ml: number | null;
  residual_chlorine_mg_l: number | null;
  ph: number | null;
  tds_mg_l: number | null;
  diarrhoea_cases_reported: number | null;
  fever_cases_reported: number | null;
}

async function weeklyAuthenticatedRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Sign in with a connected Supabase account to use weekly manual entry.');
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('Your Supabase session has expired. Please sign in again.');
  }
  const response = await fetch(`${API_CONFIG.baseUrl.replace(/\/$/, '')}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    throw new Error(typeof detail === 'string' ? detail : detail?.message ?? `Weekly request failed (HTTP ${response.status}).`);
  }
  return response.json() as Promise<T>;
}


export const weeklyDashboardService = {
  getDashboard(): Promise<import('../types').WeeklyDashboardStats> {
    return weeklyAuthenticatedRequest('/weekly/dashboard');
  },
};


export const weeklyPageService = {
  getRecords: () => weeklyAuthenticatedRequest<{records: any[]; total: number; data_scope: string}>('/api/villages/records'),
  getHistory: () => weeklyAuthenticatedRequest<{predictions: any[]; total: number; data_scope: string}>('/api/predictions/history'),
  getAlerts: () => weeklyAuthenticatedRequest<{alerts: any[]; total: number; data_scope: string}>('/api/alerts'),
  updateAlert: (id: string, status: AlertStatus) => weeklyAuthenticatedRequest<any>(`/api/alerts/${encodeURIComponent(id)}`, {method:'PATCH', body:JSON.stringify({status})}),
  getForecastTrends: () => weeklyAuthenticatedRequest<import('../types').WeeklyDashboardStats>('/api/forecasts'),
  getBatches: () => weeklyAuthenticatedRequest<{batches: any[]; total: number; data_scope: string}>('/api/uploads'),
  getExplanations: (villageId?: string) => weeklyAuthenticatedRequest<{explanations: any[]; total: number; data_scope: string}>(`/api/explainability${villageId ? `?village_id=${encodeURIComponent(villageId)}` : ''}`),
};

export const weeklyManualService = {
  getVillages(): Promise<{ villages: WeeklyVillage[]; total_supported: number }> {
    return weeklyAuthenticatedRequest('/weekly/villages');
  },
  getProgress(weekStart: string): Promise<WeeklyBatchProgress> {
    return weeklyAuthenticatedRequest(`/weekly/batches/${encodeURIComponent(weekStart)}`);
  },
  saveEntry(payload: WeeklyManualEntryPayload): Promise<WeeklyBatchProgress & { message: string; batch_id: string }> {
    return weeklyAuthenticatedRequest('/weekly/manual-entry', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  runPrediction(batchId: string): Promise<WeeklyPredictionResponse> {
    return weeklyAuthenticatedRequest(`/weekly/batches/${encodeURIComponent(batchId)}/predict`, {
      method: 'POST',
    });
  },
};

export interface WeeklyPredictionResponse {
  status: string;
  message: string;
  predictions: {
    village_id: string;
    week_start: string;
    predicted_risk: 'Low' | 'Medium' | 'High';
    probability_low: number;
    probability_medium: number;
    probability_high: number;
    probability_sum: number;
  }[];
  explanations: {
    village_id: string;
    week_start: string;
    predicted_risk: string;
    explained_class: string;
    top_factors: {
      feature: string;
      shap_value: number;
      direction: string;
    }[];
  }[];
  persistence?: {
    enabled: boolean;
    saved: boolean;
    batch_id?: string;
    message: string;
  };
  metadata: {
    selected_model: string;
    schema_version?: string | null;
    history_latest_week: string;
    new_observation_start: string;
    new_observation_end: string;
    history_rows: number;
    new_observation_rows: number;
    prediction_rows: number;
    raw_feature_count: number;
    transformed_feature_count: number;
    class_names: string[];
    training_data_note?: string | null;
    warning: string;
  };
}

function formatInferenceErrorDetail(rawError: unknown): string {
  if (typeof rawError !== 'string') return '';
  const cleaned = rawError.trim();
  if (!cleaned) return '';

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const valueErrorLine = [...lines]
    .reverse()
    .find((line) => /^(ValueError|FileNotFoundError|RuntimeError):/.test(line));

  if (valueErrorLine) return valueErrorLine;

  const tail = lines.slice(-3).join(' ');
  return tail.length > 400 ? `${tail.slice(0, 400)}...` : tail;
}

export async function predictWeeklyCsv(
  file: File
): Promise<WeeklyPredictionResponse> {
  const baseUrl = API_CONFIG.baseUrl.replace(/\/$/, '');
  const endpoint = `${baseUrl}/predict`;
  const formData = new FormData();
  formData.append('file', file);

  let accessToken: string | null = null;
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new Error('Your Supabase session has expired. Please sign in again before submitting weekly data.');
    }
    accessToken = data.session.access_token;
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: formData,
    });
  } catch {
    throw new Error(
      `Unable to reach the prediction API at ${endpoint}. Make sure the FastAPI server is running and allows requests from this origin.`
    );
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.detail;

    if (typeof detail === 'string' && detail.trim()) {
      throw new Error(detail);
    }

    if (detail && typeof detail === 'object') {
      const message =
        typeof detail.message === 'string' && detail.message.trim()
          ? detail.message.trim()
          : 'Weekly prediction request failed.';
      const diagnostic = formatInferenceErrorDetail(detail.error);
      throw new Error(diagnostic ? `${message} ${diagnostic}` : message);
    }

    throw new Error(
      `Weekly prediction request failed (HTTP ${response.status}).`
    );
  }

  return response.json() as Promise<WeeklyPredictionResponse>;
}