import { useState, useEffect, useCallback } from "react";
import { Avatar, Typography, Box, Stack, Alert } from "@mui/material";
import { CheckCircle, XCircle, Eye, Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  PageContainer,
  HeaderSection,
  IconBadge,
  PendingCard,
  UserAvatar,
  ActionButton,
  StatusChip,
  UserCell,
} from "./ApprovalStyle";
import { ConfirmationModal } from "../../../components/common/modal/ConfirmationModal";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { Button } from "../../../components/ui/button/Button";
import { SharedTable } from "../../../components/ui/table/tables";
import { useTranslation } from "react-i18next";
import {
  approvalService,
  deactivateUser,
  getUserById,
  type ApprovalRequest,
  type BackendUser,
} from "../../../services/userService";
import { DisplayError, getApiErrorCode, getApiErrorMessage, toDisplayError } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { brand, neutral } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { notifyApprovalsChanged } from "../../../hooks/usePendingApprovals";
import { deleteWithRetry } from "../../../utils/idempotency";

type ConfirmState = {
  open: boolean;
  type: "approve" | "reject" | "delete" | "bulk_delete" | null;
  request?: ApprovalRequest;
  // User ids (reject and delete remove the user account).
  ids?: number[];
};

interface ApprovalHistoryRow {
  // User id, so table selection maps straight onto delete.
  id: string;
  name: string;
  email: string;
  role: ApprovalRequest["role"];
  detail: string;
  submitted: string;
  status: string;
}

/** An account the last delete/reject run could not remove, with the translated reason. */
interface RemoveFailure {
  userId: number;
  name: string;
  message: string;
  // Set for 409 ACCOUNT_HAS_HISTORY on an active account: deactivation is offered instead.
  deactivatable?: BackendUser;
}

const initials = (name: string) => name.split(" ").map((n) => n[0]).join("");
const profilePath = (r: ApprovalRequest) => `/profile/${r.role.toLowerCase()}/${r.profileId}`;

export const AdminApprovalsPage = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>({ open: false, type: null });
  const [removeReport, setRemoveReport] = useState<{ total: number; failures: RemoveFailure[] } | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<RemoveFailure | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    approvalService
      .getAll()
      .then(setRequests)
      .catch((err) => setError(getApiErrorMessage(err, t("admin.approvals.loadFailed", "Failed to load approvals"))))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = requests.filter((r) => !r.isAccepted);
  const accepted = requests.filter((r) => r.isAccepted);

  const roleLabel = (role: ApprovalRequest["role"]) => t(`admin.users.form.roles.${role.toLowerCase()}`, role);
  const registrationLabel = (role: ApprovalRequest["role"]) =>
    role === "Trainer"
      ? t("admin.approvals.trainerApplication", "Trainer registration")
      : t("admin.approvals.studentApplication", "Student registration");

  // Removes accounts one at a time (not in parallel), continuing past failures.
  const removeAccounts = async (userIds: number[]): Promise<RemoveFailure[]> => {
    const failures: RemoveFailure[] = [];
    for (const userId of userIds) {
      try {
        // A retry of an unanswered removal that finds the account gone has done its job.
        await deleteWithRetry("user", userId, () => approvalService.remove(userId));
      } catch (err) {
        const request = requests.find((r) => r.userId === userId);
        const failure: RemoveFailure = {
          userId,
          name: request?.name || request?.email || String(userId),
          message: getApiErrorMessage(err, t("admin.approvals.actionFailed", "Action failed")),
        };
        if (getApiErrorCode(err) === "ACCOUNT_HAS_HISTORY") {
          // The approvals list has no account status; read it to offer deactivation.
          const user = await getUserById(userId).catch(() => undefined);
          if (user?.isActive) failure.deactivatable = user;
        }
        failures.push(failure);
      }
    }
    return failures;
  };

  const runConfirmedAction = async () => {
    const { type, request, ids } = confirm;
    setBusy(true);
    try {
      if (type === "approve" && request) {
        await approvalService.accept(request);
        notify.success(t("admin.approvals.notify.approved", { name: request.name }));
      } else {
        const userIds =
          (type === "reject" || type === "delete") && request ? [request.userId]
          : type === "bulk_delete" && ids ? ids
          : [];
        const failures = await removeAccounts(userIds);
        const removed = userIds.length - failures.length;
        if (removed > 0) {
          notify.success(
            type === "reject"
              ? t("admin.approvals.notify.rejected", { name: request?.name ?? "" })
              : t("admin.approvals.notify.deleted", { count: removed }),
          );
          // Refresh only when something changed; a failed refresh is not a failed action.
          notifyApprovalsChanged();
          load();
        }
        // A single failure: the dialog stays open and shows the reason as a toast.
        if (userIds.length === 1 && failures.length === 1 && !failures[0].deactivatable) {
          throw new DisplayError(failures[0].message);
        }
        // Several failures (or one where deactivating is offered): one report.
        if (failures.length > 0) setRemoveReport({ total: userIds.length, failures });
        return;
      }
    } catch (err) {
      throw toDisplayError(err, t("admin.approvals.actionFailed", "Action failed"));
    } finally {
      setBusy(false);
    }
    // Approved: refresh outside the try so a failed reload can't report the approval as failed.
    notifyApprovalsChanged();
    load();
  };

  const runDeactivate = async () => {
    if (!deactivateTarget?.deactivatable) return;
    await deactivateUser(deactivateTarget.deactivatable);
    const done = deactivateTarget;
    setRemoveReport((prev) => {
      if (!prev) return prev;
      const failures = prev.failures.filter((f) => f.userId !== done.userId);
      return failures.length ? { ...prev, failures } : null;
    });
    notify.success(t("admin.users.deactivate.done", { name: done.name }));
    notifyApprovalsChanged();
    load();
  };

  const historyRows: ApprovalHistoryRow[] = accepted.map((r) => ({
    id: String(r.userId),
    name: r.name,
    email: r.email,
    role: r.role,
    detail: r.detail || "—",
    submitted: r.createdAt ? new Date(r.createdAt).toLocaleDateString(i18n.language) : "—",
    status: "Approved",
  }));

  const columns = [
    {
      id: "name",
      label: t("admin.approvals.columns.name"),
      render: (row: ApprovalHistoryRow) => (
        <UserCell>
          <Avatar sx={{ width: 36, height: 36, backgroundColor: brand[500], fontSize: "12px", fontWeight: 700 }}>
            {initials(row.name)}
          </Avatar>
          <Box>
            <Typography sx={{ fontWeight: 600, fontSize: "14px", color: neutral[800] }}>{row.name}</Typography>
            <Typography sx={{ fontSize: "12px", color: neutral[400] }}><bdi dir="ltr">{row.email}</bdi></Typography>
          </Box>
        </UserCell>
      ),
    },
    {
      id: "role",
      label: t("admin.approvals.columns.role"),
      render: (row: ApprovalHistoryRow) => roleLabel(row.role),
    },
    { id: "detail", label: t("admin.approvals.columns.details") },
    { id: "submitted", label: t("admin.approvals.columns.submitted") },
    {
      id: "status",
      label: t("admin.approvals.columns.status"),
      render: (row: ApprovalHistoryRow) => (
        <StatusChip label={t("admin.approvals.status.approved", "Approved")} status={row.status} />
      ),
    },
  ];

  if (loading) {
    return (
      <LoadingState />
    );
  }

  return (
    <PageContainer>
      <HeaderSection>
        <IconBadge>✓</IconBadge>
        <Box>
          <Typography sx={{ fontSize: "28px", fontWeight: 800, color: neutral[800], letterSpacing: "-0.5px" }}>
            {t("admin.approvals.title")}
          </Typography>
          <Typography sx={{ fontSize: "14px", color: neutral[500], fontWeight: 500, mt: "6px" }}>
            {t("admin.approvals.subtitle")}
          </Typography>
        </Box>
      </HeaderSection>

      {/* Loading the list failed: shown in place, with a retry. */}
      {error && (
        <ErrorState
          message={error}
          onClose={() => setError(null)}
          action={
            <Button variantType="ghost" type="button" onClick={load}>
              {t("common.retry")}
            </Button>
          }
        />
      )}

      <Typography sx={{ fontSize: "16px", fontWeight: 700, color: neutral[800], mb: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
        <Clock size={20} color={brand[500]} />
        {t("admin.approvals.pendingRequests")}
      </Typography>

      {pending.length === 0 ? (
        <Box sx={{ mb: 6, p: 4, bgcolor: neutral[50], borderRadius: "16px", border: `2px dashed ${neutral[200]}`, textAlign: "center" }}>
          <Typography sx={{ color: neutral[400], fontWeight: 600 }}>{t("admin.approvals.noPending")}</Typography>
        </Box>
      ) : (
        <Stack spacing={2} sx={{ mb: 6 }}>
          {pending.map((request) => (
            <PendingCard key={request.userId}>
              <Box sx={{ p: 3 }}>
                <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ alignItems: "center", width: "100%" }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 2, minWidth: "200px", flex: 1 }}>
                    <UserAvatar>{initials(request.name)}</UserAvatar>
                    <Box>
                      <Typography sx={{ fontSize: "18px", fontWeight: 700, color: neutral[800] }}>{request.name}</Typography>
                      <Typography sx={{ fontSize: "13px", color: neutral[400], mt: "2px", fontWeight: 600 }}>
                        {registrationLabel(request.role)}
                        {request.email ? (
                          <>
                            {" · "}
                            <bdi dir="ltr">{request.email}</bdi>
                          </>
                        ) : null}
                      </Typography>
                      {!request.canBeApproved && (
                        <StatusChip
                          label={t("admin.approvals.emailNotConfirmed")}
                          status="Pending"
                          size="small"
                          sx={{ mt: 1 }}
                        />
                      )}
                    </Box>
                  </Box>

                  <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap" }}>
                    <ActionButton variant="outlined" startIcon={<Eye size={16} />} onClick={() => navigate(profilePath(request))}>
                      {t("admin.approvals.actions.view")}
                    </ActionButton>
                    <ActionButton variant="contained" startIcon={<CheckCircle size={16} />} disabled={busy || !request.canBeApproved} onClick={() => setConfirm({ open: true, type: "approve", request })}>
                      {t("admin.approvals.actions.approve")}
                    </ActionButton>
                    <ActionButton variant="outlined" color="error" startIcon={<XCircle size={16} />} disabled={busy} onClick={() => setConfirm({ open: true, type: "reject", request })}>
                      {t("admin.approvals.actions.reject")}
                    </ActionButton>
                  </Stack>
                </Stack>
              </Box>
            </PendingCard>
          ))}
        </Stack>
      )}

      <Typography sx={{ fontSize: "16px", fontWeight: 700, color: neutral[800], mb: "16px" }}>
        {t("admin.approvals.approvalHistory")}
      </Typography>
      <SharedTable
        data={historyRows}
        columns={columns}
        onEdit={(row: ApprovalHistoryRow) => {
          const request = accepted.find((r) => String(r.userId) === row.id);
          if (request) navigate(profilePath(request));
        }}
        onDelete={(ids: string[]) => setConfirm({ open: true, type: "bulk_delete", ids: ids.map(Number) })}
        onSingleDelete={(id: string) =>
          setConfirm({ open: true, type: "delete", request: accepted.find((r) => String(r.userId) === id) })
        }
        searchPlaceholder={t("admin.approvals.searchPlaceholder")}
      />

      <ConfirmationModal
        open={confirm.open}
        onClose={() => setConfirm({ open: false, type: null })}
        onConfirm={runConfirmedAction}
        title={
          confirm.type === "approve"
            ? t("admin.approvals.confirm.approveTitle")
            : confirm.type === "reject"
              ? t("admin.approvals.confirm.rejectTitle")
              : confirm.type === "bulk_delete"
                ? t("admin.approvals.confirm.bulkDeleteTitle")
                : t("admin.approvals.confirm.deleteTitle")
        }
        message={
          confirm.type === "approve"
            ? t("admin.approvals.confirm.approveMessage", {
                name: confirm.request?.name,
                role: confirm.request ? roleLabel(confirm.request.role) : "",
              })
            : confirm.type === "reject"
              ? t("admin.approvals.confirm.rejectMessage", { name: confirm.request?.name })
              : confirm.type === "bulk_delete"
                ? t("admin.approvals.confirm.bulkDeleteMessage", { count: confirm.ids?.length })
                : t("admin.approvals.confirm.deleteMessage")
        }
        confirmLabel={
          confirm.type === "approve"
            ? t("admin.approvals.confirm.approveLabel")
            : confirm.type === "reject"
              ? t("admin.approvals.confirm.rejectLabel")
              : t("admin.approvals.confirm.deleteLabel")
        }
        isDanger={confirm.type !== "approve"}
        errorFallback={t("admin.approvals.actionFailed", "Action failed")}
      />

      <ModalWrapper
        open={!!removeReport}
        onClose={() => setRemoveReport(null)}
        title={t("admin.users.deleteReport.title")}
        maxWidth="sm"
      >
        {removeReport && (
          <Box>
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("admin.users.deleteReport.summary", {
                failed: removeReport.failures.length,
                total: removeReport.total,
              })}
            </Alert>
            <Stack spacing={1.5}>
              {removeReport.failures.map((f) => (
                <Box key={f.userId} sx={{ p: 1.5, border: `1px solid ${neutral[200]}`, borderRadius: "8px" }}>
                  <Typography sx={{ fontWeight: 600, color: neutral[800] }}>{f.name}</Typography>
                  <Typography sx={{ fontSize: "13px", color: neutral[600], mt: 0.5 }}>{f.message}</Typography>
                  {f.deactivatable && (
                    <Button variantType="outline" type="button" sx={{ mt: 1 }} onClick={() => setDeactivateTarget(f)}>
                      {t("admin.users.deactivate.instead")}
                    </Button>
                  )}
                </Box>
              ))}
            </Stack>
            <Button variantType="default" type="button" sx={{ mt: 3 }} onClick={() => setRemoveReport(null)}>
              {t("admin.users.deleteReport.close")}
            </Button>
          </Box>
        )}
      </ModalWrapper>

      <ConfirmationModal
        open={!!deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={runDeactivate}
        title={t("admin.users.deactivate.title")}
        message={t("admin.users.deactivate.message", { name: deactivateTarget?.name ?? "" })}
        confirmLabel={t("admin.users.deactivate.confirm")}
      />
    </PageContainer>
  );
};
