import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Paper, Stack, TextField, Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { ChangePasswordForm } from "../../../components/Credentials/ChangePassword/changePassword";
import {
  endSession, getSessions, logoutAllDevices, requestOwnEmailChange, type SessionInfo,
} from "../../../services/authService";
import { useAuth } from "../../../services/AuthContext";
import { DisplayError, getApiErrorCode, getApiErrorMessage } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";

// "emailPassword", not "currentPassword": the change-password form on this page already uses that field id.
interface EmailChangeValues {
  newEmail: string;
  emailPassword: string;
}
const EMAIL_FIELDS: (keyof EmailChangeValues)[] = ["newEmail", "emailPassword"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
import { neutral, radius } from "../../../theme";

const sectionSx = {
  p: 3,
  mb: 3,
  borderRadius: `${radius.md}px`,
  border: `1px solid ${neutral[200]}`,
};

/** Change password, change e-mail address (by confirmation link) and signed-in devices. */
export default function AccountSettingsPage() {
  const { t, i18n } = useTranslation();
  const { logout } = useAuth();

  const [emailValues, setEmailValues] = useState<EmailChangeValues>({ newEmail: "", emailPassword: "" });
  const emailAction = useAsyncAction();
  const emailBusy = emailAction.pending;
  const emailRules = useMemo<ValidationRules<EmailChangeValues>>(() => ({
    newEmail: (v) => (!EMAIL_RE.test(v.trim()) ? t("errors.INVALID_EMAIL") : undefined),
    emailPassword: (v) => (!v ? t("errors.PASSWORD_REQUIRED") : undefined),
  }), [t]);
  const emailValidation = useFormValidation(emailValues, emailRules);

  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  // Only for a failed load of the list (the section has nothing to show then).
  const [sessionsError, setSessionsError] = useState("");
  const [sessionBusy, setSessionBusy] = useState(false);

  const loadSessions = useCallback(async () => {
    setSessionsError("");
    try {
      setSessions(await getSessions());
    } catch (err) {
      setSessionsError(getApiErrorMessage(err, t("settings.sessions.loadFailed")));
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    getSessions()
      .then((list) => active && setSessions(list))
      .catch((err) => active && setSessionsError(getApiErrorMessage(err, t("settings.sessions.loadFailed"))));
    return () => {
      active = false;
    };
  }, [t]);

  const submitEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailBusy || !emailValidation.validateAll()) return;
    const result = await emailAction.run(
      async () => {
        try {
          await requestOwnEmailChange(emailValues.newEmail.trim(), emailValues.emailPassword);
        } catch (err) {
          // Here INVALID_CREDENTIALS means the current password is wrong: mark that field.
          if (getApiErrorCode(err) === "INVALID_CREDENTIALS") {
            const message = t("settings.validation.currentPasswordWrong");
            throw new DisplayError(message, { fieldErrors: { emailPassword: message }, cause: err });
          }
          throw err;
        }
      },
      {
        errorFallback: t("settings.email.failed"),
        // Neutral answer: never states whether the address is already used.
        success: t("settings.email.pending"),
        fields: EMAIL_FIELDS,
        fieldAliases: { email: "newEmail", currentPassword: "emailPassword" },
        onFieldErrors: emailValidation.setServerErrors,
      },
    );
    if (!result.ok) return; // The entered values stay.
    setEmailValues({ newEmail: "", emailPassword: "" });
    emailValidation.reset();
  };

  const signOutDevice = async (s: SessionInfo) => {
    if (s.isCurrent) return logout();
    if (sessionBusy) return;
    setSessionBusy(true);
    try {
      await endSession(s.id);
      notify.success(t("settings.sessions.ended"));
    } catch (err) {
      notify.apiError(err, t("settings.sessions.endFailed"));
      setSessionBusy(false);
      return;
    }
    // Ended: refresh outside the try so a failed reload is not reported as a failed sign-out.
    await loadSessions();
    setSessionBusy(false);
  };

  const signOutEverywhere = async () => {
    setSessionBusy(true);
    try {
      await logoutAllDevices();
    } catch {
      // Signing this device out below is what matters to the user.
    } finally {
      setSessionBusy(false);
      logout();
    }
  };

  const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleString(i18n.language === "ar" ? "ar" : "en-GB") : "—";

  return (
    <Box sx={{ py: 2, maxWidth: 760 }}>
      <Typography variant="h4" component="h1" sx={{ mb: 4 }}>
        {t("settings.title")}
      </Typography>

      <Paper elevation={0} sx={sectionSx}>
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          {t("changePassword.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t("settings.password.hint")}
        </Typography>
        {/* The form shows its own success toast. Other devices were signed out: refresh the list. */}
        <ChangePasswordForm onDone={() => void loadSessions()} />
      </Paper>

      <Paper elevation={0} sx={sectionSx}>
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          {t("settings.email.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t("settings.email.hint")}
        </Typography>
        <Box component="form" onSubmit={submitEmailChange} noValidate>
          <TextField
            margin="normal" fullWidth type="email" autoComplete="email"
            id="field-newEmail" name="newEmail"
            label={t("settings.email.newLabel")} value={emailValues.newEmail}
            onChange={(e) => setEmailValues((v) => ({ ...v, newEmail: e.target.value }))}
            onBlur={emailValidation.handleBlur}
            error={!!emailValidation.errors.newEmail} helperText={emailValidation.errors.newEmail}
            slotProps={{ htmlInput: { dir: "ltr", maxLength: 256 } }}
          />
          <TextField
            margin="normal" fullWidth type="password" autoComplete="current-password"
            id="field-emailPassword" name="emailPassword"
            label={t("changePassword.currentLabel")} value={emailValues.emailPassword}
            onChange={(e) => setEmailValues((v) => ({ ...v, emailPassword: e.target.value }))}
            onBlur={emailValidation.handleBlur}
            error={!!emailValidation.errors.emailPassword} helperText={emailValidation.errors.emailPassword}
          />
          <Button type="submit" variant="contained" sx={{ mt: 1 }} loading={emailBusy}>
            {t("settings.email.submit")}
          </Button>
        </Box>
      </Paper>

      <Paper elevation={0} sx={sectionSx}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 2 }}>
          <Typography variant="h6" component="h2">
            {t("settings.sessions.title")}
          </Typography>
          <Button variant="outlined" color="error" onClick={() => void signOutEverywhere()} disabled={sessionBusy}>
            {t("settings.sessions.signOutAll")}
          </Button>
        </Box>
        {sessionsError && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={<Button color="inherit" size="small" onClick={() => void loadSessions()}>{t("common.retry")}</Button>}
          >
            {sessionsError}
          </Alert>
        )}
        {sessions === null && !sessionsError ? (
          <CircularProgress size={24} />
        ) : (
          <Stack spacing={1.5}>
            {(sessions ?? []).map((s) => (
              <Box
                key={s.id}
                sx={{
                  display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap",
                  p: 1.5, borderRadius: `${radius.md}px`, border: `1px solid ${neutral[200]}`,
                }}
              >
                <Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {s.isCurrent && <Chip size="small" color="primary" label={t("settings.sessions.current")} />}
                    <Typography component="span" sx={{ fontWeight: 600 }} dir="ltr">
                      {s.deviceLabel || t("settings.sessions.unknownDevice")}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("settings.sessions.lastUsed", { date: formatDate(s.lastUsedAt ?? s.createdAt) })}
                  </Typography>
                </Box>
                <Button size="small" variant="text" color="error" disabled={sessionBusy} onClick={() => void signOutDevice(s)}>
                  {t("settings.sessions.end")}
                </Button>
              </Box>
            ))}
          </Stack>
        )}
      </Paper>
    </Box>
  );
}
