import { useMemo, useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Link,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles, formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { changeOwnPassword } from "../../../services/authService";
import { DisplayError, getApiErrorCode } from "../../../utils/apiError";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { LanguageToggle } from "../../common/LanguageToggle";
import { useAuth } from "../../../services/AuthContext";

interface PasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}
const EMPTY: PasswordValues = { currentPassword: "", newPassword: "", confirmPassword: "" };
const FIELDS = Object.keys(EMPTY) as (keyof PasswordValues)[];

/**
 * Current password plus a new one (twice). Shows a success toast and calls
 * onDone after a successful change; on failure the entered values stay.
 */
export function ChangePasswordForm({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const [values, setValues] = useState<PasswordValues>(EMPTY);
  const { run, pending: loading } = useAsyncAction();

  const rules = useMemo<ValidationRules<PasswordValues>>(() => ({
    currentPassword: (v) => (!v ? t("errors.PASSWORD_REQUIRED") : undefined),
    newPassword: (v, all) =>
      !v ? t("changePassword.allFieldsRequired")
      : v.length < 8 ? t("resetPassword.passwordShortError")
      : all.currentPassword && v === all.currentPassword ? t("errors.PASSWORD_UNCHANGED") : undefined,
    confirmPassword: (v, all) =>
      !v ? t("changePassword.allFieldsRequired")
      : v !== all.newPassword ? t("resetPassword.passwordMismatchError") : undefined,
  }), [t]);
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  const set = (name: keyof PasswordValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((prev) => ({ ...prev, [name]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !validation.validateAll()) return;

    const success = t("changePassword.successMessage");
    const result = await run(
      async () => {
        try {
          await changeOwnPassword(values.currentPassword, values.newPassword);
        } catch (err) {
          // Here INVALID_CREDENTIALS means the current password is wrong: mark that field.
          if (getApiErrorCode(err) === "INVALID_CREDENTIALS") {
            const message = t("settings.validation.currentPasswordWrong");
            throw new DisplayError(message, { fieldErrors: { currentPassword: message }, cause: err });
          }
          throw err;
        }
      },
      {
        errorFallback: t("changePassword.failed"),
        success,
        fields: FIELDS,
        fieldAliases: { password: "newPassword" },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (!result.ok) return;
    setValues(EMPTY);
    validation.reset();
    onDone(success);
  };

  return (
    <Box component="form" onSubmit={handleSubmit} sx={formStyles} noValidate>
      <TextField
        margin="normal" required fullWidth autoFocus type="password" autoComplete="current-password"
        id="field-currentPassword" name="currentPassword"
        label={t("changePassword.currentLabel")} value={values.currentPassword}
        onChange={set("currentPassword")} onBlur={validation.handleBlur}
        error={!!errors.currentPassword} helperText={errors.currentPassword}
        sx={textFieldStyles}
      />
      <TextField
        margin="normal" required fullWidth type="password" autoComplete="new-password"
        id="field-newPassword" name="newPassword"
        label={t("resetPassword.newPasswordLabel")} value={values.newPassword}
        error={!!errors.newPassword} helperText={errors.newPassword ?? t("signup.passwordHelper")}
        onChange={set("newPassword")} onBlur={validation.handleBlur} sx={textFieldStyles}
      />
      <TextField
        margin="normal" required fullWidth type="password" autoComplete="new-password"
        id="field-confirmPassword" name="confirmPassword"
        label={t("resetPassword.confirmPasswordLabel")} value={values.confirmPassword}
        error={!!errors.confirmPassword} helperText={errors.confirmPassword}
        onChange={set("confirmPassword")} onBlur={validation.handleBlur} sx={textFieldStyles}
      />
      <Button type="submit" fullWidth variant="contained" sx={buttonStyles} loading={loading}>
        {t("changePassword.submit")}
      </Button>
    </Box>
  );
}

/**
 * Shown when an administrator set this account's password: the API refuses
 * everything else (403 PASSWORD_CHANGE_REQUIRED) until it is replaced.
 */
export default function ChangePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token, role, passwordChanged, logout } = useAuth();

  if (!token || !role) return <Navigate to="/credentials/login" replace />;

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t("changePassword.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
            {t("errors.PASSWORD_CHANGE_REQUIRED")}
          </Typography>
          <ChangePasswordForm
            onDone={() => {
              passwordChanged();
              navigate("/", { replace: true });
            }}
          />
          <Box sx={{ textAlign: "center", mt: 2 }}>
            <Link component="button" type="button" variant="body2" onClick={logout} sx={linkStyles}>
              {t("changePassword.signOut")}
            </Link>
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}
