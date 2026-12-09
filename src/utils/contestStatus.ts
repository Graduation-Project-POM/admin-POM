import { ContestStatus } from "../types/contest";

export type ContestStatusLabel = "Upcoming" | "Ongoing" | "Ended";

export const getContestStatus = (
  startAt: string | number | Date,
  endAt: string | number | Date,
  now: number = Date.now(),
): ContestStatusLabel => {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return "Upcoming";
  if (now < start) return "Upcoming";
  if (now > end) return "Ended";
  return "Ongoing";
};

/**
 * Status label of a contest from a group contest list. The API's status says when a
 * contest was cancelled (the dates cannot); otherwise the dates decide, with the live clock.
 */
export const getGroupContestStatus = (
  status: ContestStatus | undefined,
  startAt: string | number | Date,
  endAt: string | number | Date,
  now?: number,
): ContestStatusLabel | "Cancelled" =>
  status === ContestStatus.Cancelled ? "Cancelled" : getContestStatus(startAt, endAt, now);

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
