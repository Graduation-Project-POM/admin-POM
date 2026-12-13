import { Box, Link as MuiLink, Paper, Skeleton, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { neutral, radius, shadow } from "../../../theme";
import type { Cell, ReportSection, ReportTableData } from "../../../services/reportService";
import {
  DATE_COLUMNS, DATE_TIME_COLUMNS, ENUM_COLUMNS, HIDDEN_COLUMNS, PAGE_SIZES, PERCENT_COLUMNS, PROFILE_LINK, sortKeysFor,
} from "./reportConfig";
import { useFormat } from "./useFormat";

interface Props {
  section: ReportSection;
  view: string;
  table: ReportTableData;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  onSort: (serverKey: string) => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}

export const ReportTable = ({ section, view, table, sortBy, sortDir, onSort, onPage, onPageSize }: Props) => {
  const { t } = useTranslation();
  const fmt = useFormat();
  const sortKeys = sortKeysFor(section, view);
  const idIndex = table.columns.indexOf("id");
  const link = PROFILE_LINK[section];

  const render = (column: string, value: Cell): React.ReactNode => {
    if (column === "rank") return value == null ? <Box component="span" sx={{ color: neutral[400] }}>{t("reports.notRanked")}</Box> : `#${fmt.number(Number(value))}`;
    if (value === null || value === undefined || value === "") {
      return <Box component="span" sx={{ color: neutral[400] }} title={t("reports.unavailable")}>—</Box>;
    }
    if (DATE_TIME_COLUMNS.has(column)) return fmt.dateTime(String(value));
    if (DATE_COLUMNS.has(column)) return fmt.date(String(value));
    if (PERCENT_COLUMNS.has(column)) return fmt.percent(Number(value));
    if (column === "avgTurnaroundHours") return t("reports.hours", { value: fmt.number(Number(value)) });
    if (ENUM_COLUMNS.has(column)) return t(`reports.values.${String(value)}`, { defaultValue: String(value) });
    // Years and identifiers are numbers but not quantities: no thousands separator ("2,026").
    if (column === "joinYear" || column === "familyId") return String(value);
    if (typeof value === "number") return fmt.number(value);
    return String(value);
  };

  const numeric = (column: string, sample: Cell) => typeof sample === "number" && column !== "id" && !DATE_COLUMNS.has(column);
  const visible = table.columns.map((c, i) => ({ c, i })).filter(({ c }) => !HIDDEN_COLUMNS.has(c));

  return (
    <Paper elevation={0} className="report-card" sx={{ borderRadius: `${radius["2xl"]}px`, border: `1px solid ${neutral[200]}`, boxShadow: shadow.xs, overflow: "hidden" }}>
      <TableContainer sx={{ maxHeight: { xs: "none", md: 560 } }}>
        <Table size="small" stickyHeader aria-label={t(`reports.tabs.${section}`)}>
          <TableHead>
            <TableRow>
              {visible.map(({ c, i }) => {
                const key = sortKeys[c];
                const sample = table.rows.find((r) => r[i] != null)?.[i] ?? null;
                return (
                  <TableCell key={c} align={numeric(c, sample) ? "right" : "left"} sortDirection={key && sortBy === key ? sortDir : false}
                    sx={{ fontWeight: 700, color: neutral[700], bgcolor: neutral[50], whiteSpace: "nowrap", fontSize: 12.5 }}>
                    {key ? (
                      <TableSortLabel active={sortBy === key} direction={sortBy === key ? sortDir : "asc"} onClick={() => onSort(key)}>
                        {t(`reports.columns.${c}`, { defaultValue: c })}
                      </TableSortLabel>
                    ) : t(`reports.columns.${c}`, { defaultValue: c })}
                  </TableCell>
                );
              })}
            </TableRow>
          </TableHead>
          <TableBody>
            {table.rows.map((row, r) => (
              <TableRow key={idIndex >= 0 ? String(row[idIndex]) : r} hover>
                {visible.map(({ c, i }) => (
                  <TableCell key={c} align={numeric(c, row[i]) ? "right" : "left"} sx={{ fontSize: 13, color: neutral[800], maxWidth: 280, minWidth: c === "title" || c === "name" || c === "fullName" ? 170 : undefined, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: c === "title" || c === "name" || c === "fullName" ? "normal" : "nowrap", wordBreak: "break-word" }}>
                    {link && c === "fullName" && idIndex >= 0 ? (
                      <MuiLink component={Link} to={`/profile/${link}/${row[idIndex]}`} underline="hover" sx={{ fontWeight: 600 }}>{String(row[i])}</MuiLink>
                    ) : render(c, row[i])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination component="div" className="no-print" count={table.total} page={Math.max(0, table.page - 1)} rowsPerPage={table.pageSize}
        rowsPerPageOptions={PAGE_SIZES} onPageChange={(_, p) => onPage(p + 1)} onRowsPerPageChange={(e) => onPageSize(Number(e.target.value))}
        labelRowsPerPage={t("reports.rowsPerPage")} labelDisplayedRows={({ from, to, count }) => t("reports.displayedRows", { from: fmt.number(from), to: fmt.number(to), count: fmt.number(count) })}
        sx={{ borderTop: `1px solid ${neutral[100]}` }} />
    </Paper>
  );
};

export const ReportTableSkeleton = () => (
  <Paper elevation={0} sx={{ p: 2, borderRadius: `${radius["2xl"]}px`, border: `1px solid ${neutral[200]}` }} aria-hidden>
    <Skeleton variant="text" width={160} height={28} />
    {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} variant="rounded" height={34} sx={{ mt: 1 }} />)}
    <Typography component="span" sx={{ display: "none" }} />
  </Paper>
);
