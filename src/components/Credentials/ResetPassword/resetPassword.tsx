import { useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Alert, Link,
  InputAdornment, IconButton, CircularProgress,
} from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles,
  formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { isAxiosError } from "axios";
import type { TFunction } from "i18next";
import { resetPassword } from "../../../services/authService";
import { LanguageToggle } from "../../common/LanguageToggle";

interface ApiErrorBody {
  code?: string;
  message?: string;
  errors?: Record<string, string[]>;
}

function getApiErrorMessage(err: unknown, t: TFunction, fallback: string): string {
  const data = (isAxiosError(err) ? err.response?.data : undefined) as
    | ApiErrorBody
    | undefined;
  if (!data) return fallback;

  if (data.code && data.code !== "ERROR" && data.code !== "SERVER_ERROR") {
    return t(`errors.${data.code}`, { defaultValue: data.message || fallback });
  }

  if (data.errors) {
    const first = Object.values(data.errors)[0];
    if (Array.isArray(first) && first.length) return first[0] as string;
  }
  if (typeof data.message === "string") return data.message;
  return fallback;
}

/**
 * Opened from the emailed link: /credentials/reset-password?email=...&token=...
 */
export default function ResetPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const email = searchParams.get("email") ?? "";
  const token = searchParams.get("token") ?? "";
  const linkIsValid = Boolean(email && token);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!password || !confirmPassword) {
      setError(t("resetPassword.allFieldsRequired"));
      return;
    }
    if (password.length < 8) {
      setError(t("resetPassword.passwordShortError"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("resetPassword.passwordMismatchError"));
      return;
    }

    setLoading(true);
    try {
      await resetPassword({ email, token, newPassword: password });
      setSuccess(t("resetPassword.successMessage"));
      setTimeout(() => navigate("/credentials/login"), 3000);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t, t("resetPassword.resetFailed")));
    } finally {
      setLoading(false);
    }
  };

  const visibilityAdornment = (shown: boolean, toggle: () => void) => ({
    input: {
      endAdornment: (
        <InputAdornment position="end">
          <IconButton
            aria-label={t("login.togglePasswordVisibility")}
            onClick={toggle}
            edge="end"
          >
            {shown ? <Visibility /> : <VisibilityOff />}
          </IconButton>
        </InputAdornment>
      ),
    },
  });

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t("resetPassword.title")}
          </Typography>

          <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
            {linkIsValid
              ? t("resetPassword.subtitle", { email })
              : t("resetPassword.invalidLinkSubtitle")}
          </Typography>

          {!linkIsValid ? (
            <Box sx={formStyles}>
              <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
                {t("resetPassword.invalidLinkMessage")}
              </Alert>
              <Button
                fullWidth variant="contained" sx={buttonStyles}
                onClick={() => navigate("/credentials/forgot-password")}
              >
                {t("resetPassword.requestNewLinkButton")}
              </Button>
            </Box>
          ) : (
            <>
              {error && (
                <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
                  {error}
                </Alert>
              )}

              {success && (
                <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                  {success}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit} sx={formStyles}>
                <TextField
                  margin="normal" required fullWidth autoFocus
                  name="password" id="password" autoComplete="new-password"
                  label={t("resetPassword.newPasswordLabel")}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  sx={textFieldStyles}
                  helperText={t("signup.passwordHelper")}
                  disabled={Boolean(success)}
                  slotProps={visibilityAdornment(showPassword, () => setShowPassword(!showPassword))}
                />

                <TextField
                  margin="normal" required fullWidth
                  name="confirmPassword" id="confirmPassword" autoComplete="new-password"
                  label={t("resetPassword.confirmPasswordLabel")}
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  sx={textFieldStyles}
                  disabled={Boolean(success)}
                  slotProps={visibilityAdornment(showConfirmPassword, () => setShowConfirmPassword(!showConfirmPassword))}
                />

                <Button
                  type="submit" fullWidth variant="contained"
                  sx={buttonStyles} disabled={loading || Boolean(success)}
                >
                  {loading ? (
                    <CircularProgress size={24} color="inherit" />
                  ) : (
                    t("resetPassword.resetButton")
                  )}
                </Button>
              </Box>
            </>
          )}

          <Box sx={{ textAlign: "center", mt: 2 }}>
            <Typography variant="body2" color="text.secondary">
              {t("forgotPassword.rememberPassword")}{" "}
              <Link
                component="button" type="button" variant="body2"
                onClick={() => navigate("/credentials/login")}
                sx={linkStyles}
              >
                {t("forgotPassword.signInLink")}
              </Link>
            </Typography>
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}
