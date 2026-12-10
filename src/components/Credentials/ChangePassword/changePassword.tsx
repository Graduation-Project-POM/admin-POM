import { useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Alert, Link, CircularProgress,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles, formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { changeOwnPassword } from "../../../services/authService";
import { getApiErrorMessage } from "../../../utils/apiError";
import { LanguageToggle } from "../../common/LanguageToggle";
import { useAuth } from "../../../services/AuthContext";

/** Current password plus a new one (twice). Calls onDone after a successful change. */
export function ChangePasswordForm({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!current || !next || !confirm) return setError(t("changePassword.allFieldsRequired"));
    if (next.length < 8) return setError(t("resetPassword.passwordShortError"));
    if (next !== confirm) return setError(t("resetPassword.passwordMismatchError"));
    if (next === current) return setError(t("errors.PASSWORD_UNCHANGED"));

    setLoading(true);
    try {
      await changeOwnPassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      onDone(t("changePassword.successMessage"));
    } catch (err) {
      setError(getApiErrorMessage(err, t("changePassword.failed")));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleSubmit} sx={formStyles} noValidate>
      {error && (
        <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
          {error}
        </Alert>
      )}
      <TextField
        margin="normal" required fullWidth autoFocus type="password" autoComplete="current-password"
        label={t("changePassword.currentLabel")} value={current}
        onChange={(e) => setCurrent(e.target.value)} sx={textFieldStyles}
      />
      <TextField
        margin="normal" required fullWidth type="password" autoComplete="new-password"
        label={t("resetPassword.newPasswordLabel")} value={next} helperText={t("signup.passwordHelper")}
        onChange={(e) => setNext(e.target.value)} sx={textFieldStyles}
      />
      <TextField
        margin="normal" required fullWidth type="password" autoComplete="new-password"
        label={t("resetPassword.confirmPasswordLabel")} value={confirm}
        onChange={(e) => setConfirm(e.target.value)} sx={textFieldStyles}
      />
      <Button type="submit" fullWidth variant="contained" sx={buttonStyles} disabled={loading}>
        {loading ? <CircularProgress size={24} color="inherit" /> : t("changePassword.submit")}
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
