import type { TFunction } from "i18next";

/** The localised names the server needs to label an exported file, flattened to "group.key". */
export const exportLabels = (t: TFunction): Record<string, string> => {
  const labels: Record<string, string> = {};
  const add = (prefix: string, key: string) => {
    const group = t(key, { returnObjects: true }) as unknown;
    if (typeof group !== "object" || group === null) return;
    Object.entries(group).forEach(([name, text]) => { if (typeof text === "string") labels[`${prefix}.${name}`] = text; });
  };
  add("kpi", "reports.kpi");
  add("charts", "reports.charts");
  add("series", "reports.series");
  add("basis", "reports.basis");
  add("ui", "reports.export.document");
  return labels;
};
