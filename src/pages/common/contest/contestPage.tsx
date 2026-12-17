import React, { useRef, useState } from "react";
import { createThenAttach, discardStranded, useStranded } from "../../../utils/createThenAttach";
import { useTranslation } from "react-i18next";
import {
  Box,
  Typography,
  InputAdornment,
  Paper,
  Stack,
} from "@mui/material";
import { ArrowLeft, Eye, Plus, Trophy } from "lucide-react";
import { useContests } from "../../../hooks/useContests";
import { contestService } from "../../../services/contestService";
import type {
  Contest,
  CreateContestInput,
  UpdateContestInput,
} from "../../../types/contest";
import { problemsService } from "../../../services/problemsService";
import type { ProblemSubmission } from "../../../services/problemsService";
import { getApiErrorMessage, toDisplayError, DisplayError } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { resolveContestStatus, getContestStatusNumber } from "../../../utils/contestStatus";
import { DIFFICULTY_FROM_LABEL, DIFFICULTY_LABEL } from "../../../types/problem";

import {
  StyledContainer,
  SearchWrapper,
  StyledSearchField,
  ContestsGrid,
  EmptyStateWrapper,
} from "./constentStyle";
import { Button } from "../../../components/ui/button/Button";
import { ContestCard } from "../../../components/ui/card/contestCard";
import { SharedTable } from "../../../components/ui/table/tables";
import type { ContestData } from "../../../types";
import { Search } from "lucide-react";
import { ConfirmationModal } from "../../../components/common/modal/ConfirmationModal";
import EditContest from "./Edit";
import CreateContest from "./Create";
import ViewContest from "./View";
import Leaderboard from "./Leaderboard";
import CreateProblem, { type ProblemFormValues } from "../problem/Create";
import EditProblem, { type EditProblemSource, type ProblemEditValues } from "../problem/Edit";
import ProblemDetailModal from "../problem/ProblemDetailModal";
import { StudentProgressModal } from "../../trainer/problems-solution/StudentProgressModeal";
import { SolutionDetailModal } from "../../trainer/problems-solution/SolutionDetailsModal";
import { brand, neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { PageHeader } from '../../../components/common/shell';
import { deleteWithRetry, withIdempotency } from "../../../utils/idempotency";

interface Problem {
  id: string;
  name: string;
  difficulty: "Easy" | "Medium" | "Hard";
  studentsSolved: number;
  totalSubmissions: number;
  acceptanceRate: number;
  /** False when a trainer is viewing a problem someone else created (read-only). */
  canModify: boolean;
}

const toContestData = (c: Contest): ContestData => ({
  id: String(c.id),
  title: c.title,
  status: resolveContestStatus(c.status, c.startAt, c.endAt),
  difficulty: DIFFICULTY_LABEL[c.difficulty] ?? "Medium",
  participants: c.studentCount,
  problemsCount: c.problemCount,
  startDate: c.startAt,
  endDate: c.endAt,
  groupId: c.groupId ?? undefined,
});

const toIso = (value: string): string => {
  const d = new Date(value);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

const contestProblemsMap: Record<string, Problem[]> = {};

const DifficultyBadge: React.FC<{ difficulty: string }> = ({ difficulty }) => {
  const { t } = useTranslation();
  const difficultyStyles = {
    Easy: { bgcolor: "#16a34a15", color: "#16a34a" },
    Medium: { bgcolor: "#eab30815", color: "#eab308" },
    Hard: { bgcolor: "#dc262615", color: statusTone.danger.solid },
  };

  const style =
    difficultyStyles[difficulty as keyof typeof difficultyStyles] ||
    difficultyStyles.Medium;

  return (
    <Box
      sx={{
        display: "inline-block",
        px: 1.5,
        py: 0.3,
        borderRadius: 4,
        bgcolor: style.bgcolor,
        color: style.color,
        fontSize: "0.75rem",
        fontWeight: 600,
      }}
    >
      {t(`contest.difficulty.${difficulty.toLowerCase()}`, difficulty)}
    </Box>
  );
};

const AcceptanceRateDisplay: React.FC<{ rate: number }> = ({ rate }) => (
  <Typography sx={{ fontWeight: 700, color: brand[500] }}>{rate}%</Typography>
);

export const ContestsPage: React.FC = () => {
  const { t } = useTranslation();

  const { contests: apiContests, loading, error, create, update, remove, reload } =
    useContests();
  // Loading the selected contest's problems failed: the problems view shows it in place, with a retry.
  const [problemsError, setProblemsError] = useState<string | null>(null);
  const contests = apiContests.map(toContestData);

  const [problemsMap, setProblemsMap] =
    useState<Record<string, Problem[]>>(contestProblemsMap);
  const [contestProblemIds, setContestProblemIds] = useState<number[]>([]);
  const [problemsLoading, setProblemsLoading] = useState(false);

  const loadContestProblems = async (contestId: string) => {
    setProblemsLoading(true);
    setProblemsError(null);
    setContestProblemIds([]);
    setProblemsMap((m) => ({ ...m, [contestId]: [] }));
    try {
      const data = await contestService.getProblems(Number(contestId));
      const ids: number[] = [];
      const mapped: Problem[] = data.map((p) => {
        const pid = Number(p.id ?? p.iD ?? p.ID);
        ids.push(pid);
        return {
          id: String(pid),
          name: String(p.title ?? ""),
          difficulty:
            (DIFFICULTY_LABEL[Number(p.difficulty)] as Problem["difficulty"]) ??
            "Medium",
          studentsSolved: 0,
          totalSubmissions: 0,
          acceptanceRate: 0,
          canModify: Boolean(p.canModify ?? p.CanModify),
        };
      });
      setContestProblemIds(ids);
      setProblemsMap((m) => ({ ...m, [contestId]: mapped }));

      void Promise.all(
        mapped.map(async (prob) => {
          try {
            const subs = await problemsService.getSubmissions(Number(prob.id), Number(contestId));
            return { id: prob.id, ...submissionStats(subs) };
          } catch {
            return null;
          }
        }),
      ).then((results) => {
        const byId = new Map(
          results.filter((r): r is NonNullable<typeof r> => r != null).map((r) => [r.id, r]),
        );
        if (byId.size === 0) return;
        setProblemsMap((m) => ({
          ...m,
          [contestId]: (m[contestId] || []).map((p) =>
            byId.has(p.id) ? { ...p, ...byId.get(p.id)! } : p,
          ),
        }));
      });
    } catch (err) {
      setContestProblemIds([]);
      setProblemsMap((m) => ({ ...m, [contestId]: [] }));
      setProblemsError(
        getApiErrorMessage(
          err,
          t("contest.errors.loadProblemsFailed", "Failed to load contest problems"),
        ),
      );
    } finally {
      setProblemsLoading(false);
    }
  };
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedContestId, setSelectedContestId] = useState<string | null>(
    null,
  );
  const [selectedContestTitle, setSelectedContestTitle] = useState<string>("");
  const [selectedContestEnded, setSelectedContestEnded] = useState(false);
  // Problems can be edited but not removed while the contest is running.
  const [selectedContestRunning, setSelectedContestRunning] = useState(false);
  // A cancelled contest is read-only: no problem changes and no grading.
  const [selectedContestCancelled, setSelectedContestCancelled] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [selectedContest, setSelectedContest] = useState<ContestData | null>(
    null,
  );

  const [isAddProblemOpen, setIsAddProblemOpen] = useState(false);
  const [isEditProblemOpen, setIsEditProblemOpen] = useState(false);
  // Full saved data of the problem being edited (loaded when the form opens).
  const [editProblemSource, setEditProblemSource] = useState<EditProblemSource | null>(null);
  const [selectedProblem, setSelectedProblem] = useState<Problem | null>(null);

  // Problem whose full details (statement, constraints, examples, image) are shown.
  const [detailsProblemId, setDetailsProblemId] = useState<number | null>(null);
  const [isProgressModalOpen, setIsProgressModalOpen] = useState(false);
  const [isSolutionModalOpen, setIsSolutionModalOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [currentSubmission, setCurrentSubmission] = useState<ProblemSubmission | null>(null);

  const [submissions, setSubmissions] = useState<ProblemSubmission[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [gradingSaving, setGradingSaving] = useState(false);

  const loadSubmissions = async (problemId: number): Promise<ProblemSubmission[]> => {
    setSubmissionsLoading(true);
    try {
      const subs = await problemsService.getSubmissions(
        problemId,
        selectedContestId != null ? Number(selectedContestId) : null,
      );
      setSubmissions(subs);
      return subs;
    } catch (err) {
      setSubmissions([]);
      // Shown above the open submissions dialog.
      notify.apiError(err, t("contest.errors.loadSubmissionsFailed", "Failed to load submissions"));
      return [];
    } finally {
      setSubmissionsLoading(false);
    }
  };

  const submissionStats = (subs: ProblemSubmission[]) => {
    const total = subs.length;
    const graded = subs.filter((s) => s.gradedAt != null || s.score != null).length;
    return {
      totalSubmissions: total,
      // "Solved" = submitted a solution, counted once per student.
      studentsSolved: new Set(subs.map((s) => s.studentId)).size,
      acceptanceRate: total > 0 ? Math.round((graded / total) * 100) : 0,
    };
  };

  const handleGradeSubmission = async (submissionId: number, score: number, feedback: string) => {
    setGradingSaving(true);
    try {
      await problemsService.gradeSubmission(submissionId, {
        score,
        feedback: feedback.trim() || undefined,
      });
    } catch (err) {
      throw toDisplayError(err, t("contest.errors.gradeFailed", "Failed to save mark"));
    } finally {
      setGradingSaving(false);
    }
    // Saved. Refreshing the list afterwards can't turn this into a failed save.
    notify.success(t("contest.notify.graded"));
    setIsSolutionModalOpen(false);
    if (selectedProblem && selectedContestId) {
      const subs = await loadSubmissions(Number(selectedProblem.id));
      const pid = selectedProblem.id;
      const stats = submissionStats(subs);
      setProblemsMap((m) => ({
        ...m,
        [selectedContestId]: (m[selectedContestId] || []).map((p) =>
          p.id === pid ? { ...p, ...stats } : p,
        ),
      }));
    }
  };

  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<unknown>;
    confirmLabel?: string;
    cancelLabel?: string;
  }>({
    open: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const handleCreateContest = async (newContest: ContestData & { groupId: number }) => {
    const startAt = toIso(newContest.startDate);
    const endAt = toIso(newContest.endDate);
    const input: CreateContestInput = {
      title: newContest.title,
      description: "",
      status: getContestStatusNumber(startAt, endAt),
      difficulty: DIFFICULTY_FROM_LABEL[newContest.difficulty] ?? 2,
      startAt,
      endAt,
      problemIds: [],
      groupId: Number(newContest.groupId) || 0,
    };
    try {
      // The list refresh inside `create` never throws, so a failure here is the create itself.
      // Retry-safe: an unanswered attempt is retried with the same key (no duplicate contest).
      await withIdempotency("contest-create", (key) => create(input, key), { onAlreadySaved: () => void reload() });
    } catch (err) {
      throw toDisplayError(err, t("contest.errors.createFailed", "Failed to create contest"));
    }
    notify.success(t("contest.notify.created"));
  };

  // Only the fields that changed are sent (see EditContest), so a running
  // contest never receives a locked field.
  const handleUpdateContest = async (updatedContest: ContestData, changes: UpdateContestInput) => {
    try {
      await update(Number(updatedContest.id), changes);
    } catch (err) {
      throw toDisplayError(err, t("contest.errors.updateFailed", "Failed to update contest"));
    }
    notify.success(t("contest.notify.updated"));
  };

  const handleDeleteContest = (id: string) => {
    setConfirmConfig({
      open: true,
      title: t("contest.confirm.deleteContestTitle"),
      message: t("contest.confirm.deleteContestMessage"),
      onConfirm: async () => {
        let outcome: "deleted" | "alreadyDeleted";
        try {
          outcome = await deleteWithRetry("contest", id, () => remove(Number(id)));
        } catch (err) {
          throw toDisplayError(err, t("contest.errors.deleteFailed", "Failed to delete contest"));
        }
        if (outcome === "alreadyDeleted") {
          notify.info(t("operation.alreadyDeleted"));
          void reload();
          return;
        }
        notify.success(t("contest.notify.archived"));
      },
    });
  };

  // Cancelling is permanent, so it is always confirmed first.
  const handleCancelContest = (contest: ContestData) => {
    setConfirmConfig({
      open: true,
      title: t("contest.cancel.title"),
      message: t("contest.cancel.message", { title: contest.title }),
      confirmLabel: t("contest.cancel.confirm"),
      cancelLabel: t("contest.cancel.keep"),
      onConfirm: async () => {
        try {
          await contestService.cancel(Number(contest.id));
        } catch (err) {
          throw toDisplayError(err, t("contest.cancel.failed"));
        }
        notify.success(t("contest.notify.cancelled"));
        void reload();
      },
    });
  };

  // A problem created for this form that could not be attached nor removed (reused on retry).
  // Kept across a refresh; cleaned up on load or when leaving the page (see useStranded).
  const strandedProblem = useStranded("contest-page-problem", problemsService.remove);
  const handleAddProblem = async (form: ProblemFormValues) => {
    if (selectedContestId === null) return;
    if (selectedContestEnded) {
      throw new DisplayError(t("common.contestEnded", "This contest has ended. Its problems can no longer be changed."));
    }
    // Checked before the problem is created, so no stray problem is left behind.
    if (selectedContestRunning || selectedContestCancelled) {
      throw new DisplayError(t("contest.problems.addLocked"));
    }
    try {
      const fields = {
        title: form.title,
        statement: form.description || "",
        constraints: form.constraints || null,
        examples: form.examples.length > 0 ? form.examples : null,
        difficulty: DIFFICULTY_FROM_LABEL[form.difficulty] ?? 1,
        topic: form.category || "General",
        photoFileKey: form.imageUrl || null,
        isPublished: form.isPublished,
        points: form.points,
      };
      let ids: number[] = [];
      // Two requests (create, then attach). No duplicate is left behind on a retry,
      // even when removing the unattached problem fails (see createThenAttach).
      const newId = await createThenAttach(strandedProblem, {
        // Retry-safe create: after an unanswered attempt the same key returns the original problem id.
        create: () =>
          withIdempotency(`contest-problem:${selectedContestId}`, (key) =>
            problemsService.create({
              ...fields,
              solution: form.description || form.title,
              isBankVisible: false,
              isBankProblem: false,
            }, key)),
        update: (id) => problemsService.update(id, fields),
        attach: async (id) => {
          ids = [...contestProblemIds, id];
          await update(Number(selectedContestId), { problemIds: ids });
        },
        remove: problemsService.remove,
      });
      setContestProblemIds(ids);

      const newProblem: Problem = {
        id: String(newId),
        name: form.title,
        difficulty: (form.difficulty as Problem["difficulty"]) ?? "Medium",
        studentsSolved: 0,
        totalSubmissions: 0,
        acceptanceRate: 0,
        canModify: true, // the current user just created it
      };
      setProblemsMap((m) => ({
        ...m,
        [selectedContestId]: [newProblem, ...(m[selectedContestId] || [])],
      }));
    } catch (err) {
      throw toDisplayError(err, t("contest.errors.addProblemFailed", "Failed to add problem to the contest"));
    }
    notify.success(t("contest.notify.problemAdded"));
  };

  // Opens the edit form prefilled with the problem's full saved data, so saving
  // doesn't blank fields the contest table doesn't hold (statement, constraints,
  // examples, image, points, published state).
  // One load at a time: a double click doesn't open the form twice.
  const openingProblem = useRef(false);
  const handleOpenEditProblem = async (row: Problem) => {
    if (openingProblem.current) return;
    openingProblem.current = true;
    try {
      const detail = await problemsService.getById(Number(row.id));
      setEditProblemSource({
        id: String(detail.id),
        title: detail.title,
        statement: detail.statement ?? "",
        constraints: detail.constraints ?? "",
        examples: detail.examples ?? [],
        topic: detail.topic,
        difficulty: DIFFICULTY_LABEL[detail.difficulty] ?? "Medium",
        photoUrl: detail.photoUrl ?? "",
        isPublished: detail.isPublished,
        points: detail.points,
      });
      setSelectedProblem(row);
      setIsEditProblemOpen(true);
    } catch (err) {
      notify.apiError(err, t("group.details.loadProblemFailed", "Failed to load problem"));
    } finally {
      openingProblem.current = false;
    }
  };

  const handleUpdateProblem = async (form: ProblemEditValues) => {
    if (selectedContestId === null) return;
    if (selectedContestEnded) {
      throw new DisplayError(t("common.contestEnded", "This contest has ended. Its problems can no longer be changed."));
    }
    try {
      await problemsService.update(Number(form.id), {
        title: form.title,
        statement: form.description || "",
        constraints: form.constraints || null,
        examples: form.examples.length > 0 ? form.examples : null,
        difficulty: DIFFICULTY_FROM_LABEL[form.difficulty] ?? 1,
        topic: form.category || "General",
        photoFileKey: form.imageUrl || null,
        isPublished: form.isPublished,
        points: form.points,
      });
    } catch (err) {
      throw toDisplayError(err, t("group.details.updateProblemFailed", "Failed to update problem"));
    }
    notify.success(t("contest.notify.problemUpdated"));
    // Reload outside the try: a failed refresh after a successful save is not a failed update.
    void loadContestProblems(selectedContestId);
  };

  const handleDeleteProblem = (id: string) => {
    setConfirmConfig({
      open: true,
      title: t("contest.confirm.removeProblemTitle"),
      message: t("contest.confirm.removeProblemMessage"),
      onConfirm: async () => {
        if (selectedContestId === null) return;
        if (selectedContestEnded) {
          throw new DisplayError(t("common.contestEnded", "This contest has ended. Its problems can no longer be changed."));
        }
        try {
          const ids = contestProblemIds.filter((x) => x !== Number(id));
          await update(Number(selectedContestId), { problemIds: ids });
          setContestProblemIds(ids);
          setProblemsMap((m) => ({
            ...m,
            [selectedContestId]: (m[selectedContestId] || []).filter(
              (p) => p.id !== id,
            ),
          }));
        } catch (err) {
          throw toDisplayError(err, t("contest.errors.removeProblemFailed", "Failed to remove problem"));
        }
        notify.success(t("contest.notify.problemsRemoved", { count: 1 }));
      },
    });
  };

  const handleBulkDeleteProblems = (ids: string[]) => {
    setConfirmConfig({
      open: true,
      title: t("contest.confirm.removeProblemsTitle"),
      message: t("contest.confirm.removeProblemsMessage", {
        count: ids.length,
      }),
      onConfirm: async () => {
        if (selectedContestId === null) return;
        if (selectedContestEnded) {
          throw new DisplayError(t("common.contestEnded", "This contest has ended. Its problems can no longer be changed."));
        }
        try {
          const numIds = ids.map(Number);
          const remaining = contestProblemIds.filter(
            (x) => !numIds.includes(x),
          );
          await update(Number(selectedContestId), { problemIds: remaining });
          setContestProblemIds(remaining);
          setProblemsMap((m) => ({
            ...m,
            [selectedContestId]: (m[selectedContestId] || []).filter(
              (p) => !ids.includes(p.id),
            ),
          }));
        } catch (err) {
          throw toDisplayError(err, t("contest.errors.removeProblemFailed", "Failed to remove problems"));
        }
        notify.success(t("contest.notify.problemsRemoved", { count: ids.length }));
      },
    });
  };

  const filteredContests = contests.filter((contest) =>
    contest.title.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  if (selectedContestId !== null) {
    const problems = problemsMap[selectedContestId] || [];

    const problemColumns = [
      {
        id: "name",
        label: t("contest.problems.columns.name"),
        render: (row: Problem) => (
          <Typography
            onClick={() => {
              setSelectedProblem(row);
              setSubmissions([]);
              setIsProgressModalOpen(true);
              void loadSubmissions(Number(row.id));
            }}
            sx={{
              fontWeight: 700,
              color: brand[500],
              fontSize: "14px",
              cursor: "pointer",
              "&:hover": {
                textDecoration: "underline",
              },
            }}
          >
            {row.name}
          </Typography>
        ),
      },
      {
        id: "difficulty",
        label: t("contest.problems.columns.difficulty"),
        render: (row: Problem) => (
          <DifficultyBadge difficulty={row.difficulty} />
        ),
      },
      {
        id: "studentsSolved",
        label: t("contest.problems.columns.studentsSolved"),
      },
      {
        id: "totalSubmissions",
        label: t("contest.problems.columns.totalSubmissions"),
      },
      {
        id: "acceptanceRate",
        label: t("contest.problems.columns.acceptanceRate"),
        render: (row: Problem) => (
          <AcceptanceRateDisplay rate={row.acceptanceRate} />
        ),
      },
      {
        // Its own column (not the row menu) so it stays available after the contest ends.
        id: "details",
        label: t("contest.problems.columns.details"),
        render: (row: Problem) => (
          <Button
            variantType="outline"
            size="small"
            startIcon={<Eye size={14} />}
            onClick={() => setDetailsProblemId(Number(row.id))}
            aria-label={t("contest.problems.viewDetailsFor", { name: row.name })}
          >
            {t("contest.problems.viewDetails")}
          </Button>
        ),
      },
    ];

    return (
      <StyledContainer maxWidth="xl">
        <Button
          variantType="outline"
          startIcon={<ArrowLeft size={18} />}
          onClick={() => setSelectedContestId(null)}
          sx={{ mb: 3 }}
        >
          {t("contest.problems.backButton")}
        </Button>

        <Paper
          elevation={0}
          sx={{
            p: 3,
            borderRadius: "16px",
            border: `1px solid ${neutral[200]}`,
            mb: 4,
            bgcolor: neutral[50],
          }}
        >
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 2, flexWrap: "wrap" }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h5" component="h2" sx={{ color: neutral[800] }}>
                {t("contest.problems.heading", { title: selectedContestTitle })}
              </Typography>
              <Typography
                variant="body2"
                sx={{ color: neutral[500], mt: 1 }}
              >
                {t("contest.problems.description")}
              </Typography>
            </Box>
            <Button
              variantType="default"
              startIcon={<Trophy size={16} />}
              onClick={() => setIsLeaderboardOpen(true)}
            >
              {t("contest.view.viewLeaderboard")}
            </Button>
          </Box>
        </Paper>

        {problemsError && (
          <ErrorState
            message={problemsError}
            onClose={() => setProblemsError(null)}
            action={
              <Button variantType="ghost" type="button" onClick={() => void loadContestProblems(selectedContestId)}>
                {t("common.retry")}
              </Button>
            }
          />
        )}

        {problemsLoading ? (
          <LoadingState />
        ) : (
          <SharedTable
            data={problems}
            columns={problemColumns}
            onEdit={
              selectedContestEnded || selectedContestCancelled
                ? undefined
                : (row) => {
                    void handleOpenEditProblem(row);
                  }
            }
            canEditRow={(row) => row.canModify}
            onSingleDelete={selectedContestEnded || selectedContestRunning || selectedContestCancelled ? undefined : handleDeleteProblem}
            onDelete={selectedContestEnded || selectedContestRunning || selectedContestCancelled ? undefined : handleBulkDeleteProblems}
            // Problems can't be added once the contest has started or was cancelled.
            onAdd={selectedContestEnded || selectedContestRunning || selectedContestCancelled ? undefined : () => setIsAddProblemOpen(true)}
            addButtonLabel={t("contest.problems.addButton")}
            searchPlaceholder={t("contest.problems.searchPlaceholder")}
          />
        )}

        <CreateProblem
          open={isAddProblemOpen}
          onClose={() => {
            setIsAddProblemOpen(false);
            discardStranded(strandedProblem, problemsService.remove);
          }}
          onSave={handleAddProblem}
          requireStatus={false}
        />

        <EditProblem
          open={isEditProblemOpen}
          onClose={() => {
            setIsEditProblemOpen(false);
            setSelectedProblem(null);
            setEditProblemSource(null);
          }}
          requireStatus={false}
          problem={editProblemSource}
          onSave={handleUpdateProblem}
        />

        <ConfirmationModal
          open={confirmConfig.open}
          onClose={() => setConfirmConfig((prev) => ({ ...prev, open: false }))}
          onConfirm={confirmConfig.onConfirm}
          title={confirmConfig.title}
          message={confirmConfig.message}
          confirmLabel={confirmConfig.confirmLabel}
          cancelLabel={confirmConfig.cancelLabel}
        />

        <StudentProgressModal
          open={isProgressModalOpen}
          onClose={() => setIsProgressModalOpen(false)}
          problemTitle={selectedProblem?.name || ""}
          submissions={submissions}
          loading={submissionsLoading}
          onViewSolution={(submission) => {
            setCurrentSubmission(submission);
            setIsSolutionModalOpen(true);
          }}
        />

        <SolutionDetailModal
          open={isSolutionModalOpen}
          onClose={() => setIsSolutionModalOpen(false)}
          submission={currentSubmission}
          problemTitle={selectedProblem?.name || ""}
          saving={gradingSaving}
          onSaveMark={handleGradeSubmission}
          // Nobody (Admin included) grades before the contest ends; also enforced by the backend.
          // A cancelled contest is never graded.
          gradingLocked={!selectedContestEnded}
          gradingLockedTitle={selectedContestCancelled ? t("contest.cancelled.gradingTitle") : undefined}
          gradingLockedMessage={selectedContestCancelled ? t("contest.cancelled.gradingMessage") : undefined}
        />

        <ProblemDetailModal
          open={detailsProblemId !== null}
          onClose={() => setDetailsProblemId(null)}
          problemId={detailsProblemId}
        />

        <Leaderboard
          open={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          contestId={selectedContestId != null ? Number(selectedContestId) : null}
          contestTitle={selectedContestTitle}
        />
      </StyledContainer>
    );
  }

  return (
    <StyledContainer maxWidth="xl">
      <PageHeader
        title={t("contest.list.title")}
        subtitle={t("contest.list.subtitle")}
      />
      <SearchWrapper>
        <StyledSearchField
          fullWidth
          size="small"
          placeholder={t("contest.list.searchPlaceholder")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={18} color={neutral[400]} />
                </InputAdornment>
              ),
            },
          }}
        />
        <Stack direction="row" spacing={2}>
          <Button
            variantType="default"
            onClick={() => setIsCreateOpen(true)}
            startIcon={<Plus size={18} />}
          >
            {t("contest.list.createButton")}
          </Button>
        </Stack>
      </SearchWrapper>
      {loading ? (
        <LoadingState />
      ) : error ? (
        // Loading the list failed: the page has nothing to show, so it says so in place, with a retry.
        <ErrorState
          message={error}
          action={
            <Button variantType="ghost" type="button" onClick={() => void reload()}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : filteredContests.length === 0 ? (
        <EmptyStateWrapper>
          <Typography variant="body1" color="text.secondary">
            {t("contest.list.noResults")}
          </Typography>
        </EmptyStateWrapper>
      ) : (
        <ContestsGrid>
          {filteredContests.map((contest) => (
            <ContestCard
              key={contest.id}
              contest={contest}
              onView={() => {
                setSelectedContest(contest);
                setIsViewOpen(true);
              }}
              onEdit={() => {
                setSelectedContest(contest);
                setIsEditOpen(true);
              }}
              onProblems={() => {
                setSelectedContestId(contest.id);
                setSelectedContestTitle(contest.title);
                setSelectedContestEnded(contest.status === "Ended");
                setSelectedContestRunning(contest.status === "Ongoing");
                setSelectedContestCancelled(contest.status === "Cancelled");
                void loadContestProblems(contest.id);
              }}
              onDelete={() => handleDeleteContest(contest.id)}
              onCancel={() => handleCancelContest(contest)}
            />
          ))}
        </ContestsGrid>
      )}

      <CreateContest
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSave={handleCreateContest}
      />

      <EditContest
        open={isEditOpen}
        onClose={() => {
          setIsEditOpen(false);
          setSelectedContest(null);
        }}
        contest={selectedContest}
        onSave={handleUpdateContest}
      />

      <ViewContest
        open={isViewOpen}
        onClose={() => {
          setIsViewOpen(false);
          setSelectedContest(null);
        }}
        contest={selectedContest}
      />

      <ConfirmationModal
        open={confirmConfig.open}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, open: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
        confirmLabel={confirmConfig.confirmLabel}
        cancelLabel={confirmConfig.cancelLabel}
      />
    </StyledContainer>
  );
};

export default ContestsPage;
