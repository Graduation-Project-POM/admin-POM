import { Box, Button, MenuItem, Paper, TextField, Typography } from "@mui/material";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { neutral, radius, shadow } from "../../../theme";
import type { FilterOptions, ReportFilters as Filters, ReportSection } from "../../../services/reportService";
import { SECTION_FILTERS, type FilterKey } from "./reportConfig";

interface Props {
  section: ReportSection;
  filters: Filters;
  options: FilterOptions | null;
  onChange: (next: Filters) => void;
  onReset: () => void;
}

const fieldSx = { "& .MuiOutlinedInput-root": { borderRadius: `${radius.md}px`, bgcolor: neutral[0] } };

export const ReportFilters = ({ section, filters, options, onChange, onReset }: Props) => {
  const { t } = useTranslation();
  const shown = new Set<FilterKey>(SECTION_FILTERS[section]);
  const active = (Object.keys(filters) as FilterKey[]).filter((k) => shown.has(k) && filters[k] !== undefined && filters[k] !== "").length;
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const all = <MenuItem value="">{t("reports.filters.all")}</MenuItem>;

  const select = (key: FilterKey, label: string, children: React.ReactNode, parse?: (v: string) => unknown) => shown.has(key) && (
    <TextField key={key} select size="small" label={label} value={String(filters[key] ?? "")} sx={fieldSx} fullWidth
      onChange={(e) => set({ [key]: e.target.value === "" ? undefined : parse ? parse(e.target.value) : e.target.value } as Partial<Filters>)}
      slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 320 } } } } } }}>
      {all}
      {children}
    </TextField>
  );
  const strings = (items: string[] = []) => items.map((v) => <MenuItem key={v} value={v}>{v}</MenuItem>);
  const named = (items: { id: number; name: string }[] = []) => items.map((v) => <MenuItem key={v.id} value={String(v.id)}>{v.name}</MenuItem>);

  return (
    <Paper elevation={0} className="no-print" component="section" aria-label={t("reports.filters.title")}
      sx={{ p: 2, borderRadius: `${radius["2xl"]}px`, border: `1px solid ${neutral[200]}`, boxShadow: shadow.xs }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
        <Typography sx={{ display: "flex", alignItems: "center", gap: 1, fontWeight: 700, fontSize: 14, color: neutral[800] }}>
          <SlidersHorizontal size={16} aria-hidden /> {t("reports.filters.title")}
          {active > 0 && <Box component="span" sx={{ fontSize: 12, color: neutral[500], fontWeight: 500 }}>({t("reports.filters.active", { count: active })})</Box>}
        </Typography>
        <Button size="small" startIcon={<RotateCcw size={14} />} onClick={onReset} disabled={active === 0} sx={{ textTransform: "none", fontWeight: 600 }}>
          {t("reports.filters.reset")}
        </Button>
      </Box>
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" } }}>
        {shown.has("from") && (
          <TextField size="small" type="date" label={t("reports.filters.from")} value={filters.from ?? ""} sx={fieldSx} fullWidth
            onChange={(e) => set({ from: e.target.value || undefined })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: filters.to || undefined } }} />
        )}
        {shown.has("to") && (
          <TextField size="small" type="date" label={t("reports.filters.to")} value={filters.to ?? ""} sx={fieldSx} fullWidth
            onChange={(e) => set({ to: e.target.value || undefined })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: filters.from || undefined } }} />
        )}
        {select("city", t("reports.filters.city"), strings(options?.cities))}
        {select("school", t("reports.filters.school"), strings(options?.schools))}
        {select("grade", t("reports.filters.grade"), strings(options?.grades))}
        {select("groupId", t("reports.filters.group"), named(options?.groups), Number)}
        {select("trainerId", t("reports.filters.trainer"), named(options?.trainers), Number)}
        {select("contestId", t("reports.filters.contest"), named(options?.contests), Number)}
        {select("accountStatus", t("reports.filters.accountStatus"),
          (["active", "inactive", "pending"] as const).map((s) => <MenuItem key={s} value={s}>{t(`reports.values.${s}`)}</MenuItem>))}
        {select("topic", t("reports.filters.topic"), strings(options?.topics))}
        {select("difficulty", t("reports.filters.difficulty"),
          ([[1, "easy"], [2, "medium"], [3, "hard"]] as const).map(([v, k]) => <MenuItem key={v} value={String(v)}>{t(`reports.values.${k}`)}</MenuItem>), Number)}
      </Box>
    </Paper>
  );
};
