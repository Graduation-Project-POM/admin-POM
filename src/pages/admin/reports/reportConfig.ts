import type { ReportFilters, ReportSection } from "../../../services/reportService";

export const SECTIONS: ReportSection[] = [
  "overview",
  "students",
  "trainers",
  "groups",
  "contests",
  "problems",
  "submissions",
  "accounts",
];

export type FilterKey = keyof ReportFilters;

const DATE: FilterKey[] = ["from", "to"];
const STUDENT: FilterKey[] = ["city", "school", "grade"];

/** Which filters each report honours. A filter a report ignores is not offered there. */
export const SECTION_FILTERS: Record<ReportSection, FilterKey[]> = {
  overview: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus", "topic", "difficulty"],
  students: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus", "topic", "difficulty"],
  trainers: [...DATE, "trainerId", "groupId", "contestId", "accountStatus", "topic", "difficulty"],
  groups: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus"],
  contests: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus", "topic", "difficulty"],
  problems: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus", "topic", "difficulty"],
  submissions: [...DATE, ...STUDENT, "groupId", "trainerId", "contestId", "accountStatus", "topic", "difficulty"],
  accounts: [...DATE, "accountStatus"],
};

/** Table views per report; the first one is the default. */
export const SECTION_VIEWS: Partial<Record<ReportSection, string[]>> = {
  students: ["directory", "active", "nosubmissions"],
  problems: ["directory", "nosubmissions"],
  submissions: ["workload", "activity"],
};

export const SECTIONS_WITH_TABLE: ReportSection[] = SECTIONS.filter((s) => s !== "overview");

/** Whether a section's table has a free-text search box. */
export const SEARCHABLE: ReportSection[] = ["students", "trainers", "groups", "contests", "problems", "accounts"];

/** Table column -> the server's sort key. Columns not listed are not sortable. */
export const SORT_KEYS: Record<string, Record<string, string>> = {
  students: {
    fullName: "name", city: "city", school: "school", grade: "grade", contestSubmissions: "contestSubmissions",
    bankSubmissions: "bankSubmissions", lifetimeSolved: "lifetimeSolved", lifetimePoints: "lifetimePoints",
  },
  trainers: {
    fullName: "name", groups: "groups", students: "students", contests: "contests", submissions: "submissions",
    graded: "graded", pending: "pending", avgTurnaroundHours: "turnaround",
  },
  groups: {
    name: "name", status: "status", startDate: "startdate", students: "students", contests: "contests",
    participationRate: "participation", submissions: "submissions", avgScoreWeighted: "avgscore",
  },
  contests: {
    title: "title", status: "status", difficulty: "difficulty", startAt: "startat", endAt: "endat", participants: "participants",
    submissions: "submissions", graded: "graded", pending: "pending", avgScore: "avgscore", avgScoreWeighted: "avgweighted",
  },
  problems: {
    title: "title", version: "version", topic: "topic", difficulty: "difficulty", source: "source", attempts: "attempts",
    solvers: "solvers", avgScoreWeighted: "avgweighted", lifetimeSolvers: "lifetime",
  },
  "submissions:workload": { title: "title", status: "status", pending: "pending", oldestPendingAt: "oldest" },
  accounts: { fullName: "name", role: "role", createdAt: "createdat" },
};

export const sortKeysFor = (section: ReportSection, view: string): Record<string, string> =>
  SORT_KEYS[`${section}:${view}`] ?? SORT_KEYS[section] ?? {};

export const DATE_TIME_COLUMNS = new Set(["startAt", "endAt", "createdAt", "oldestPendingAt"]);
export const DATE_COLUMNS = new Set(["date", "startDate"]);
export const PERCENT_COLUMNS = new Set(["participationRate", "avgScoreWeighted"]);
/** Columns whose string values are stable keys the UI localises. */
export const ENUM_COLUMNS = new Set(["status", "difficulty", "source", "published", "role", "emailVerification"]);
export const HIDDEN_COLUMNS = new Set(["id"]);
/** Table columns shown as links to the existing public profile view. */
export const PROFILE_LINK: Partial<Record<ReportSection, "student" | "trainer">> = { students: "student", trainers: "trainer" };

export const DEFAULT_FILTERS: ReportFilters = {};
export const PAGE_SIZES = [10, 25, 50, 100];

/** Stable server keys that have a translation under `reports.values.*`. Anything else (names, cities) is shown as is. */
export const ENUM_VALUES = new Set([
  "active", "inactive", "pending", "archived", "upcoming", "running", "ended", "cancelled", "easy", "medium", "hard",
  "bank", "contest", "graded", "published", "draft", "verified", "exempt", "unverified", "student", "trainer", "admin",
]);
