import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Typography,
  Chip,
  Stack,
  Divider,
  CircularProgress,
  Alert,
} from "@mui/material";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { Button } from "../../../components/ui/button/Button";
import { problemsService } from "../../../services/problemsService";
import { getApiErrorMessage } from "../../../utils/apiError";
import { MediaImage } from "../../../components/common/MediaImage";
import { DIFFICULTY_LABEL } from "../../../types/problem";
import type { ProblemDetail } from "../../../types/problem";
import { brand, neutral, statusTone } from '../../../theme';
import { ProblemConstraintsExamples } from '../../../components/problem/ProblemConstraintsExamples';

interface ProblemDetailModalProps {
  open: boolean;
  onClose: () => void;
  problemId: number | null;
}

const difficultyStyle = (label: string) => ({
  bgcolor:
    label === "Easy" ? statusTone.success.bg : label === "Medium" ? statusTone.warning.bg : statusTone.danger.bg,
  color:
    label === "Easy" ? statusTone.success.fg : label === "Medium" ? statusTone.warning.fg : statusTone.danger.fg,
});

const ProblemDetailModal: React.FC<ProblemDetailModalProps> = ({
  open,
  onClose,
  problemId,
}) => {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<ProblemDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || problemId == null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setProblem(null);
    problemsService
      .getById(problemId)
      .then((data) => {
        if (!cancelled) setProblem(data);
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            getApiErrorMessage(
              err,
              t("problem.detail.loadFailed", "Failed to load problem details"),
            ),
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, problemId, t]);

  // The image link expires after a few minutes: fetch a fresh one, keeping the view.
  const refreshImage = () => {
    if (problemId == null) return;
    problemsService
      .getById(problemId)
      .then(setProblem)
      .catch(() => { /* the placeholder stays */ });
  };

  const difficultyLabel = problem
    ? (DIFFICULTY_LABEL[problem.difficulty] ?? "Medium")
    : "";

  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      title={t("problem.detail.title", "Problem Details")}
      maxWidth="md"
    >
      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress sx={{ color: brand[500] }} />
        </Box>
      ) : error ? (
        <Alert severity="error" sx={{ my: 2 }}>
          {error}
        </Alert>
      ) : problem ? (
        <Stack spacing={3} sx={{ mt: 1 }}>
          <Box>
            <Stack
              direction="row"
              spacing={1}
              sx={{ mb: 1.5, flexWrap: "wrap", gap: 1 }}
            >
              {problem.topic && (
                <Chip
                  label={problem.topic}
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 600 }}
                />
              )}
              <Chip
                label={t(
                  `contest.difficulty.${difficultyLabel.toLowerCase()}`,
                  difficultyLabel,
                )}
                size="small"
                sx={{ fontWeight: 600, ...difficultyStyle(difficultyLabel) }}
              />
              <Chip
                label={t("problem.detail.points", { points: problem.points })}
                size="small"
                sx={{ fontWeight: 600, bgcolor: neutral[100], color: neutral[700] }}
              />
            </Stack>
            <Typography
              variant="h6"
              sx={{ fontWeight: 800, color: neutral[800] }}
            >
              {problem.title}
            </Typography>
          </Box>

          {problem.photoUrl && (
            <MediaImage
              src={problem.photoUrl}
              alt={problem.title}
              onExpired={refreshImage}
              sx={{
                width: "100%",
                maxHeight: 360,
                objectFit: "contain",
                borderRadius: "12px",
                border: `1px solid ${neutral[200]}`,
                bgcolor: neutral[50],
              }}
            />
          )}

          <Divider />

          <Box>
            <Typography
              sx={{
                fontWeight: 700,
                mb: 1,
                color: neutral[800],
                fontSize: "13px",
                textTransform: "uppercase",
                letterSpacing: 0.5,
              }}
            >
              {t("problem.detail.description", "Description")}
            </Typography>
            <Typography
              sx={{ color: neutral[600], lineHeight: 1.8, whiteSpace: "pre-wrap" }}
            >
              {problem.statement && problem.statement.trim()
                ? problem.statement
                : t("problem.detail.noDescription", "No description provided.")}
            </Typography>
            <ProblemConstraintsExamples constraints={problem.constraints} examples={problem.examples} />
          </Box>

          <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
            <Button variantType="outline" onClick={onClose}>
              {t("buttons.close")}
            </Button>
          </Box>
        </Stack>
      ) : null}
    </ModalWrapper>
  );
};

export default ProblemDetailModal;
