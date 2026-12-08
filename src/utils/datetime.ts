
export const formatDateTime = (value?: string | number | Date | null): string => {
  if (value === null || value === undefined || value === "") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  const date = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${date} - ${time}`;
};

export const formatDate = (value?: string | number | Date | null): string => {
  if (value === null || value === undefined || value === "") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * A UTC ISO timestamp from the API ("2026-05-01T07:00:00Z") as the value of a
 * `datetime-local` input, in the browser's local time ("2026-05-01T10:00").
 * Empty for a missing or unreadable value.
 */
export const isoToLocalInput = (value?: string | null): string => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/**
 * The value of a `datetime-local` input (local time, no zone) as a UTC ISO
 * timestamp for the API. Null for an empty or unreadable value.
 */
export const localInputToIso = (value?: string | null): string | null => {
  if (!value) return null;
  // A date-time string without a zone is read as local time.
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
