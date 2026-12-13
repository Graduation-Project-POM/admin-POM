import { useState } from "react";
import { Button, CircularProgress, Divider, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { Download, FileDown, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ExportFormat } from "../../../services/reportService";

interface Props {
  /** False until this tab's report has loaded: there is nothing to export before that. */
  canExport: boolean;
  busy: boolean;
  onExport: (format: ExportFormat) => void;
  onPrint: () => void;
}

export const ExportMenu = ({ canExport, busy, onExport, onPrint }: Props) => {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const pick = (fn: () => void) => () => { close(); fn(); };
  const downloads = [
    { format: "xlsx", label: "reports.export.excel", Icon: FileSpreadsheet },
    { format: "csv", label: "reports.export.csv", Icon: FileText },
    { format: "pdf", label: "reports.export.pdf", Icon: FileDown },
  ] as const;

  return (
    <>
      <Button variant="outlined" onClick={(e) => setAnchor(e.currentTarget)} disabled={busy} aria-busy={busy}
        startIcon={busy ? <CircularProgress size={14} /> : <Download size={16} />} aria-haspopup="menu" aria-expanded={!!anchor}
        sx={{ textTransform: "none", fontWeight: 600, borderRadius: "10px" }}>
        {t(busy ? "reports.export.preparing" : "reports.export.title")}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close}>
        {downloads.map(({ format, label, Icon }) => (
          <MenuItem key={format} disabled={!canExport} onClick={pick(() => onExport(format))}>
            <ListItemIcon><Icon size={16} /></ListItemIcon><ListItemText>{t(label)}</ListItemText>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={pick(onPrint)}>
          <ListItemIcon><Printer size={16} /></ListItemIcon><ListItemText primary={t("reports.export.print")} secondary={t("reports.export.printHint")} slotProps={{ secondary: { sx: { whiteSpace: "normal", maxWidth: 260 } } }} />
        </MenuItem>
      </Menu>
    </>
  );
};
