import { TELANGANA_DISTRICTS, WATER_SOURCE_TYPES } from '../data/syntheticData';
import type {
  CsvInvalidRow,
  CsvValidationResult,
  CsvValidationRowError,
  PredictionInput,
  PredictionOutput,
  WaterSourceType,
} from '../types';

export const REQUIRED_CSV_COLUMNS = [
  'village_id',
  'village_name',
  'district',
  'latitude',
  'longitude',
  'observation_month',
  'population',
  'water_source_type',
  'rainfall_mm',
  'temperature_c',
  'humidity_pct',
  'sanitation_coverage_pct',
  'water_supply_interruption_hours',
  'stagnant_water_sites',
  'water_ph',
  'turbidity_ntu',
  'tds_mg_l',
  'residual_chlorine_mg_l',
  'ecoli_mpn',
  'reported_cases_current_month',
] as const;

export function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values;
}

export function validatePredictionInput(input: PredictionInput): Partial<Record<keyof PredictionInput, string>> {
  const errors: Partial<Record<keyof PredictionInput, string>> = {};
  if (!input.villageId.trim()) errors.villageId = 'Village ID is required.';
  if (!input.villageName.trim()) errors.villageName = 'Village name is required.';
  if (!TELANGANA_DISTRICTS.includes(input.district as (typeof TELANGANA_DISTRICTS)[number])) {
    errors.district = `District must be one of: ${TELANGANA_DISTRICTS.join(', ')}.`;
  }
  if (!Number.isFinite(input.latitude) || input.latitude < 15.5 || input.latitude > 20.5) {
    errors.latitude = 'Latitude must be between 15.5 and 20.5 (°N).';
  }
  if (!Number.isFinite(input.longitude) || input.longitude < 77.0 || input.longitude > 82.0) {
    errors.longitude = 'Longitude must be between 77.0 and 82.0 (°E).';
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.observationMonth)) {
    errors.observationMonth = 'Observation month must use YYYY-MM format.';
  }
  if (!Number.isFinite(input.population) || input.population < 50 || input.population > 100000) {
    errors.population = 'Population must be between 50 and 100,000.';
  }
  if (!WATER_SOURCE_TYPES.includes(input.waterSourceType)) {
    errors.waterSourceType = `Water source must be one of: ${WATER_SOURCE_TYPES.join(', ')}.`;
  }
  if (!Number.isFinite(input.rainfallMm) || input.rainfallMm < 0 || input.rainfallMm > 1000) {
    errors.rainfallMm = 'Rainfall must be 0 – 1,000 mm.';
  }
  if (!Number.isFinite(input.temperatureC) || input.temperatureC < 5 || input.temperatureC > 50) {
    errors.temperatureC = 'Temperature must be 5 – 50 °C.';
  }
  if (!Number.isFinite(input.humidityPct) || input.humidityPct < 0 || input.humidityPct > 100) {
    errors.humidityPct = 'Humidity must be 0 – 100%.';
  }
  if (
    !Number.isFinite(input.sanitationCoveragePct) ||
    input.sanitationCoveragePct < 0 ||
    input.sanitationCoveragePct > 100
  ) {
    errors.sanitationCoveragePct = 'Sanitation coverage must be 0 – 100%.';
  }
  if (
    !Number.isFinite(input.waterSupplyInterruptionHours) ||
    input.waterSupplyInterruptionHours < 0 ||
    input.waterSupplyInterruptionHours > 744
  ) {
    errors.waterSupplyInterruptionHours = 'Supply interruption must be 0 – 744 hrs/month.';
  }
  if (
    !Number.isFinite(input.stagnantWaterSites) ||
    input.stagnantWaterSites < 0 ||
    input.stagnantWaterSites > 200
  ) {
    errors.stagnantWaterSites = 'Stagnant water sites must be 0 – 200.';
  }
  if (!Number.isFinite(input.waterPh) || input.waterPh < 0 || input.waterPh > 14) {
    errors.waterPh = 'pH must be between 0 and 14.';
  }
  if (!Number.isFinite(input.turbidityNtu) || input.turbidityNtu < 0 || input.turbidityNtu > 100) {
    errors.turbidityNtu = 'Turbidity must be 0 – 100 NTU.';
  }
  if (!Number.isFinite(input.tdsMgL) || input.tdsMgL < 0 || input.tdsMgL > 5000) {
    errors.tdsMgL = 'TDS must be 0 – 5,000 mg/L.';
  }
  if (
    !Number.isFinite(input.residualChlorineMgL) ||
    input.residualChlorineMgL < 0 ||
    input.residualChlorineMgL > 5
  ) {
    errors.residualChlorineMgL = 'Residual chlorine must be 0 – 5 mg/L.';
  }
  if (!Number.isFinite(input.ecoliMpn) || input.ecoliMpn < 0 || input.ecoliMpn > 1000) {
    errors.ecoliMpn = 'E. coli must be 0 – 1,000 MPN/100mL.';
  }
  if (
    !Number.isFinite(input.reportedCasesCurrentMonth) ||
    input.reportedCasesCurrentMonth < 0 ||
    input.reportedCasesCurrentMonth > 5000
  ) {
    errors.reportedCasesCurrentMonth = 'Reported cases must be 0 – 5,000.';
  }
  return errors;
}

function parseNumberStrict(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return Number.NaN;
  return Number(value.trim());
}

export function validateCsvContent(
  csvText: string,
  filename: string,
  fileSizeBytes: number
): CsvValidationResult {
  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n').filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return {
      filename,
      fileSizeBytes,
      headers: [],
      missingHeaders: [...REQUIRED_CSV_COLUMNS],
      totalRows: 0,
      validRows: [],
      invalidRows: [],
      previewRows: [],
    };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const missingHeaders = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));

  const previewRows: Record<string, string>[] = [];
  const validRows: PredictionInput[] = [];
  const invalidRows: CsvInvalidRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const rowNumber = i + 1; // 1-indexed matching spreadsheet row numbers
    const cells = parseCsvLine(lines[i]);
    const raw: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      raw[h] = cells[colIdx] ?? '';
    });

    if (previewRows.length < 5) {
      previewRows.push(raw);
    }

    if (missingHeaders.length > 0) {
      invalidRows.push({
        rowNumber,
        raw,
        errors: [
          {
            rowNumber,
            field: 'headers',
            message: `Missing required CSV columns: ${missingHeaders.join(', ')}`,
          },
        ],
      });
      continue;
    }

    const candidate: PredictionInput = {
      villageId: raw.village_id ?? '',
      villageName: raw.village_name ?? '',
      district: raw.district ?? '',
      latitude: parseNumberStrict(raw.latitude),
      longitude: parseNumberStrict(raw.longitude),
      observationMonth: raw.observation_month ?? '',
      population: parseNumberStrict(raw.population),
      waterSourceType: (raw.water_source_type ?? '') as WaterSourceType,
      rainfallMm: parseNumberStrict(raw.rainfall_mm),
      temperatureC: parseNumberStrict(raw.temperature_c),
      humidityPct: parseNumberStrict(raw.humidity_pct),
      sanitationCoveragePct: parseNumberStrict(raw.sanitation_coverage_pct),
      waterSupplyInterruptionHours: parseNumberStrict(raw.water_supply_interruption_hours),
      stagnantWaterSites: parseNumberStrict(raw.stagnant_water_sites),
      waterPh: parseNumberStrict(raw.water_ph),
      turbidityNtu: parseNumberStrict(raw.turbidity_ntu),
      tdsMgL: parseNumberStrict(raw.tds_mg_l),
      residualChlorineMgL: parseNumberStrict(raw.residual_chlorine_mg_l),
      ecoliMpn: parseNumberStrict(raw.ecoli_mpn),
      reportedCasesCurrentMonth: parseNumberStrict(raw.reported_cases_current_month),
    };

    const fieldErrors = validatePredictionInput(candidate);
    const errorEntries: CsvValidationRowError[] = Object.entries(fieldErrors).map(
      ([field, message]) => ({
        rowNumber,
        field,
        message: message ?? 'Invalid value',
      })
    );

    if (errorEntries.length > 0) {
      invalidRows.push({ rowNumber, raw, errors: errorEntries });
    } else {
      validRows.push(candidate);
    }
  }

  return {
    filename,
    fileSizeBytes,
    headers,
    missingHeaders,
    totalRows: Math.max(0, lines.length - 1),
    validRows,
    invalidRows,
    previewRows,
  };
}

export function buildSampleCsvTemplate(): string {
  const header = REQUIRED_CSV_COLUMNS.join(',');
  // Includes historical months + current month for synthetic villages, plus one brand-new village
  // with only a single month to demonstrate the insufficient-history guard cleanly.
  const rows = [
    'TG-SYN-005,Fictional_Village_005,Khammam,17.2473,80.1514,2026-01,4650,Surface Tank,12,27.8,52,42,10,4,6.8,3.6,640,0.22,4,14',
    'TG-SYN-005,Fictional_Village_005,Khammam,17.2473,80.1514,2026-02,4650,Surface Tank,24,29.4,61,42,18,7,6.4,5.9,710,0.12,11,21',
    'TG-SYN-005,Fictional_Village_005,Khammam,17.2473,80.1514,2026-03,4650,Surface Tank,228,32.6,83,42,28,12,6.0,9.2,780,0.05,22,29',
    'TG-SYN-008,Fictional_Village_008,Khammam,17.7104,80.8931,2026-02,2540,Open Well,48,30.1,63,56,11,4,6.9,3.8,560,0.24,3,9',
    'TG-SYN-008,Fictional_Village_008,Khammam,17.7104,80.8931,2026-03,2540,Open Well,144,31.5,74,56,16,7,6.6,5.4,615,0.17,7,14',
    'TG-SYN-003,Fictional_Village_003,Adilabad,19.2186,78.6512,2026-03,4120,Piped Supply,62,29.5,58,86,3,1,7.2,1.4,310,0.52,0,3',
    'TG-NEW-901,Fictional_New_Village_901,Warangal,17.9123,79.6451,2026-03,2900,Borewell,85,30.7,64,65,8,3,7.1,2.8,440,0.31,2,6',
  ];
  return [header, ...rows].join('\n');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPredictionResultsCsv(results: PredictionOutput[]): string {
  const headers = [
    'prediction_id',
    'village_id',
    'village_name',
    'district',
    'observation_month',
    'forecast_month',
    'prediction_status',
    'predicted_risk',
    'predicted_cases_next_month',
    'confidence_pct',
    'prob_low',
    'prob_medium',
    'prob_high',
    'data_scope',
    'status_message',
  ];

  const rows = results.map((r) =>
    [
      r.id,
      r.villageId,
      r.villageName,
      r.district,
      r.observationMonth,
      r.forecastMonth,
      r.predictionStatus,
      r.predictedRisk ?? '',
      r.predictedCasesNextMonth ?? '',
      r.predictionConfidencePct ?? '',
      r.probabilities?.low ?? '',
      r.probabilities?.medium ?? '',
      r.probabilities?.high ?? '',
      r.dataScope,
      r.statusMessage,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
