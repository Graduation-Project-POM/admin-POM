import { Box, Chip, Paper, Skeleton, Tooltip, Typography } from "@mui/material";
import { Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { brand, neutral, radius, shadow } from "../../../theme";
import type { Kpi } from "../../../services/reportService";
import { useFormat } from "./useFormat";

const KpiCard = ({ kpi }: { kpi: Kpi }) => {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const label = t(`reports.kpi.${kpi.key}`, { defaultValue: kpi.key });
  const helpKey = `reports.kpiHelp.${kpi.key}`;
  const help = i18n.exists(helpKey) ? t(helpKey) : undefined;
  const unavailable = kpi.value == null;
  const value = unavailable
    ? "—"
    : kpi.unit === "percent" ? fmt.percent(kpi.value!)
    : kpi.unit === "hours" ? t("reports.hours", { value: fmt.number(kpi.value!) })
    : fmt.number(kpi.value!);

  return (
    <Paper elevation={0} className="report-card"
      sx={{ p: 2, height: "100%", borderRadius: `${radius.xl}px`, border: `1px solid ${neutral[200]}`, boxShadow: shadow.xs, breakInside: "avoid" }}>
      <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 600, color: neutral[600], lineHeight: 1.35 }}>{label}</Typography>
        {help && (
          <Tooltip title={help} arrow enterTouchDelay={0}>
            <Box component="span" tabIndex={0} role="img" aria-label={help} sx={{ color: neutral[400], display: "inline-flex", cursor: "help", flexShrink: 0 }}>
              <Info size={15} />
            </Box>
          </Tooltip>
        )}
      </Box>
      <Typography sx={{ mt: 0.75, fontSize: 26, fontWeight: 800, color: unavailable ? neutral[400] : neutral[900], lineHeight: 1.15 }}
        aria-label={unavailable ? `${label}: ${t("reports.unavailable")}` : undefined} title={unavailable ? t("reports.unavailable") : undefined}>
        {value}
      </Typography>
      <Chip size="small" label={t(`reports.basis.${kpi.basis}`)}
        sx={{ mt: 1, height: 20, fontSize: 11, fontWeight: 600, bgcolor: kpi.basis === "period" ? brand[50] : neutral[100], color: kpi.basis === "period" ? brand[600] : neutral[600] }} />
    </Paper>
  );
};

export const KpiGrid = ({ kpis }: { kpis: Kpi[] }) => (
  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "repeat(2, 1fr)", md: "repeat(3, 1fr)", lg: "repeat(4, 1fr)", xl: "repeat(5, 1fr)" } }}>
    {kpis.map((k) => <KpiCard key={k.key} kpi={k} />)}
  </Box>
);

export const KpiGridSkeleton = ({ count = 8 }: { count?: number }) => (
  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "repeat(2, 1fr)", md: "repeat(3, 1fr)", lg: "repeat(4, 1fr)", xl: "repeat(5, 1fr)" } }} aria-hidden>
    {Array.from({ length: count }).map((_, i) => <Skeleton key={i} variant="rounded" height={112} sx={{ borderRadius: `${radius.xl}px` }} />)}
  </Box>
);
