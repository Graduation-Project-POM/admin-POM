import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Box, Button, Collapse, InputAdornment, Skeleton, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import { BarChart3, ChevronDown, ChevronUp, Info, RefreshCw, Search, SearchX } from "lucide-react";
import axios from "axios";
import { EmptyState, ErrorState } from "../../../components/common/states";
import { PageHeader } from "../../../components/common/shell";
import { neutral, radius } from "../../../theme";
import {
  buildFilterParams, reportService, type ExportFormat, type FilterOptions, type Report, type ReportFilters as Filters,
  type ReportSection, type TableQuery,
} from "../../../services/reportService";
import { ChartCard } from "./ReportCharts";
import { ExportMenu } from "./ExportMenu";
import { KpiGrid, KpiGridSkeleton } from "./KpiGrid";
import { ReportFilters } from "./ReportFilters";
import { ReportTable, ReportTableSkeleton } from "./ReportTable";
import { DEFAULT_FILTERS, SEARCHABLE, SECTIONS, SECTION_FILTERS, SECTION_VIEWS } from "./reportConfig";
import { exportLabels } from "./exportLabels";
import { notify } from "../../../components/common/notifications";
import { useFormat } from "./useFormat";
import "./reports.css";

const DEFAULT_QUERY: TableQuery = { page: 1, pageSize: 25 };

const ReportsPage = () => {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab") as ReportSection | null;
  const section: ReportSection = requested && SECTIONS.includes(requested) ? requested : "overview";

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [query, setQuery] = useState<TableQuery>(DEFAULT_QUERY);
  const [searchInput, setSearchInput] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportRunning = useRef(false); // state updates lag a double click; this does not
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [reload, setReload] = useState(0);
  // The URL updates asynchronously, and MUI ignores a click on the tab it believes is already selected. Without this, clicking
  // B then A quickly drops the click on A (A is still the rendered tab while B's navigation is pending). The tab the user
  // clicked last is therefore shown at once and released when the URL catches up.
  const [pendingTab, setPendingTab] = useState<ReportSection | null>(null);

  if (pendingTab === section) setPendingTab(null); // URL caught up (state adjusted during render, see React docs)
  const shownTab = pendingTab ?? section;

  const views = SECTION_VIEWS[section];
  const view = query.view ?? views?.[0];

  // Filter drop-down values (admin-only endpoint).
  useEffect(() => {
    const controller = new AbortController();
    reportService
      .filterOptions(controller.signal)
      .then(setOptions)
      .catch((err) => {
        setOptions(null);
        // Cancelled on leaving the page: notify ignores that.
        notify.apiError(err, t("reports.filterOptionsFailed"));
      });
    return () => controller.abort();
  }, [t]);

  // Debounced search.
  useEffect(() => {
    const id = window.setTimeout(() => setQuery((q) => (q.search === (searchInput.trim() || undefined) ? q : { ...q, search: searchInput.trim() || undefined, page: 1 })), 400);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const requestParams = useMemo(
    () => buildFilterParams(filters, { ...query, view: query.view ?? views?.[0] }),
    [filters, query, views],
  );

  // Only the filters this section honours are sent, so a stale filter from another tab cannot skew it.
  const sectionParams = useMemo(() => {
    const allowed = new Set<string>([...SECTION_FILTERS[section], "view", "search", "sortBy", "sortDir", "page", "pageSize"]);
    return Object.fromEntries(Object.entries(requestParams).filter(([k]) => allowed.has(k)));
  }, [requestParams, section]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reportService
      .get(section, sectionParams, controller.signal)
      .then(setReport)
      .catch((err) => {
        if (axios.isCancel(err) || controller.signal.aborted) return;
        setError(t("reports.loadFailed"));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [section, sectionParams, reload, t]);

  const changeTab = (_: unknown, next: ReportSection) => {
    setPendingTab(next);
    setQuery(DEFAULT_QUERY);
    setSearchInput("");
    setReport(null);
    setParams({ tab: next }, { replace: true });
  };

  const changeFilters = (next: Filters) => { setFilters(next); setQuery((q) => ({ ...q, page: 1 })); };
  const resetFilters = () => changeFilters(DEFAULT_FILTERS);

  const onSort = (serverKey: string) =>
    setQuery((q) => ({ ...q, sortBy: serverKey, sortDir: q.sortBy === serverKey && q.sortDir === "asc" ? "desc" : "asc", page: 1 }));

  const periodLabel = useMemo(() => {
    const { from, to } = filters;
    if (!SECTION_FILTERS[section].includes("from")) return t("reports.period.allTime");
    if (from && to) return t("reports.period.range", { from: fmt.date(from), to: fmt.date(to) });
    if (from) return t("reports.period.since", { from: fmt.date(from) });
    if (to) return t("reports.period.until", { to: fmt.date(to) });
    return t("reports.period.allTime");
  }, [filters, section, fmt, t]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    const name = (list: { id: number; name: string }[] | undefined, id?: number) => list?.find((x) => x.id === id)?.name ?? String(id);
    const allowed = new Set(SECTION_FILTERS[section]);
    if (allowed.has("city") && filters.city) parts.push(`${t("reports.filters.city")}: ${filters.city}`);
    if (allowed.has("school") && filters.school) parts.push(`${t("reports.filters.school")}: ${filters.school}`);
    if (allowed.has("grade") && filters.grade) parts.push(`${t("reports.filters.grade")}: ${filters.grade}`);
    if (allowed.has("groupId") && filters.groupId) parts.push(`${t("reports.filters.group")}: ${name(options?.groups, filters.groupId)}`);
    if (allowed.has("trainerId") && filters.trainerId) parts.push(`${t("reports.filters.trainer")}: ${name(options?.trainers, filters.trainerId)}`);
    if (allowed.has("contestId") && filters.contestId) parts.push(`${t("reports.filters.contest")}: ${name(options?.contests, filters.contestId)}`);
    if (allowed.has("accountStatus") && filters.accountStatus) parts.push(`${t("reports.filters.accountStatus")}: ${t(`reports.values.${filters.accountStatus}`)}`);
    if (allowed.has("topic") && filters.topic) parts.push(`${t("reports.filters.topic")}: ${filters.topic}`);
    if (allowed.has("difficulty") && filters.difficulty) parts.push(`${t("reports.filters.difficulty")}: ${t(`reports.values.${["", "easy", "medium", "hard"][Number(filters.difficulty)]}`)}`);
    return parts;
  }, [filters, options, section, t]);

  const onExport = useCallback(async (format: ExportFormat) => {
    if (report?.section !== section || exportRunning.current) return;
    exportRunning.current = true;
    setExporting(true);
    try {
      const values = t("reports.values", { returnObjects: true }) as Record<string, string>;
      const { blob, fileName } = await reportService.export(section, {
        format,
        // The same filters, view, search and sort as on screen, but no paging: the server exports the full dataset.
        filter: buildFilterParams(
          Object.fromEntries(Object.entries(filters).filter(([k]) => SECTION_FILTERS[section].includes(k as keyof Filters))) as Filters,
          { view, search: query.search, sortBy: query.sortBy, sortDir: query.sortDir },
        ),
        columns: report.table?.columns.map((key) => ({ key, label: t(`reports.columns.${key}`, { defaultValue: key }) })) ?? [],
        values: typeof values === "object" ? values : {},
        title: `${t("reports.title")} — ${t(`reports.tabs.${section}`)}`,
        periodLabel,
        filters: [
          ...activeFilterSummary,
          ...(views && view ? [`${t("reports.view")}: ${t(`reports.views.${section}.${view}`)}`] : []),
          ...(query.search ? [`${t("reports.searchTerm")}: ${query.search}`] : []),
        ],
        labels: exportLabels(t),
        rtl: fmt.rtl,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify.success(t("reports.export.done"));
    } catch (err) {
      // Show localised text only: the server's own messages are English and may carry technical detail.
      const code = axios.isAxiosError(err) ? (err.response?.data as { code?: string } | undefined)?.code : undefined;
      if (axios.isAxiosError(err) && !err.response) notify.apiError(err, t("reports.export.failed")); // offline / server down
      else notify.error(t(`reports.export.${code === "EXPORT_TOO_LARGE" ? "tooLarge" : code === "PDF_TOO_LARGE" ? "pdfTooLarge" : "failed"}`));
    } finally {
      exportRunning.current = false;
      setExporting(false);
    }
  }, [report, section, filters, view, views, query, t, periodLabel, activeFilterSummary, fmt.rtl]);

  // Keep showing the previous data of THIS tab while a refetch is in flight; never another tab's data.
  const stale = report && report.section === section ? report : null;
  const initialLoading = loading && !stale;
  const definitions = t(`reports.definitions.${section}`, { returnObjects: true, defaultValue: [] }) as unknown;
  const definitionList = Array.isArray(definitions) ? (definitions as string[]) : [];

  return (
    <Box id="report-print-root" sx={{ pb: 4, maxWidth: 1500, mx: "auto" }}>
      <PageHeader
        title={t("reports.title")}
        subtitle={t("reports.subtitle")}
        actions={
          <Box className="no-print" sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="text" startIcon={<RefreshCw size={15} />} onClick={() => setReload((n) => n + 1)} disabled={loading}
              sx={{ textTransform: "none", fontWeight: 600 }}>{t("reports.refresh")}</Button>
            <ExportMenu canExport={report?.section === section && !loading && !error} busy={exporting} onExport={onExport} onPrint={() => window.print()} />
          </Box>
        }
      />

      <Tabs value={shownTab} onChange={changeTab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile className="no-print"
        aria-label={t("reports.title")} sx={{ borderBottom: `1px solid ${neutral[200]}`, mb: 2.5 }}>
        {SECTIONS.map((s) => <Tab key={s} value={s} label={t(`reports.tabs.${s}`)} sx={{ textTransform: "none", fontWeight: 600 }} />)}
      </Tabs>

      <ReportFilters section={section} filters={filters} options={options} onChange={changeFilters} onReset={resetFilters} />

      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", my: 2, color: neutral[600], fontSize: 13 }}>
        <Info size={15} aria-hidden />
        <span><strong>{t("reports.period.label")}:</strong> {periodLabel}</span>
        <span aria-hidden>•</span>
        <span>{t(`reports.dateBasis.${section}`)}</span>
        <span aria-hidden>•</span>
        <span>{t("reports.utcNote")}</span>
      </Box>
      <Box className="print-only" sx={{ display: "none", mb: 1.5, fontSize: 12 }}>
        <strong>{t(`reports.tabs.${section}`)}</strong>
        {activeFilterSummary.length > 0 && <div>{activeFilterSummary.join(" | ")}</div>}
        {stale && <div>{t("reports.generatedAt", { value: fmt.dateTime(stale.generatedAtUtc) })}</div>}
        {stale?.table && (
          <div><strong>{t("reports.export.printScope", { shown: fmt.number(stale.table.rows.length), total: fmt.number(stale.table.total), page: fmt.number(stale.table.page) })}</strong></div>
        )}
      </Box>


      {error && !stale ? (
        <ErrorState message={error} action={<Button color="inherit" size="small" startIcon={<RefreshCw size={14} />} onClick={() => setReload((n) => n + 1)}>{t("reports.retry")}</Button>} />
      ) : initialLoading ? (
        <Box sx={{ display: "grid", gap: 2.5 }} role="status" aria-busy="true" aria-label={t("common.loading")}>
          <KpiGridSkeleton />
          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "repeat(2, 1fr)" } }}>
            <Skeleton variant="rounded" height={260} sx={{ borderRadius: `${radius["2xl"]}px` }} />
            <Skeleton variant="rounded" height={260} sx={{ borderRadius: `${radius["2xl"]}px` }} />
          </Box>
          {section !== "overview" && <ReportTableSkeleton />}
        </Box>
      ) : stale ? (
        <Box sx={{ display: "grid", gap: 2.5, opacity: loading ? 0.55 : 1, transition: "opacity .15s", pointerEvents: loading ? "none" : "auto" }} aria-busy={loading}>
          {error && <ErrorState message={error} action={<Button color="inherit" size="small" onClick={() => setReload((n) => n + 1)}>{t("reports.retry")}</Button>} />}
          <KpiGrid kpis={stale.kpis} />
          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" } }}>
            {stale.charts.map((c) => (
              <Box key={c.key} sx={{ gridColumn: { lg: c.type === "line" ? "1 / -1" : "auto" }, minWidth: 0 }}><ChartCard chart={c} /></Box>
            ))}
          </Box>

          {stale.table && (
            <Box sx={{ display: "grid", gap: 1.5 }}>
              <Box className="no-print" sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5, flexWrap: "wrap" }}>
                <Typography component="h2" sx={{ fontWeight: 700, fontSize: 16, color: neutral[800] }}>{t(`reports.tableTitle.${section}`, { defaultValue: t(`reports.tabs.${section}`) })}</Typography>
                <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
                  {views && (
                    <ToggleButtonGroup exclusive size="small" value={view} aria-label={t("reports.view")}
                      onChange={(_, v: string | null) => v && setQuery((q) => ({ ...q, view: v, page: 1, sortBy: undefined, sortDir: undefined }))}>
                      {views.map((v) => <ToggleButton key={v} value={v} sx={{ textTransform: "none", px: 1.5 }}>{t(`reports.views.${section}.${v}`)}</ToggleButton>)}
                    </ToggleButtonGroup>
                  )}
                  {SEARCHABLE.includes(section) && (
                    <TextField size="small" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder={t("reports.search")}
                      slotProps={{ htmlInput: { "aria-label": t("reports.search"), maxLength: 100 }, input: { startAdornment: <InputAdornment position="start"><Search size={15} /></InputAdornment> } }}
                      sx={{ minWidth: { xs: "100%", sm: 240 }, "& .MuiOutlinedInput-root": { borderRadius: `${radius.md}px`, bgcolor: neutral[0] } }} />
                  )}
                </Box>
              </Box>
              {stale.table.total === 0 ? (
                <EmptyState icon={<SearchX size={24} />} title={t("reports.empty.title")} description={t("reports.empty.description")}
                  action={<Button onClick={resetFilters} sx={{ textTransform: "none", fontWeight: 600 }}>{t("reports.filters.reset")}</Button>} />
              ) : (
                <ReportTable section={section} view={stale.view} table={stale.table} sortBy={query.sortBy} sortDir={query.sortDir} onSort={onSort}
                  onPage={(page) => setQuery((q) => ({ ...q, page }))} onPageSize={(pageSize) => setQuery((q) => ({ ...q, pageSize, page: 1 }))} />
              )}
            </Box>
          )}

          {definitionList.length > 0 && (
            <Box className="no-print" sx={{ border: `1px solid ${neutral[200]}`, borderRadius: `${radius.xl}px`, bgcolor: neutral[0] }}>
              <Button fullWidth onClick={() => setShowDefinitions((v) => !v)} aria-expanded={showDefinitions}
                startIcon={<BarChart3 size={16} />} endIcon={showDefinitions ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                sx={{ justifyContent: "space-between", textTransform: "none", fontWeight: 700, color: neutral[800], px: 2, py: 1.25 }}>
                {t("reports.definitions.title")}
              </Button>
              <Collapse in={showDefinitions}>
                <Box component="ul" sx={{ m: 0, px: 4, pb: 2, color: neutral[700], fontSize: 13.5, lineHeight: 1.7 }}>
                  {definitionList.map((d) => <li key={d}>{d}</li>)}
                </Box>
              </Collapse>
            </Box>
          )}
        </Box>
      ) : null}
    </Box>
  );
};

export default ReportsPage;
