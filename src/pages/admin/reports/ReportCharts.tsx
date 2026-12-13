import { Box, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { brand, neutral, radius, shadow, statusTone } from "../../../theme";
import type { Chart } from "../../../services/reportService";
import { ENUM_VALUES } from "./reportConfig";
import { useFormat } from "./useFormat";

const SERIES_COLORS = [brand[500], statusTone.info.solid, statusTone.success.solid, statusTone.warning.solid, neutral[500]];

const KEY_COLORS: Record<string, string> = {
  active: statusTone.success.solid, graded: statusTone.success.solid, verified: statusTone.success.solid, easy: statusTone.success.solid,
  inactive: neutral[400], archived: neutral[400], ended: neutral[400], exempt: neutral[400], unverified: statusTone.warning.solid,
  pending: statusTone.warning.solid, upcoming: statusTone.warning.solid, medium: statusTone.warning.solid,
  running: statusTone.info.solid, bank: statusTone.info.solid, student: statusTone.info.solid,
  cancelled: statusTone.danger.solid, hard: statusTone.danger.solid, contest: brand[500], trainer: brand[500], admin: neutral[600],
};

const colorFor = (key: string, index: number) => KEY_COLORS[key] ?? SERIES_COLORS[index % SERIES_COLORS.length];

const useLabels = () => {
  const { t } = useTranslation();
  return {
    // In the grading chart "pending" means not yet graded; reports.values.pending is the account wording (awaiting approval).
    category: (key: string, chartKey?: string) =>
      chartKey === "gradingStatus" ? t(`reports.series.${key}`) : ENUM_VALUES.has(key) ? t(`reports.values.${key}`) : key,
    // Single-series charts name their series after the chart id, so fall back to the chart title before showing a raw key.
    series: (key: string) => t(`reports.series.${key}`, { defaultValue: t(`reports.charts.${key}`, { defaultValue: key }) }),
  };
};

const srOnly = {
  position: "absolute", width: 1, height: 1, p: 0, m: -1, overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0,
} as const;

interface Row { name: string; key: string; [series: string]: string | number | null }

const useRows = (chart: Chart): Row[] => {
  const fmt = useFormat();
  const labels = useLabels();
  const keys = chart.series[0]?.points.map((p) => p.key) ?? [];
  return keys.map((key, i) => {
    const row: Row = { key, name: fmt.isBucket(key) ? fmt.bucket(key) : labels.category(key) };
    chart.series.forEach((s) => { row[s.key] = s.points[i]?.value ?? null; });
    return row;
  });
};

const ChartTooltip = ({ active, payload, label, unit }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string }[]; label?: string; unit: string;
}) => {
  const fmt = useFormat();
  const labels = useLabels();
  const { t } = useTranslation();
  if (!active || !payload?.length) return null;
  return (
    <Paper elevation={0} sx={{ p: 1.25, border: `1px solid ${neutral[200]}`, borderRadius: `${radius.md}px`, boxShadow: shadow.md }}>
      {label && <Typography sx={{ fontWeight: 700, fontSize: 12, mb: 0.5 }}>{label}</Typography>}
      {payload.map((p) => (
        <Box key={String(p.dataKey ?? p.name)} sx={{ display: "flex", alignItems: "center", gap: 1, fontSize: 12 }}>
          <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: p.color }} />
          <span>{labels.series(String(p.dataKey ?? p.name))}:</span>
          <strong>{p.value == null ? t("reports.unavailable") : unit === "percent" ? fmt.percent(p.value) : fmt.number(p.value)}</strong>
        </Box>
      ))}
    </Paper>
  );
};

const DonutChart = ({ chart }: { chart: Chart }) => {
  const fmt = useFormat();
  const labels = useLabels();
  const { t } = useTranslation();
  const points = chart.series[0]?.points ?? [];
  const total = points.reduce((sum, p) => sum + (p.value ?? 0), 0);
  const data = points.map((p, i) => ({ key: p.key, name: labels.category(p.key, chart.key), value: p.value ?? 0, color: colorFor(p.key, i) }));
  const shown = data.filter((d) => d.value > 0);

  return (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, alignItems: "center", gap: 2 }}>
      <Box sx={{ position: "relative", width: 180, height: 180, flexShrink: 0 }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown.length ? shown : [{ key: "none", name: "", value: 1, color: neutral[100] }]} dataKey="value" nameKey="name"
              innerRadius={56} outerRadius={84} paddingAngle={shown.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
              {(shown.length ? shown : [{ key: "none", color: neutral[100] }]).map((d) => <Cell key={d.key} fill={d.color} />)}
            </Pie>
            {shown.length > 0 && <Tooltip content={<ChartTooltip unit="count" />} />}
          </PieChart>
        </ResponsiveContainer>
        <Box sx={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <Typography sx={{ fontWeight: 800, fontSize: 22, color: neutral[900], lineHeight: 1 }}>{fmt.number(total)}</Typography>
          <Typography sx={{ fontSize: 11, color: neutral[500] }}>{t("reports.total")}</Typography>
        </Box>
      </Box>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, flex: 1, minWidth: 0, width: "100%" }}>
        {data.map((d) => (
          <Box component="li" key={d.key} sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5, fontSize: 13 }}>
            <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: "3px", bgcolor: d.color, flexShrink: 0 }} />
            <Box sx={{ flex: 1, minWidth: 0, color: neutral[700] }}>{d.name}</Box>
            <strong>{fmt.number(d.value)}</strong>
            <Box sx={{ width: 48, textAlign: "end", color: neutral[500] }}>{total > 0 ? fmt.percent((100 * d.value) / total) : "—"}</Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
};

const BarsChart = ({ chart }: { chart: Chart }) => {
  const fmt = useFormat();
  const labels = useLabels();
  const rows = useRows(chart);
  const height = Math.max(180, rows.length * (chart.series.length > 1 ? 44 : 32) + 40);
  const tick = { fontSize: 12, fill: neutral[600] };
  return (
    <Box sx={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 4 }} barCategoryGap="22%">
          <CartesianGrid horizontal={false} stroke={neutral[100]} />
          <XAxis type="number" tick={tick} tickLine={false} axisLine={false} reversed={fmt.rtl} allowDecimals={false}
            tickFormatter={(v: number) => (chart.unit === "percent" ? `${v}%` : fmt.number(v))} />
          <YAxis type="category" dataKey="name" width={130} tick={fmt.rtl ? { ...tick, textAnchor: "end" } : tick} tickLine={false} axisLine={false} orientation={fmt.rtl ? "right" : "left"}
            tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)} interval={0} />
          <Tooltip content={<ChartTooltip unit={chart.unit} />} cursor={{ fill: neutral[50] }} />
          {chart.series.length > 1 && <Legend formatter={(v: string) => labels.series(v)} />}
          {chart.series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} fill={SERIES_COLORS[i % SERIES_COLORS.length]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </Box>
  );
};

const TrendChart = ({ chart }: { chart: Chart }) => {
  const fmt = useFormat();
  const labels = useLabels();
  const rows = useRows(chart);
  const tick = { fontSize: 12, fill: neutral[600] };
  return (
    <Box sx={{ height: 260 }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid vertical={false} stroke={neutral[100]} />
          <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: neutral[200] }} reversed={fmt.rtl} minTickGap={24} />
          <YAxis tick={fmt.rtl ? { ...tick, textAnchor: "end" } : tick} tickLine={false} axisLine={false} allowDecimals={false} width={56} orientation={fmt.rtl ? "right" : "left"}
            tickFormatter={(v: number) => fmt.number(v)} />
          <Tooltip content={<ChartTooltip unit={chart.unit} />} />
          {chart.series.length > 1 && <Legend formatter={(v: string) => labels.series(v)} />}
          {chart.series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={2}
              dot={rows.length <= 31} activeDot={{ r: 4 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
};

/** A chart in a card, with a visually hidden data table so the figures are available to screen readers. */
export const ChartCard = ({ chart }: { chart: Chart }) => {
  const { t } = useTranslation();
  const fmt = useFormat();
  const labels = useLabels();
  const title = t(`reports.charts.${chart.key}`, { defaultValue: chart.key });
  const empty = chart.series.every((s) => s.points.every((p) => !p.value));
  const keys = chart.series[0]?.points.map((p) => p.key) ?? [];

  return (
    <Paper elevation={0} className="report-card" role="figure" aria-label={title}
      sx={{ p: 2.5, height: "100%", borderRadius: `${radius["2xl"]}px`, border: `1px solid ${neutral[200]}`, boxShadow: shadow.xs, position: "relative", breakInside: "avoid" }}>
      <Typography component="h3" sx={{ fontWeight: 700, fontSize: 15, color: neutral[800], mb: 1.5 }}>{title}</Typography>
      {empty && chart.type !== "donut" ? (
        <Typography sx={{ py: 6, textAlign: "center", color: neutral[500], fontSize: 14 }}>{t("reports.noChartData")}</Typography>
      ) : chart.type === "donut" ? (
        <DonutChart chart={chart} />
      ) : chart.type === "bar" ? (
        <BarsChart chart={chart} />
      ) : (
        <TrendChart chart={chart} />
      )}
      <Box component="table" sx={srOnly}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t("reports.category")}</th>
            {chart.series.map((s) => <th key={s.key} scope="col">{labels.series(s.key)}</th>)}
          </tr>
        </thead>
        <tbody>
          {keys.map((k, i) => (
            <tr key={k}>
              <th scope="row">{fmt.isBucket(k) ? fmt.bucket(k) : labels.category(k, chart.key)}</th>
              {chart.series.map((s) => (
                <td key={s.key}>{s.points[i]?.value == null ? t("reports.unavailable") : s.points[i].value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </Box>
    </Paper>
  );
};
