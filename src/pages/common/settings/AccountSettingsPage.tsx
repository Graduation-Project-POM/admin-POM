import { useCallback, useEffect, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Paper, Stack, TextField, Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { ChangePasswordForm } from "../../../components/Credentials/ChangePassword/changePassword";
import {
  endSession, getSessions, logoutAllDevices, requestOwnEmailChange, type SessionInfo,
} from "../../../services/authService";
import { useAuth } from "../../../services/AuthContext";
import { getApiErrorMessage } from "../../../utils/apiError";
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

  const [passwordDone, setPasswordDone] = useState("");

  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailResult, setEmailResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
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
    setEmailResult(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setEmailResult({ ok: false, text: t("errors.INVALID_EMAIL") });
      return;
    }
    if (!emailPassword) {
      setEmailResult({ ok: false, text: t("errors.PASSWORD_REQUIRED") });
      return;
    }
    setEmailBusy(true);
    try {
      await requestOwnEmailChange(newEmail.trim(), emailPassword);
      // Neutral answer: never states whether the address is already used.
      setEmailResult({ ok: true, text: t("settings.email.pending") });
      setNewEmail("");
      setEmailPassword("");
    } catch (err) {
      setEmailResult({ ok: false, text: getApiErrorMessage(err, t("settings.email.failed")) });
    } finally {
      setEmailBusy(false);
    }
  };

  const signOutDevice = async (s: SessionInfo) => {
    if (s.isCurrent) return logout();
    setSessionBusy(true);
    try {
      await endSession(s.id);
      await loadSessions();
    } catch (err) {
      setSessionsError(getApiErrorMessage(err, t("settings.sessions.endFailed")));
    } finally {
      setSessionBusy(false);
    }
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
        {passwordDone && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setPasswordDone("")}>
            {passwordDone}
          </Alert>
        )}
        <ChangePasswordForm
          onDone={(message) => {
            setPasswordDone(message);
            void loadSessions();
          }}
        />
      </Paper>

      <Paper elevation={0} sx={sectionSx}>
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          {t("settings.email.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t("settings.email.hint")}
        </Typography>
        {emailResult && (
          <Alert severity={emailResult.ok ? "success" : "error"} sx={{ mb: 2 }}>
            {emailResult.text}
          </Alert>
        )}
        <Box component="form" onSubmit={submitEmailChange} noValidate>
          <TextField
            margin="normal" fullWidth type="email" autoComplete="email"
            label={t("settings.email.newLabel")} value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            slotProps={{ htmlInput: { dir: "ltr", maxLength: 256 } }}
          />
          <TextField
            margin="normal" fullWidth type="password" autoComplete="current-password"
            label={t("changePassword.currentLabel")} value={emailPassword}
            onChange={(e) => setEmailPassword(e.target.value)}
          />
          <Button type="submit" variant="contained" sx={{ mt: 1 }} disabled={emailBusy}>
            {emailBusy ? <CircularProgress size={20} color="inherit" /> : t("settings.email.submit")}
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
        {sessionsError && <Alert severity="error" sx={{ mb: 2 }}>{sessionsError}</Alert>}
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
