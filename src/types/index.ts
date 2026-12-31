export type RiskLevel = 'Low' | 'Medium' | 'High';

export type UserRole = 'Administrator' | 'Health Officer' | 'Field Worker';

export type WaterSourceType =
  | 'Piped Supply'
  | 'Borewell'
  | 'Hand Pump'
  | 'Open Well'
  | 'Surface Tank';

export type AlertStatus = 'New' | 'Reviewed' | 'Resolved';

export type PredictionStatus =
  | 'completed_mock'
  | 'completed_live'
  | 'insufficient_history';

export type DataSourceMode = 'mock' | 'fastapi';

/**
 * Supabase-ready Auth / User Profile model.
 * In connected mode, FastAPI validates Supabase JWTs and enforces role permissions.
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  districtScope: string;
  isDemo: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  districtScope: string;
  districtScopes?: string[];
  isActive: boolean;
  createdAt: string; // ISO date
  source: 'Mock profile (demo)' | 'Database';
}

export interface VillageEntity {
  villageId: string;
  villageName: string;
  district: string;
  latitude: number;
  longitude: number;
  population: number;
  waterSourceType: WaterSourceType;
  isSynthetic: boolean;
}

export interface MonthlyObservation {
  id: string;
  villageId: string;
  villageName: string;
  district: string;
  latitude: number;
  longitude: number;
  observationMonth: string; // YYYY-MM
  population: number;
  waterSourceType: WaterSourceType;
  rainfallMm: number;
  temperatureC: number;
  humidityPct: number;
  sanitationCoveragePct: number;
  waterSupplyInterruptionHours: number;
  stagnantWaterSites: number;
  waterPh: number;
  turbidityNtu: number;
  tdsMgL: number;
  residualChlorineMgL: number;
  ecoliMpn: number;
  reportedCasesCurrentMonth: number;
  submittedByName?: string;
  submittedByEmail?: string;
  submittedByRole?: UserRole;
  submissionSource?: 'manual' | 'csv' | 'seed';
  createdAt?: string;
}

export interface UploadedFileRecord {
  id: string;
  filename: string;
  sizeBytes: number;
  uploadedByName: string;
  uploadedByEmail: string;
  uploadedByRole: UserRole;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  observationMonthRange: string;
  status: 'Processed (mock)' | 'Validation errors' | 'Processed';
  uploadedAt: string;
  isMock: boolean;
}

export interface RiskProbabilities {
  low: number;
  medium: number;
  high: number;
}

export interface FeatureContribution {
  feature: string;
  label: string;
  valueDisplay: string;
  contribution: number; // Positive increases risk score, negative decreases risk score
  direction: 'increases' | 'decreases';
  explanation: string;
}

export interface VillageRecord {
  id: string;
  villageId: string;
  villageName: string;
  district: string;
  latitude: number;
  longitude: number;
  observationMonth: string; // YYYY-MM
  population: number;
  waterSourceType: WaterSourceType;
  rainfallMm: number;
  temperatureC: number;
  humidityPct: number;
  sanitationCoveragePct: number;
  waterSupplyInterruptionHours: number;
  stagnantWaterSites: number;
  waterPh: number;
  turbidityNtu: number;
  tdsMgL: number;
  residualChlorineMgL: number;
  ecoliMpn: number;
  reportedCasesCurrentMonth: number;
  predictedCasesNextMonth: number;
  predictedRisk: RiskLevel;
  predictionConfidencePct: number;
  probabilities: RiskProbabilities;
  topFeatures: FeatureContribution[];
  dataScope: 'Synthetic sandbox';
  submittedByEmail?: string;
  submittedByName?: string;
  submittedByRole?: UserRole;
  submissionSource?: 'manual' | 'csv' | 'seed';
}

export interface PredictionInput {
  villageId: string;
  villageName: string;
  district: string;
  latitude: number;
  longitude: number;
  observationMonth: string;
  population: number;
  waterSourceType: WaterSourceType;
  rainfallMm: number;
  temperatureC: number;
  humidityPct: number;
  sanitationCoveragePct: number;
  waterSupplyInterruptionHours: number;
  stagnantWaterSites: number;
  waterPh: number;
  turbidityNtu: number;
  tdsMgL: number;
  residualChlorineMgL: number;
  ecoliMpn: number;
  reportedCasesCurrentMonth: number;
}

export interface PredictionOutput {
  id: string;
  villageId: string;
  villageName: string;
  district: string;
  latitude: number;
  longitude: number;
  observationMonth: string;
  forecastMonth: string;
  predictedRisk: RiskLevel | null;
  predictedCasesNextMonth: number | null;
  predictionConfidencePct: number | null;
  probabilities: RiskProbabilities | null;
  topFeatures: FeatureContribution[];
  predictionStatus: PredictionStatus;
  statusMessage: string;
  requiredHistoricalMonths?: number;
  availableHistoricalMonths?: number;
  submittedByName?: string;
  submittedByEmail?: string;
  submittedByRole?: UserRole;
  submissionSource?: 'manual' | 'csv' | 'seed';
  dataScope: 'Synthetic sandbox';
  isMockResult: boolean;
  generatedAt: string;
}

export interface CsvValidationRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface CsvInvalidRow {
  rowNumber: number;
  raw: Record<string, string>;
  errors: CsvValidationRowError[];
}

export interface CsvValidationResult {
  filename: string;
  fileSizeBytes: number;
  headers: string[];
  missingHeaders: string[];
  totalRows: number;
  validRows: PredictionInput[];
  invalidRows: CsvInvalidRow[];
  previewRows: Record<string, string>[];
}

export interface BatchPredictionResult {
  uploadedFile: UploadedFileRecord;
  results: PredictionOutput[];
  alertsGenerated: AlertItem[];
  summary: {
    total: number;
    high: number;
    medium: number;
    low: number;
    insufficientHistory: number;
  };
}

export interface ExplainabilityData {
  villageId: string;
  villageName: string;
  district: string;
  observationMonth: string;
  forecastMonth: string;
  predictedRisk: RiskLevel;
  predictedCasesNextMonth: number;
  predictionConfidencePct: number;
  baseRiskScore: number;
  probabilities: RiskProbabilities;
  contributions: FeatureContribution[];
  summary: string;
  isMockData: true;
}

export interface MonthlyHistoricalPoint {
  month: string; // YYYY-MM
  label: string; // e.g., Apr 2025
  reportedCases: number;
  rainfallMm: number;
  turbidityNtu: number;
  riskLevel: RiskLevel;
}

export interface ForecastSeries {
  villageId: string;
  villageName: string;
  district: string;
  historical: MonthlyHistoricalPoint[];
  nextMonthForecast: {
    month: string;
    label: string;
    predictedCases: number;
    predictedRisk: RiskLevel;
    confidencePct: number;
  };
  dataScope: 'Synthetic sandbox';
  isMockData: true;
}

export interface AlertItem {
  id: string;
  predictionId?: string;
  villageId: string;
  villageName: string;
  district: string;
  alertDate: string; // YYYY-MM-DD
  predictedRisk: Exclude<RiskLevel, 'Low'>;
  predictedCasesNextMonth: number;
  triggerSummary: string;
  recommendedActions: string[];
  status: AlertStatus;
  source: 'Mock alert (prototype)';
}

export interface MonthlyRiskTrend {
  month: string;
  label: string;
  low: number;
  medium: number;
  high: number;
  totalCases: number;
}

export interface DistrictRiskSummary {
  district: string;
  low: number;
  medium: number;
  high: number;
  totalVillages: number;
  predictedCases: number;
}

export interface WaterQualitySummary {
  metric: string;
  unit: string;
  average: number;
  safeReference: string;
  exceedingCount: number;
  totalCount: number;
}

export interface DashboardStats {
  observationMonth: string;
  forecastMonth: string;
  totalVillages: number;
  lowRiskCount: number;
  mediumRiskCount: number;
  highRiskCount: number;
  totalPredictedCasesNextMonth: number;
  monthlyTrends: MonthlyRiskTrend[];
  districtDistribution: DistrictRiskSummary[];
  waterQualitySummary: WaterQualitySummary[];
  recentAlerts: AlertItem[];
  adminSummary?: {
    totalUsers: number;
    activeUsers: number;
    uploadedFilesCount: number;
    predictionHistoryCount: number;
  };
}


/** Aggregated values from processed weekly model batches. */
export interface WeeklyDashboardVillage {
  village_id: string;
  village_name: string;
  district: string;
  latitude: number;
  longitude: number;
  predicted_risk: RiskLevel;
  probabilities: { low: number; medium: number; high: number };
  prediction_confidence_pct: number;
}

export interface WeeklyDashboardAlert {
  id: string;
  village_id: string;
  village_name: string;
  district: string;
  week_start: string;
  predicted_risk: Exclude<RiskLevel, 'Low'>;
  trigger_summary: string;
  recommended_actions: string[];
  status: AlertStatus;
}

export interface WeeklyDashboardStats {
  data_scope: 'Synthetic sandbox';
  latest_week: string | null;
  total_villages: number;
  predicted_villages: number;
  risk_counts: { low: number; medium: number; high: number };
  weekly_trends: { week_start: string; label: string; low: number; medium: number; high: number }[];
  district_distribution: { district: string; low: number; medium: number; high: number; total_villages: number }[];
  villages: WeeklyDashboardVillage[];
  recent_alerts: WeeklyDashboardAlert[];
}
