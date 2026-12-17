import {
  Box,
  Chip,
  Typography,
  MenuItem,
  Select,
  FormControl,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { createProblem, deleteProblem, difficultyIdToLabel, difficultyLabelToId, getProblems, updateProblem, type BackendProblem, type DifficultyLabel } from "../../../services/problemService";
import type { ProblemFormValues } from "./Create";
import { ConfirmationModal } from "../../../components/common/modal/ConfirmationModal";
import CreateProblem from "./Create";
import EditProblem, { type ProblemEditValues } from "./Edit";
import { SharedTable } from "../../../components/ui/table/tables";
import { DisplayError, getApiErrorMessage } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { Button } from "../../../components/ui/button/Button";
import { brand, neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { PageHeader } from '../../../components/common/shell';
import { deleteWithRetry, withIdempotency } from "../../../utils/idempotency";

const primaryColor = "#7A1E1E";

const StyledFormControl = styled(FormControl)({
  minWidth: "180px",
  "& .MuiOutlinedInput-root": {
    borderRadius: "40px",
    backgroundColor: neutral[0],
    height: "44px",
    transition: "all 0.2s",
    "& fieldset": {
      borderColor: neutral[200],
      borderWidth: "1px",
    },
    "&:hover fieldset": {
      borderColor: brand[500],
    },
    "&.Mui-focused fieldset": {
      borderColor: brand[500],
      borderWidth: "1.5px",
    },
  },
  "& .MuiSelect-select": {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "0 14px",
  },
});
const SearchFilterBox = styled(Box)({
  display: "flex",
  gap: "16px",
  alignItems: "center",
  justifyContent: "space-between",
  marginTop: "20px",
  marginBottom: "24px",
  padding: "0 4px",
  "@media (max-width: 768px)": {
    flexDirection: "column",
    alignItems: "stretch",
    gap: "12px",
  },
});

const DifficultyChip = styled(Chip)<{ difficulty: string }>(
  ({ difficulty }) => ({
    fontSize: "11px",
    height: "22px",
    fontWeight: 600,
    ...(difficulty === "Easy" && {
      backgroundColor: statusTone.success.bg,
      color: statusTone.success.fg,
    }),
    ...(difficulty === "Medium" && {
      backgroundColor: statusTone.warning.bg,
      color: statusTone.warning.fg,
    }),
    ...(difficulty === "Hard" && {
      backgroundColor: statusTone.danger.bg,
      color: statusTone.danger.fg,
    }),
  }),
);

type Problem = {
  id: string;
  title: string;
  category: string;
  difficulty: DifficultyLabel;
  publisher: string;
  status: "published" | "draft";
  canModify: boolean;
  points: number;   
  solved: number;   
  isProtected: boolean;
  versionNumber: number;
};

const toTableRow = (p: BackendProblem): Problem => ({
  id: String(p.id),
  title: p.title,
  category: p.topic,
  difficulty: difficultyIdToLabel(p.difficulty),
  publisher: p.publisherName || "—",
  status: p.isPublished ? "published" : "draft",
  canModify: p.canModify ?? false,
  points: p.points,
  solved: p.solvedCount,
  isProtected: p.isProtected ?? false,
  versionNumber: p.versionNumber ?? 1,
});

export const ProblemsPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [rawProblems, setRawProblems] = useState<BackendProblem[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedProblem, setSelectedProblem] = useState<BackendProblem | null>(
    null,
  );

  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<unknown>;
  }>({
    open: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const loadProblems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getProblems();
      setRawProblems(data);
      setProblems(data.map(toTableRow));
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t("problem.list.loadError", "Failed to load problems. Please try again.")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadProblems();
  }, [loadProblems]);

  const filteredProblems = useMemo(() => {
    if (difficultyFilter === "all") return problems;
    return problems.filter((p) => p.difficulty === difficultyFilter);
  }, [problems, difficultyFilter]);

  const handleCreate = async (data: ProblemFormValues) => {
    // Retry-safe: an unanswered attempt is retried with the same key (no duplicate problem).
    await withIdempotency("bank-problem-create", (key) => createProblem({
      title: data.title,
      statement: data.description || undefined,
      constraints: data.constraints || null,
      examples: data.examples.length > 0 ? data.examples : null,
      difficulty: difficultyLabelToId(data.difficulty),
      topic: data.category,
      isPublished: data.isPublished,
      photoFileKey: data.imageUrl || undefined,
      points: data.points,
    }, key), { onAlreadySaved: () => void loadProblems() });
    notify.success(t("problem.notify.created"));
    // loadProblems never throws: a failed refresh is shown on the page, not as a failed create.
    void loadProblems();
  };

  const handleUpdate = async (data: ProblemEditValues) => {
    await updateProblem(Number(data.id), {
      title: data.title,
      statement: data.description || undefined,
      constraints: data.constraints || null,
      examples: data.examples.length > 0 ? data.examples : null,
      difficulty: difficultyLabelToId(data.difficulty),
      topic: data.category,
      isPublished: data.isPublished,
      photoFileKey: data.imageUrl || undefined,
      points: data.points,
    });
    notify.success(t("problem.notify.updated"));
    void loadProblems();
  };

  // Every deletion is attempted. Successes are reported and the list is
  // reloaded; any failure keeps the confirmation dialog open (reason shown as
  // a toast) and a retry only repeats the deletions that failed.
  const removeProblems = async (ids: string[]) => {
    // A retry of an unanswered deletion that finds the problem gone counts as deleted ("already deleted").
    const results = await Promise.allSettled(ids.map((id) => deleteWithRetry("problem", id, () => deleteProblem(Number(id)))));
    const failedIds = ids.filter((_, i) => results[i].status === "rejected");
    const deleted = ids.length - failedIds.length;
    const alreadyDeleted = results.filter((r) => r.status === "fulfilled" && r.value === "alreadyDeleted").length;
    if (deleted > 0) {
      if (deleted > alreadyDeleted) notify.success(t("problem.notify.deleted", { count: deleted - alreadyDeleted }));
      if (alreadyDeleted > 0) notify.info(t("operation.alreadyDeleted"));
      void loadProblems();
    }
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failures.length === 0) return;
    if (deleted > 0) {
      setConfirmConfig((prev) => ({ ...prev, onConfirm: () => removeProblems(failedIds) }));
    }
    const reason = getApiErrorMessage(failures[0].reason, t("problem.delete.error", "Failed to delete problem"));
    if (ids.length === 1) throw new DisplayError(reason);
    throw new DisplayError(
      t("integrationProblem.delete.partialFailed", { failed: failures.length, total: ids.length, reason }),
    );
  };

  // Submissions and discussion messages that deleting these problems would also remove.
  const deletionImpact = (ids: string[]) =>
    rawProblems
      .filter((p) => ids.includes(String(p.id)))
      .reduce(
        (acc, p) => ({
          submissions: acc.submissions + (p.submissionCount ?? 0),
          comments: acc.comments + (p.commentCount ?? 0),
        }),
        { submissions: 0, comments: 0 },
      );

  const handleDelete = (id: string) => {
    const impact = deletionImpact([id]);
    const hasData = impact.submissions > 0 || impact.comments > 0;
    setConfirmConfig({
      open: true,
      title: t("problem.delete.singleTitle"),
      message: hasData
        ? t("problem.delete.singleWithDataMessage", impact)
        : t("problem.delete.singleMessage"),
      onConfirm: () => removeProblems([id]),
    });
  };

  const handleBulkDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    const impact = deletionImpact(ids);
    const hasData = impact.submissions > 0 || impact.comments > 0;
    setConfirmConfig({
      open: true,
      title: t("problem.delete.bulkTitle"),
      message: hasData
        ? t("problem.delete.bulkWithDataMessage", { count: ids.length, ...impact })
        : t("problem.delete.bulkMessage", { count: ids.length }),
      onConfirm: () => removeProblems(ids),
    });
  };

  // A new version created from the edit form is listed once the form closes.
  const versionCreatedRef = useRef(false);
  const editSource = useMemo(
    () =>
      selectedProblem && {
        id: selectedProblem.id,
        title: selectedProblem.title,
        category: selectedProblem.topic,
        description: selectedProblem.statement,
        difficulty: difficultyIdToLabel(selectedProblem.difficulty),
        isPublished: selectedProblem.isPublished,
      },
    [selectedProblem],
  );

  const handleEditClick = (row: Problem) => {
    const raw = rawProblems.find((p) => String(p.id) === row.id);
    if (!raw) return;
    setSelectedProblem(raw);
    setIsEditModalOpen(true);
  };

  const columns = [
    {
      id: "title",
      label: t("problem.list.columns.title"),
      render: (row: Problem) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Typography 
          onClick={() => navigate(`${location.pathname.replace(/\/$/, "")}/${row.id}`)}
          sx={{ 
            fontWeight: 600, 
            color: primaryColor, 
            cursor: 'pointer',
            '&:hover': { textDecoration: 'underline' }
          }}
        >
          {row.title}
        </Typography>
          {row.isProtected && (
            <Chip
              icon={<Lock size={11} />}
              label={t("integrationProblem.protected.badge")}
              size="small"
              sx={{ fontSize: "11px", height: "22px", fontWeight: 600, bgcolor: statusTone.warning.bg, color: statusTone.warning.fg }}
            />
          )}
          {row.versionNumber > 1 && (
            <Chip
              label={t("integrationProblem.protected.version", { n: row.versionNumber })}
              size="small"
              sx={{ fontSize: "11px", height: "22px", fontWeight: 600, bgcolor: neutral[100], color: neutral[700] }}
            />
          )}
        </Box>
      ),
    },

    { id: "category", label: t("problem.list.columns.category") },
    {
      id: "difficulty",
      label: t("problem.list.columns.difficulty"),
      render: (row: Problem) => (
        <DifficultyChip
          label={t(`problem.difficulty.${row.difficulty}`, row.difficulty)}
          difficulty={row.difficulty}
        />
      ),
    },
    {
      id: "points",
      label: t("problem.list.columns.points", "Points"),
      render: (row: Problem) => (
        <Typography sx={{ fontWeight: 700, color: brand[500], fontSize: "13px" }}>{row.points}</Typography>
      ),
    },
    {
      id: "solved",
      label: t("problem.list.columns.solved", "Solved"),
      render: (row: Problem) => (
        <Typography sx={{ fontWeight: 600, color: statusTone.success.fg, fontSize: "13px" }}>
          {row.solved} {t("problem.list.solvedSuffix", "solved")}
        </Typography>
      ),
    },
    { id: "publisher", label: t("problem.list.columns.publisher") },
    {
      id: "status",
      label: t("problem.list.columns.status"),
      render: (row: Problem) => (
        <Chip
          label={t(`problem.status.${row.status}`, row.status)}
          sx={{
            fontSize: "11px",
            height: "22px",
            bgcolor: row.status === "published" ? statusTone.success.bg : neutral[100],
            color: row.status === "published" ? statusTone.success.fg : neutral[700],
          }}
        />
      ),
    },
  ];

  return (
    <Box sx={{ p: 0 }}>
      <PageHeader
        title={t("problem.list.title")}
        subtitle={t("problem.list.subtitle")}
      />

      <Box sx={{ mb: 4 }}>
        <SearchFilterBox>
          <StyledFormControl>
            <Select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              displayEmpty
              size="small"
            >
              <MenuItem value="all">{t("problem.list.filter.allLevels")}</MenuItem>
              <MenuItem value="Easy">{t("problem.difficulty.Easy")}</MenuItem>
              <MenuItem value="Medium">{t("problem.difficulty.Medium")}</MenuItem>
              <MenuItem value="Hard">{t("problem.difficulty.Hard")}</MenuItem>
            </Select>
          </StyledFormControl>
        </SearchFilterBox>
      </Box>

      {/* Loading the list failed: the page itself has nothing to show, so it says so in place, with a retry. */}
      {error && (
        <ErrorState
          message={error}
          onClose={() => setError(null)}
          action={
            <Button variantType="ghost" type="button" onClick={() => void loadProblems()}>
              {t("common.retry")}
            </Button>
          }
        />
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <SharedTable
          data={filteredProblems}
          columns={columns}
          onAdd={() => setIsCreateModalOpen(true)}
          onEdit={handleEditClick}
          onSingleDelete={handleDelete}
          onDelete={handleBulkDelete}
          canEditRow={(row: Problem) => row.canModify}
          canDeleteRow={(row: Problem) => row.canModify}
          addButtonLabel={t("problem.list.addButton")}
          searchPlaceholder={t("problem.list.searchPlaceholder")}
        />
      )}

      <CreateProblem
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSave={handleCreate}
      />

      {editSource && (
        <EditProblem
          open={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setSelectedProblem(null);
            if (versionCreatedRef.current) {
              versionCreatedRef.current = false;
              void loadProblems();
            }
          }}
          problem={editSource}
          onSave={handleUpdate}
          onVersionCreated={() => {
            versionCreatedRef.current = true;
          }}
        />
      )}

      <ConfirmationModal
        open={confirmConfig.open}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, open: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
        errorFallback={t("problem.delete.error", "Failed to delete problem")}
      />
    </Box>
  );
};

export default ProblemsPage;
