import axios from "axios";
import { api } from "./authService";

export type ReportSection =
  | "overview"
  | "students"
  | "trainers"
  | "groups"
  | "contests"
  | "problems"
  | "submissions"
  | "accounts";

export type Difficulty = 1 | 2 | 3;
export type AccountStatus = "active" | "inactive" | "pending";

/** Filters shared by every report (empty string / undefined = not applied). */
export interface ReportFilters {
  from?: string;
  to?: string;
  city?: string;
  school?: string;
  grade?: string;
  groupId?: number;
  trainerId?: number;
  contestId?: number;
  accountStatus?: AccountStatus | "";
  topic?: string;
  difficulty?: Difficulty | "";
}

export interface TableQuery {
  view?: string;
  search?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface ReportPeriod {
  fromUtc: string | null;
  toUtcExclusive: string | null;
  granularity: "day" | "month";
}

/** value null = the metric is unavailable (not the same as 0). basis: snapshot | period | lifetime. */
export interface Kpi {
  key: string;
  value: number | null;
  unit: "count" | "percent" | "hours";
  basis: "snapshot" | "period" | "lifetime";
}

export interface ChartPoint {
  key: string;
  value: number | null;
}
export interface ChartSeries {
  key: string;
  points: ChartPoint[];
}
export interface Chart {
  key: string;
  type: "donut" | "bar" | "line";
  unit: "count" | "percent";
  series: ChartSeries[];
}

export type Cell = string | number | boolean | null;
export interface ReportTableData {
  columns: string[];
  rows: Cell[][];
  total: number;
  page: number;
  pageSize: number;
}

export interface Report {
  section: ReportSection;
  view: string;
  period: ReportPeriod;
  generatedAtUtc: string;
  kpis: Kpi[];
  charts: Chart[];
  table: ReportTableData | null;
}

export interface FilterOption {
  id: number;
  name: string;
}
export interface FilterOptions {
  cities: string[];
  schools: string[];
  grades: string[];
  topics: string[];
  groups: FilterOption[];
  trainers: FilterOption[];
  contests: FilterOption[];
}

export type ExportFormat = "csv" | "xlsx" | "pdf";

export const buildFilterParams = (filters: ReportFilters, query?: Partial<TableQuery>): Record<string, string | number> => {
  const params: Record<string, string | number> = {};
  const set = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    params[key] = value as string | number;
  };
  (Object.keys(filters) as (keyof ReportFilters)[]).forEach((k) => set(k, filters[k]));
  if (query) {
    set("view", query.view);
    set("search", query.search?.trim());
    set("sortBy", query.sortBy);
    set("sortDir", query.sortDir);
    set("page", query.page);
    set("pageSize", query.pageSize);
  }
  return params;
};

export interface ExportRequest {
  format: ExportFormat;
  filter: Record<string, string | number>;
  columns: { key: string; label: string }[];
  values: Record<string, string>;
  title: string;
  periodLabel: string;
  /** One localised line per active filter, search term or view. */
  filters: string[];
  /** Localised names of indicators, charts, series and captions ("kpi.*", "charts.*", "ui.*", ...). */
  labels: Record<string, string>;
  rtl: boolean;
}

/** The error body of a failed blob download is a Blob; turn it back into JSON so the usual error helpers work. */
const unwrapBlobError = async (err: unknown) => {
  if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      err.response.data = JSON.parse(await err.response.data.text());
    } catch {
      /* keep the original body */
    }
  }
  return err;
};

export const reportService = {
  get: (section: ReportSection, params: Record<string, string | number>, signal?: AbortSignal) =>
    api.get<Report>(`/api/reports/${section}`, { params, signal }).then((r) => r.data),

  filterOptions: (signal?: AbortSignal) =>
    api.get<FilterOptions>("/api/reports/filter-options", { signal }).then((r) => r.data),

  export: async (section: ReportSection, body: ExportRequest): Promise<{ blob: Blob; fileName: string }> => {
    try {
      const response = await api.post<Blob>(`/api/reports/${section}/export`, body, { responseType: "blob" });
      const disposition = String(response.headers["content-disposition"] ?? "");
      const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      return { blob: response.data, fileName: match?.[1] ?? `report-${section}.${body.format}` };
    } catch (err) {
      throw await unwrapBlobError(err);
    }
  },
};
