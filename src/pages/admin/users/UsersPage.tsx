import { useCallback, useEffect, useState } from "react";
import { SharedTable } from "../../../components/ui/table/tables";
import { Alert, Avatar, Typography, Box, Chip, Stack } from "@mui/material";
import { styled } from "@mui/material/styles";
import { Mail } from "lucide-react";
import Create from "./Create";
import Edit from "./Edit";
import { ConfirmationModal } from "../../../components/common/modal/ConfirmationModal";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { Button } from "../../../components/ui/button/Button";
import { useTranslation } from "react-i18next";
import {
  getUsers,
  deleteUser,
  deactivateUser,
  sendActivationLink,
  isEmailUnconfirmed,
  roleIdToLabel,
  roleIdOf,
  type BackendUser,
} from "../../../services/userService";
import { DisplayError, getApiErrorCode, getApiErrorMessage } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { neutral, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { deleteWithRetry } from "../../../utils/idempotency";

type User = {
  id: string;
  name: string;
  userName: string;
  email: string;
  role: string;
  status: string;
  group?: string;
  joinedDate: string;
};

/** Shape passed to the Edit user modal. */
interface EditUserData {
  id: number;
  firstName: string;
  middleName: string;
  lastName: string;
  userName: string;
  email: string;
  phone: string;
  gender: string;
  role: string;
  profileImageUrl: string;
  isActive: boolean;
  emailUnconfirmed: boolean;
}

/** A user the last delete run could not remove, with the translated reason. */
interface DeleteFailure {
  user: BackendUser | undefined;
  id: number;
  name: string;
  message: string;
  // 409 ACCOUNT_HAS_HISTORY on an active account: deactivation is offered instead.
  canDeactivate: boolean;
}

const UserCell = styled(Box)({
  display: "flex",
  alignItems: "center",
  gap: "10px",
});

const StatusChip = styled(Chip)<{ status: string }>(({ status }) => ({
  fontSize: "11px",
  height: 22,
  fontWeight: 600,
  ...(status === "active" && {
    backgroundColor: statusTone.success.bg,
    color: statusTone.success.fg,
  }),
  ...(status === "inactive" && {
    backgroundColor: statusTone.danger.bg,
    color: statusTone.danger.fg,
  }),
  ...(status === "pending" && {
    backgroundColor: statusTone.warning.bg,
    color: statusTone.warning.fg,
  }),
}));

const toTableRow = (u: BackendUser): User => ({
  id: String(u.id),
  name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim(),
  userName: u.userName,
  email: u.email,
  role: roleIdToLabel(roleIdOf(u)),
  status: u.isActive ? "active" : "inactive",
  group: "—",
  joinedDate: u.createdAt ? u.createdAt.split("T")[0] : "—",
});

export const AdminUsersPage = () => {
  const { t } = useTranslation();
  const [rawUsers, setRawUsers] = useState<BackendUser[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<EditUserData | null>(null);

  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    successMessage?: string;
    onConfirm: () => void | Promise<unknown>;
  }>({
    open: false,
    title: "",
    message: "",
    onConfirm: () => { },
  });
  const [deleteReport, setDeleteReport] = useState<{ total: number; failures: DeleteFailure[] } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Newest first: most recently created user at the top of the table.
      const data = [...(await getUsers())].sort(
        (a, b) =>
          (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
          b.id - a.id,
      );
      setRawUsers(data);
      setUsers(data.map(toTableRow));
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t("admin.users.form.loadError")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // One request at a time (not in parallel), continuing past failures, so the
  // admin sees exactly which accounts were not deleted and why.
  const removeUsers = async (ids: string[]) => {
    const failures: DeleteFailure[] = [];
    let alreadyDeleted = 0;
    for (const id of ids) {
      const userId = Number(id);
      try {
        // A retry of an unanswered deletion that finds the user gone counts as deleted ("already deleted").
        if ((await deleteWithRetry("user", userId, () => deleteUser(userId))) === "alreadyDeleted") alreadyDeleted++;
      } catch (err: unknown) {
        const user = rawUsers.find((u) => u.id === userId);
        failures.push({
          user,
          id: userId,
          name: user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : id,
          message: getApiErrorMessage(err, t("admin.users.form.deleteError")),
          canDeactivate: getApiErrorCode(err) === "ACCOUNT_HAS_HISTORY" && !!user?.isActive,
        });
      }
    }
    const deleted = ids.length - failures.length;
    // Refresh only when something changed.
    if (deleted > 0) {
      if (deleted > alreadyDeleted) notify.success(t("admin.users.notify.deleted", { count: deleted - alreadyDeleted }));
      if (alreadyDeleted > 0) notify.info(t("operation.alreadyDeleted"));
      void loadUsers();
    }

    // A single delete that failed for any other reason: the confirmation dialog
    // stays open and the reason is shown as a toast, so it can be retried.
    if (ids.length === 1 && failures.length === 1 && !failures[0].canDeactivate)
      throw new DisplayError(failures[0].message);
    // Several failures (or one where deactivating is offered): one report
    // listing each account and its reason, instead of a toast per account.
    if (failures.length > 0) setDeleteReport({ total: ids.length, failures });
  };

  // Explicit, separately confirmed alternative to deleting an account with history.
  const handleDeactivateInstead = (failure: DeleteFailure) => {
    if (!failure.user) return;
    const user = failure.user;
    setConfirmConfig({
      open: true,
      title: t("admin.users.deactivate.title"),
      message: t("admin.users.deactivate.message", { name: failure.name }),
      confirmLabel: t("admin.users.deactivate.confirm"),
      successMessage: t("admin.users.deactivate.done", { name: failure.name }),
      onConfirm: async () => {
        await deactivateUser(user);
        setDeleteReport((prev) => {
          if (!prev) return prev;
          const failures = prev.failures.filter((f) => f.id !== failure.id);
          return failures.length ? { ...prev, failures } : null;
        });
        // Done: a failed refresh must not report the deactivation as failed.
        void loadUsers();
      },
    });
  };

  // One send per user at a time (a second click while it is sending is ignored).
  const [sendingActivation, setSendingActivation] = useState<Set<string>>(new Set());
  const handleResendActivation = async (row: User) => {
    if (sendingActivation.has(row.id)) return;
    setSendingActivation((prev) => new Set(prev).add(row.id));
    try {
      await sendActivationLink(Number(row.id));
      notify.success(t("admin.users.activation.sent", { email: row.email }));
    } catch (err: unknown) {
      notify.apiError(err, t("admin.users.activation.failed"));
      // e.g. 409 ALREADY_ACTIVATED: the list is out of date.
      if (getApiErrorCode(err) === "ALREADY_ACTIVATED") void loadUsers();
    } finally {
      setSendingActivation((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
  };

  const rawById = new Map(rawUsers.map((u) => [String(u.id), u]));
  const isUnconfirmedRow = (row: User) => {
    const raw = rawById.get(row.id);
    return !!raw && isEmailUnconfirmed(raw);
  };
  // The backend sends no activation link to a deactivated account (409 ACCOUNT_INACTIVE).
  const canResendActivation = (row: User) =>
    isUnconfirmedRow(row) && rawById.get(row.id)?.isActive !== false && !sendingActivation.has(row.id);

  const handleDelete = (selectedIds: string[]) => {
    if (selectedIds.length === 0) return;
    setConfirmConfig({
      open: true,
      title: t("admin.users.delete.bulkTitle"),
      message: t("admin.users.delete.bulkMessage", { count: selectedIds.length }),
      confirmLabel: undefined,
      successMessage: undefined,
      onConfirm: () => removeUsers(selectedIds),
    });
  };

  const handleSingleDelete = (id: string) => {
    setConfirmConfig({
      open: true,
      title: t("admin.users.delete.singleTitle"),
      message: t("admin.users.delete.singleMessage"),
      confirmLabel: undefined,
      successMessage: undefined,
      onConfirm: () => removeUsers([id]),
    });
  };

  const handleEditClick = (user: User) => {
    const raw = rawUsers.find((u) => String(u.id) === user.id);
    if (!raw) return;
    setSelectedUser({
      id: raw.id,
      firstName: raw.firstName,
      middleName: raw.middleName ?? "",
      lastName: raw.lastName,
      userName: raw.userName,
      email: raw.email,
      phone: raw.phoneNumber ?? "",
      gender: (raw.gender ?? "").toLowerCase(),
      role: roleIdToLabel(roleIdOf(raw)).toUpperCase(),
      profileImageUrl: raw.profileImageUrl ?? "",
      isActive: raw.isActive,
      emailUnconfirmed: isEmailUnconfirmed(raw),
    });
    setIsEditModalOpen(true);
  };

  const columns = [
    {
      id: "name",
      label: t("admin.users.columns.name"),
      render: (row: User) => (
        <UserCell>
          <Avatar sx={{ width: 34, height: 34, bgcolor: "#7A1E1E" }}>
            {row.name[0]}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }}>{row.name}</Typography>
            {/* Sign-in needs the user name, which accounts created here get generated. */}
            <Typography
              variant="caption"
              title={t("admin.users.columns.userName")}
              sx={{ color: "text.secondary", display: "block" }}
            >
              <bdi dir="ltr">@{row.userName}</bdi>
            </Typography>
          </Box>
        </UserCell>
      ),
    },
    {
      id: "email",
      label: t("admin.users.columns.email"),
      render: (row: User) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography component="span" sx={{ fontSize: "inherit" }}>
            <bdi dir="ltr">{row.email}</bdi>
          </Typography>
          {isUnconfirmedRow(row) && (
            <Chip
              label={t("admin.users.emailNotVerified")}
              size="small"
              sx={{
                fontSize: "11px",
                height: 22,
                fontWeight: 600,
                backgroundColor: statusTone.warning.bg,
                color: statusTone.warning.fg,
              }}
            />
          )}
        </Box>
      ),
    },
    {
      id: "role",
      label: t("admin.users.columns.role"),
      render: (row: User) => t(`admin.users.form.roles.${row.role === "admin" ? "administrator" : row.role}`),
    },
    {
      id: "status",
      label: t("admin.users.columns.status"),
      render: (row: User) => (
        <StatusChip label={t(`admin.users.status.${row.status}`)} status={row.status} />
      ),
    },
    { id: "group", label: t("admin.users.columns.group") },
    { id: "joinedDate", label: t("admin.users.columns.joined") },
  ];

  return (
    <Box sx={{ p: 0 }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 4,
        }}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800, color: neutral[800] }}>
            {t("admin.users.title")}
          </Typography>

          <Typography
            variant="body2"
            sx={{ color: neutral[500], fontWeight: 500 }}
          >
            {t("admin.users.subtitle")}
          </Typography>
        </Box>


      </Box>

      {/* Loading the list failed: the page itself has nothing to show, so it says so in place, with a retry. */}
      {error && (
        <ErrorState
          message={error}
          onClose={() => setError(null)}
          action={
            <Button variantType="ghost" type="button" onClick={() => void loadUsers()}>
              {t("common.retry")}
            </Button>
          }
        />
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <SharedTable
          data={users}
          columns={columns}
          onAdd={() => setIsModalOpen(true)}
          onDelete={handleDelete}
          onEdit={handleEditClick}
          onSingleDelete={handleSingleDelete}
          rowActions={[
            {
              key: "resend-activation",
              label: t("admin.users.activation.resend"),
              icon: <Mail size={16} />,
              show: canResendActivation,
              onClick: (row: User) => void handleResendActivation(row),
            },
          ]}
          searchPlaceholder={t("admin.users.searchPlaceholder")}
          addButtonLabel={t("admin.users.createButton")}
        />
      )}

      <Create
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={loadUsers}
        existingUsers={rawUsers}
      />

      {selectedUser && (
        <Edit
          open={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setSelectedUser(null);
          }}
          userData={selectedUser}
          onSuccess={loadUsers}
          existingUsers={rawUsers}
        />
      )}

      <ModalWrapper
        open={!!deleteReport}
        onClose={() => setDeleteReport(null)}
        title={t("admin.users.deleteReport.title")}
        maxWidth="sm"
      >
        {deleteReport && (
          <Box>
            <Alert severity="warning" sx={{ mb: 2 }}>
              {deleteReport.failures.length >= deleteReport.total
                ? t("admin.users.deleteReport.noneDeleted", { count: deleteReport.total })
                : t("admin.users.deleteReport.summary", {
                    failed: deleteReport.failures.length,
                    total: deleteReport.total,
                  })}
            </Alert>
            <Stack spacing={1.5}>
              {deleteReport.failures.map((f) => (
                <Box
                  key={f.id}
                  sx={{ p: 1.5, border: `1px solid ${neutral[200]}`, borderRadius: "8px" }}
                >
                  <Typography sx={{ fontWeight: 600, color: neutral[800] }}>{f.name}</Typography>
                  <Typography sx={{ fontSize: "13px", color: neutral[600], mt: 0.5 }}>{f.message}</Typography>
                  {f.canDeactivate && (
                    <Button
                      variantType="outline"
                      type="button"
                      sx={{ mt: 1 }}
                      onClick={() => handleDeactivateInstead(f)}
                    >
                      {t("admin.users.deactivate.instead")}
                    </Button>
                  )}
                </Box>
              ))}
            </Stack>
            <Button variantType="default" type="button" sx={{ mt: 3 }} onClick={() => setDeleteReport(null)}>
              {t("admin.users.deleteReport.close")}
            </Button>
          </Box>
        )}
      </ModalWrapper>

      <ConfirmationModal
        open={confirmConfig.open}
        onClose={() => setConfirmConfig(prev => ({ ...prev, open: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
        confirmLabel={confirmConfig.confirmLabel}
        successMessage={confirmConfig.successMessage}
        errorFallback={t("admin.users.form.deleteError")}
      />
    </Box>
  );
};
