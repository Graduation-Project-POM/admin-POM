import { CONTEST_STATUS_LABEL, ContestStatus } from "../types/contest";

export type ContestStatusLabel = "Upcoming" | "Ongoing" | "Ended" | "Cancelled";

/**
 * Status from the dates alone — only for data that carries no `status` from the
 * backend. Same boundaries as the backend: start inclusive, end exclusive.
 * It can never yield "Cancelled"; only the backend knows that.
 */
export const getContestStatus = (
  startAt: string | number | Date,
  endAt: string | number | Date,
  now: number = Date.now(),
): ContestStatusLabel => {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return "Upcoming";
  if (now < start) return "Upcoming";
  if (now >= end) return "Ended";
  return "Ongoing";
};

/**
 * The status label to show and act on. The backend's numeric status
 * (1 Upcoming, 2 Running, 3 Ended, 4 Cancelled) wins whenever it is present;
 * the dates are only a fallback.
 */
export const resolveContestStatus = (
  status: number | null | undefined,
  startAt: string | number | Date,
  endAt: string | number | Date,
): ContestStatusLabel => {
  const label = status != null ? CONTEST_STATUS_LABEL[status] : undefined;
  return (label as ContestStatusLabel | undefined) ?? getContestStatus(startAt, endAt);
};

/** i18n key of a status label, e.g. "contest.status.cancelled". */
export const contestStatusKey = (label: string): string =>
  `contest.status.${label.toLowerCase()}`;

export const getContestStatusNumber = (
  startAt: string | number | Date,
  endAt: string | number | Date,
  now?: number,
): ContestStatus => {
  switch (getContestStatus(startAt, endAt, now)) {
    case "Ended":
      return ContestStatus.Ended;
    case "Ongoing":
      return ContestStatus.Running;
    default:
      return ContestStatus.Upcoming;
  }
};
