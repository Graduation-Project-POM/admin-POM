import { useEffect, useMemo, useState } from "react";
import { Box, Chip, Switch } from "@mui/material";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { Button } from "../../../components/ui/button/Button";
import { FormField } from "../../../components/ui/Forms/FormField";
import { Label } from "../../../components/ui/label/Label";
import { useTranslation } from "react-i18next";
import { updateUser, roleNameToId, requestUserEmailChange, type BackendUser } from "../../../services/userService";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { isPhoneTaken, normalizePhone } from "../../../utils/phone";
import { brand, statusTone } from '../../../theme';

interface UserFormData {
  id: number;
  firstName: string;
  middleName?: string;
  lastName: string;
  userName: string;
  email: string;
  phone: string;
  gender: string;
  role: string;
  profileImageUrl?: string;
  isActive: boolean;
  // The account never proved its e-mail address (not verified, not exempt). Only then
  // may an administrator correct the address here (backend: 409 EMAIL_CHANGE_UNAVAILABLE).
  emailUnconfirmed?: boolean;
}

// Password fields live outside UserFormData: they start blank and are only
// sent when the admin wants to reset the password.
interface PasswordFields {
  password: string;
  confirmPassword: string;
}

type FormKey = keyof UserFormData | keyof PasswordFields;

interface EditUserModalProps {
  open: boolean;
  onClose: () => void;
  userData: UserFormData | null;
  onSuccess?: () => void;
  // Users already loaded on the page, for the duplicate phone check.
  existingUsers?: BackendUser[];
}

type FieldConfig = {
  name: FormKey;
  label: string;
  type: "text" | "email" | "password" | "select" | "switch";
  required?: boolean;
  placeholder?: string;
  helperText?: string;
  disabled?: boolean;
  options?: { label: string; value: string }[];
};

const emptyForm: UserFormData = {
  id: 0,
  firstName: "",
  middleName: "",
  lastName: "",
  userName: "",
  email: "",
  phone: "",
  gender: "",
  role: "",
  profileImageUrl: "",
  isActive: true,
};

const emptyPasswords: PasswordFields = { password: "", confirmPassword: "" };

type FormValues = UserFormData & PasswordFields;
const FORM_FIELDS: FormKey[] = [...(Object.keys(emptyForm) as (keyof UserFormData)[]), "password", "confirmPassword"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+0-9][0-9\s\-()]{6,}$/;

const Edit = ({ open, onClose, userData, onSuccess, existingUsers = [] }: EditUserModalProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<UserFormData>(userData || emptyForm);
  const [passwords, setPasswords] = useState<PasswordFields>(emptyPasswords);
  const { run, pending: submitting } = useAsyncAction();
  const emailChange = useAsyncAction();
  const emailEditable = Boolean(userData?.emailUnconfirmed);
  // E-mail change for an account in use (OD-57): a link goes to the new address.
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newEmailError, setNewEmailError] = useState<string | null>(null);

  const sendEmailChange = async () => {
    if (!userData) return;
    const address = newEmail.trim();
    if (!EMAIL_RE.test(address)) {
      setNewEmailError(t("admin.users.form.validation.emailInvalid"));
      return;
    }
    const result = await emailChange.run(() => requestUserEmailChange(userData.id, address), {
      errorFallback: t("admin.users.emailChange.failed"),
      success: t("admin.users.emailChange.sent"),
      fields: ["newEmail"],
      fieldAliases: { email: "newEmail" },
      onFieldErrors: (fe) => setNewEmailError(fe.newEmail ?? null),
    });
    if (result.ok) {
      setNewEmail("");
      setEmailChangeOpen(false);
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    if (name === "password" || name === "confirmPassword") {
      setPasswords((prev) => ({ ...prev, [name]: value }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  const handleSwitchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      isActive: e.target.checked,
    }));
  };

  const handleClose = () => {
    if (submitting || emailChange.pending) return;
    setPasswords(emptyPasswords);
    validation.reset();
    onClose();
  };

  // Per-field rules (mirror the backend AdminUpdateUserDTO), checked as the user
  // leaves each field and live after that; no requests are made for them.
  const values = useMemo<FormValues>(() => ({ ...formData, ...passwords }), [formData, passwords]);
  const rules = useMemo<ValidationRules<FormValues>>(() => {
    const v = (s: string | undefined) => (s ?? "").trim();
    return {
      firstName: (x) =>
        !v(x) ? t("admin.users.form.validation.firstNameRequired")
        : v(x).length < 2 ? t("admin.users.form.validation.firstNameShort") : undefined,
      lastName: (x) =>
        !v(x) ? t("admin.users.form.validation.lastNameRequired")
        : v(x).length < 2 ? t("admin.users.form.validation.lastNameShort") : undefined,
      userName: (x) =>
        !v(x) ? t("admin.users.form.validation.userNameRequired")
        : v(x).length < 4 ? t("admin.users.form.validation.userNameShort") : undefined,
      // Read-only unless unconfirmed: the stored address is sent back unchanged.
      email: (x) =>
        !emailEditable ? undefined
        : !v(x) ? t("admin.users.form.validation.emailRequired")
        : !EMAIL_RE.test(v(x)) ? t("admin.users.form.validation.emailInvalid") : undefined,
      phone: (x, all) =>
        v(x) && !PHONE_RE.test(v(x)) ? t("admin.users.form.validation.phoneInvalid")
        : isPhoneTaken(x, existingUsers, all.id) ? t("admin.users.form.validation.phoneTaken") : undefined,
      role: (x) => (!x ? t("admin.users.form.validation.roleRequired") : undefined),
      // Optional here; only checked when the admin is resetting the password.
      password: (x, all) =>
        (x || all.confirmPassword) && x.length < 8 ? t("admin.users.form.validation.passwordShort") : undefined,
      confirmPassword: (x, all) =>
        !(all.password || x) ? undefined
        : !x ? t("admin.users.form.validation.confirmPasswordRequired")
        : x !== all.password ? t("admin.users.form.passwordMismatch") : undefined,
    };
  }, [t, existingUsers, emailEditable]);
  const validation = useFormValidation(values, rules);
  const { errors } = validation;
  const resetValidation = validation.reset;

  // Refill every time the form opens, so cancelled changes don't come back.
  useEffect(() => {
    if (!open) return;
    if (userData) setFormData(userData);
    setPasswords(emptyPasswords);
    setNewEmail("");
    setNewEmailError(null);
    setEmailChangeOpen(false);
    resetValidation();
  }, [open, userData, resetValidation]);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !validation.validateAll()) return;

    const result = await run(
      () =>
        updateUser(formData.id, {
          firstName: formData.firstName,
          middleName: formData.middleName || "",
          lastName: formData.lastName,
          userName: formData.userName,
          // An address in use can't be edited here; always send the stored one back.
          email: emailEditable ? formData.email.trim() : (userData?.email ?? formData.email),
          phoneNumber: normalizePhone(formData.phone) ?? undefined,
          gender: formData.gender || undefined,
          profileImageUrl: formData.profileImageUrl || "",
          // Only send the role when it changed.
          roleID: formData.role !== userData?.role ? roleNameToId(formData.role) : undefined,
          isActive: formData.isActive,
          newPassword: passwords.password || undefined,
        }),
      {
        errorFallback: t("admin.users.form.saveError"),
        success: t("admin.users.notify.updated"),
        fields: FORM_FIELDS,
        fieldAliases: { phoneNumber: "phone", roleID: "role", newPassword: "password" },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (!result.ok) return; // The form stays open with everything entered.
    onSuccess?.();
    setPasswords(emptyPasswords);
    validation.reset();
    onClose();
  };

  const fields: FieldConfig[] = [
    {
      name: "firstName",
      label: t("admin.users.form.firstName"),
      type: "text",
      required: true,
      placeholder: t("admin.users.form.firstNamePlaceholder"),
    },
    { name: "middleName", label: t("admin.users.form.middleName"), type: "text" },
    { name: "lastName", label: t("admin.users.form.lastName"), type: "text", required: true },
    { name: "userName", label: t("admin.users.form.userName"), type: "text", required: true },
    {
      name: "email",
      label: t("admin.users.form.emailAddress"),
      type: "email",
      required: true,
      disabled: !emailEditable,
      helperText: emailEditable
        ? t("admin.users.form.emailCorrectionHint")
        : t("admin.users.form.emailLockedHint"),
    },
    { name: "phone", label: t("form.labels.phone"), type: "text" },
    {
      name: "role",
      label: t("admin.users.form.userRole"),
      type: "select",
      required: true,
      helperText: t("admin.users.form.accessChangeHint"),
      options: [
        { label: t("admin.users.form.roles.student"), value: "STUDENT" },
        { label: t("admin.users.form.roles.trainer"), value: "TRAINER" },
        { label: t("admin.users.form.roles.administrator"), value: "ADMIN" },
      ],
    },
    {
      name: "gender",
      label: t("admin.users.form.gender"),
      type: "select",
      options: [
        { label: t("admin.users.form.genders.male"), value: "male" },
        { label: t("admin.users.form.genders.female"), value: "female" },
      ],
    },
    {
      name: "password",
      label: t("form.labels.password"),
      type: "password",
      helperText: `${t("admin.users.form.passwordKeepHint")} ${t("admin.users.form.passwordResetHint")}`,
    },
    { name: "confirmPassword", label: t("form.labels.confirmPassword"), type: "password" },
    { name: "isActive", label: t("admin.users.form.activeAccount"), type: "switch" },
  ];

  const valueOf = (name: FormKey) =>
    name === "password" || name === "confirmPassword"
      ? passwords[name]
      : (formData[name as keyof UserFormData] ?? "");

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={t("admin.users.form.editTitle")}
      maxWidth="md"
      busy={submitting || emailChange.pending}
    >
      <form onSubmit={handleSubmit} noValidate>
        {emailEditable && (
          <Chip
            label={t("admin.users.emailNotVerified")}
            size="small"
            sx={{ mb: 2, fontWeight: 600, bgcolor: statusTone.warning.bg, color: statusTone.warning.fg }}
          />
        )}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 3,
          }}
        >
          {fields.map((field) =>
            field.type === "switch" ? (
              <Box key={field.name} sx={{ width: "100%" }}>
                <Label>{field.label}</Label>
                <Box sx={{ display: "flex", alignItems: "center", minHeight: 40 }}>
                  <Switch
                    name={field.name}
                    checked={formData.isActive}
                    onChange={handleSwitchChange}
                    sx={{
                      "& .MuiSwitch-switchBase.Mui-checked": {
                        color: brand[500],
                      },
                      "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                        backgroundColor: brand[500],
                      },
                    }}
                  />
                </Box>
              </Box>
            ) : (
              <FormField
                key={field.name}
                type={field.type}
                label={field.label}
                name={field.name}
                value={valueOf(field.name) as string}
                onChange={handleChange}
                onBlur={validation.handleBlur}
                required={field.required}
                placeholder={field.placeholder}
                options={field.options}
                error={!!errors[field.name]}
                autoComplete={field.type === "password" ? "new-password" : undefined}
                helperText={errors[field.name] ?? field.helperText}
                disabled={field.disabled}
                inputDir={field.type === "email" ? "ltr" : undefined}
                nativeRequired={false}
              />
            ),
          )}
        </Box>
        {!emailEditable && userData && (
          <Box sx={{ mt: 3 }}>
            {emailChangeOpen ? (
              <Box sx={{ display: "flex", gap: 2, alignItems: "flex-start", flexWrap: "wrap" }}>
                <Box sx={{ flex: "1 1 260px" }}>
                  <FormField
                    type="email"
                    label={t("admin.users.emailChange.newAddress")}
                    name="newEmail"
                    value={newEmail}
                    onChange={(e) => { setNewEmail(e.target.value); setNewEmailError(null); }}
                    error={!!newEmailError}
                    helperText={newEmailError ?? t("admin.users.emailChange.hint")}
                    autoComplete="off"
                    inputDir="ltr"
                  />
                </Box>
                <Box sx={{ display: "flex", gap: 1, pt: 3.5 }}>
                  <Button variantType="default" type="button" onClick={() => void sendEmailChange()} loading={emailChange.pending} disabled={!newEmail.trim()}>
                    {t("admin.users.emailChange.send")}
                  </Button>
                  <Button variantType="outline" type="button" disabled={emailChange.pending} onClick={() => { setEmailChangeOpen(false); setNewEmail(""); setNewEmailError(null); }}>
                    {t("buttons.cancel")}
                  </Button>
                </Box>
              </Box>
            ) : (
              <Button variantType="outline" type="button" onClick={() => setEmailChangeOpen(true)}>
                {t("admin.users.emailChange.open")}
              </Button>
            )}
          </Box>
        )}
        <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={submitting}>
          {t("buttons.edit")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default Edit;
