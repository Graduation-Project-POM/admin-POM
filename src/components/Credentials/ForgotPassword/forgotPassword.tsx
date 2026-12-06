import { useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Alert, Link,
  CircularProgress,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles,
  formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { isAxiosError } from "axios";
import type { TFunction } from "i18next";
import { requestPasswordReset } from "../../../services/authService";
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

export default function ForgotPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim()) {
      setError(t("forgotPassword.emailRequired"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("forgotPassword.invalidEmail"));
      return;
    }

    setLoading(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t, t("forgotPassword.requestFailed")));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t("forgotPassword.title")}
          </Typography>

          <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
            {t("forgotPassword.subtitle")}
          </Typography>

          {error && (
            <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
              {error}
            </Alert>
          )}

          {sent ? (
            <Box sx={formStyles}>
              {/* Same message whether or not the email is registered. */}
              <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                {t("forgotPassword.sentMessage", { email: email.trim() })}
              </Alert>

              <Button
                fullWidth
                variant="contained"
                sx={buttonStyles}
                onClick={() => navigate("/credentials/login")}
              >
                {t("forgotPassword.backToLoginButton")}
              </Button>

              <Box sx={{ textAlign: "center", mt: 2 }}>
                <Typography variant="body2" color="text.secondary">
                  {t("forgotPassword.didNotGetEmail")}{" "}
                  <Link
                    component="button" type="button" variant="body2"
                    onClick={() => setSent(false)}
                    sx={linkStyles}
                  >
                    {t("forgotPassword.tryAgainLink")}
                  </Link>
                </Typography>
              </Box>
            </Box>
          ) : (
            <Box component="form" onSubmit={handleSubmit} sx={formStyles} noValidate>
              <TextField
                margin="normal" required fullWidth autoFocus
                id="email" name="email" type="email" autoComplete="email"
                label={t("forgotPassword.emailLabel")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                sx={textFieldStyles}
              />

              <Button
                type="submit" fullWidth variant="contained"
                sx={buttonStyles} disabled={loading}
              >
                {loading ? (
                  <CircularProgress size={24} color="inherit" />
                ) : (
                  t("forgotPassword.sendLinkButton")
                )}
              </Button>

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
            </Box>
          )}
        </Paper>
      </Box>
    </Container>
  );
}
