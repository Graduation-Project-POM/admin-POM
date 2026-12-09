import { useCallback, useEffect, useState } from "react";
import { SharedTable } from "../../../components/ui/table/tables";
import { Alert, Avatar, Typography, Box, Chip } from "@mui/material";
import { styled } from "@mui/material/styles";
import Create from "./Create";
import Edit from "./Edit";
import { ConfirmationModal } from "../../../components/common/modal/ConfirmationModal";
import { useTranslation } from "react-i18next";
import {
  getUsers,
  deleteUser,
  roleIdToLabel,
  type BackendUser,
} from "../../../services/userService";
import { DisplayError, getApiErrorCode, getApiErrorMessage } from "../../../utils/apiError";
import { neutral, radius, statusTone } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';

type User = {
  id: string;
  name: string;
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
  email: u.email,
  role: roleIdToLabel(u.roleID),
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
  // Outcome of the last delete operation: how many were deleted, which failed and why.
  const [deleteResult, setDeleteResult] = useState<{
    deleted: number;
    failures: { id: string; name: string; reason: string }[];
  } | null>(null);

  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<unknown>;
  }>({
    open: false,
    title: "",
    message: "",
    onConfirm: () => { },
  });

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

  // Why one deletion failed, in words the admin can act on. An account with related
  // records is never deleted; deactivating it is a separate action (Edit user).
  const deleteFailureReason = (err: unknown) =>
    getApiErrorCode(err) === "ACCOUNT_HAS_HISTORY"
      ? t("admin.users.delete.hasHistory")
      : getApiErrorMessage(err, t("admin.users.form.deleteError"));

  const removeUsers = async (ids: string[]) => {
    // Every selected user is attempted, whatever happens to the others.
    const results = await Promise.allSettled(ids.map((id) => deleteUser(Number(id))));
    const nameOf = (id: string) => users.find((u) => u.id === id)?.name || `#${id}`;
    const failures = results.flatMap((result, i) =>
      result.status === "rejected"
        ? [{ id: ids[i], name: nameOf(ids[i]), reason: deleteFailureReason(result.reason) }]
        : [],
    );
    const deleted = ids.length - failures.length;

    // A single deletion that failed changed nothing: keep the dialog open with the reason.
    if (ids.length === 1 && failures.length === 1) {
      throw new DisplayError(failures[0].reason);
    }

    // Deleted users disappear, failed ones stay listed.
    await loadUsers();
    setDeleteResult(ids.length > 1 || failures.length > 0 ? { deleted, failures } : null);
  };

  const handleDelete = (selectedIds: string[]) => {
    if (selectedIds.length === 0) return;
    setConfirmConfig({
      open: true,
      title: t("admin.users.delete.bulkTitle"),
      message: t("admin.users.delete.bulkMessage", { count: selectedIds.length }),
      onConfirm: () => removeUsers(selectedIds),
    });
  };

  const handleSingleDelete = (id: string) => {
    setConfirmConfig({
      open: true,
      title: t("admin.users.delete.singleTitle"),
      message: t("admin.users.delete.singleMessage"),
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
      role: roleIdToLabel(raw.roleID).toUpperCase(),
      profileImageUrl: raw.profileImageUrl ?? "",
      isActive: raw.isActive,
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
          <Typography sx={{ fontWeight: 600 }}>{row.name}</Typography>
        </UserCell>
      ),
    },
    { id: "email", label: t("admin.users.columns.email") },
    { id: "role", label: t("admin.users.columns.role") },
    {
      id: "status",
      label: t("admin.users.columns.status"),
      render: (row: User) => (
        <StatusChip label={row.status} status={row.status} />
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

      {error && (
        <ErrorState message={error} onClose={() => setError(null)} />
      )}

      {deleteResult && (
        <Alert
          severity={deleteResult.failures.length === 0 ? "success" : deleteResult.deleted > 0 ? "warning" : "error"}
          onClose={() => setDeleteResult(null)}
          sx={{ mb: 2, borderRadius: `${radius.lg}px` }}
        >
          {deleteResult.deleted > 0 && (
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("admin.users.delete.resultDeleted", { count: deleteResult.deleted })}
            </Typography>
          )}
          {deleteResult.failures.length > 0 && (
            <>
              <Typography variant="body2" sx={{ fontWeight: 600, mt: deleteResult.deleted > 0 ? 1 : 0 }}>
                {t("admin.users.delete.resultFailed", { count: deleteResult.failures.length })}
              </Typography>
              <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                {deleteResult.failures.map((f) => (
                  <li key={f.id}>
                    <Typography variant="body2">
                      <strong>{f.name}</strong>: {f.reason}
                    </Typography>
                  </li>
                ))}
              </Box>
            </>
          )}
        </Alert>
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

      <ConfirmationModal
        open={confirmConfig.open}
        onClose={() => setConfirmConfig(prev => ({ ...prev, open: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
      />
    </Box>
  );
};
