import { useMemo, useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Alert, Link,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles,
  formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { requestPasswordReset, resendVerification } from "../../../services/authService";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation } from "../../../hooks/useFormValidation";
import { LanguageToggle } from "../../common/LanguageToggle";

/**
 * E-mail form for a link: a password reset (default) or a new confirmation link
 * (mode="verification"). The answer is the same whether or not the address exists.
 */
export default function ForgotPassword({ mode = "reset" }: { mode?: "reset" | "verification" }) {
  const k = mode === "verification" ? "resendVerification" : "forgotPassword";
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { run, pending: loading } = useAsyncAction();

  const values = useMemo(() => ({ email }), [email]);
  const rules = useMemo(() => ({
    email: (v: string) =>
      !v.trim() ? t("forgotPassword.emailRequired")
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? t("forgotPassword.invalidEmail") : undefined,
  }), [t]);
  const validation = useFormValidation(values, rules);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !validation.validateAll()) return;
    const result = await run(
      () => (mode === "verification" ? resendVerification : requestPasswordReset)(email.trim()),
      {
        errorFallback: t(`${k}.requestFailed`),
        fields: ["email"],
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (result.ok) setSent(true);
  };

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t(`${k}.title`)}
          </Typography>

          <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
            {t(`${k}.subtitle`)}
          </Typography>

          {sent ? (
            <Box sx={formStyles}>
              {/* Same message whether or not the email is registered. */}
              <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                {t(`${k}.sentMessage`, { email: email.trim() })}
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
                id="field-email" name="email" type="email" autoComplete="email"
                label={t("forgotPassword.emailLabel")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={validation.handleBlur}
                error={!!validation.errors.email}
                helperText={validation.errors.email}
                slotProps={{ htmlInput: { dir: "ltr" } }}
                sx={textFieldStyles}
              />

              <Button
                type="submit" fullWidth variant="contained"
                sx={buttonStyles} loading={loading}
              >
                {t(`${k}.sendLinkButton`)}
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
