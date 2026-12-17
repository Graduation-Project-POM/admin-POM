import { useEffect, useMemo, useState } from "react";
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
import { activateAccount, getLinkStatus, resetPassword } from "../../../services/authService";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { LanguageToggle } from "../../common/LanguageToggle";

/**
 * Opened from an e-mailed link: /reset-password?token=... (mode "reset") or
 * /activate-account?token=... (mode "activate", an account created by an
 * administrator). Both choose a password, then go to sign-in.
 *
 * On opening, the page asks whether the link can still be used. The form is shown only
 * then; a link that was already used or is no longer valid shows just the message.
 */
export default function ResetPassword({ mode = "reset" }: { mode?: "reset" | "activate" }) {
  const k = mode === "activate" ? "activateAccount" : "resetPassword";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const token = searchParams.get("token") ?? "";
  // "done": an activation link whose account is already activated.
  const [linkState, setLinkState] = useState<"checking" | "valid" | "done" | "invalid">(token ? "checking" : "invalid");
  const linkIsValid = linkState === "valid";

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getLinkStatus(token, mode)
      .then((status) => !cancelled && setLinkState(status))
      // The check could not be made (e.g. no connection): show the form; using the link
      // still checks everything.
      .catch(() => !cancelled && setLinkState("valid"));
    return () => {
      cancelled = true;
    };
  }, [token, mode]);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [success, setSuccess] = useState(false);
  const { run, pending: loading } = useAsyncAction();

  const values = useMemo(() => ({ password, confirmPassword }), [password, confirmPassword]);
  const rules = useMemo<ValidationRules<{ password: string; confirmPassword: string }>>(() => ({
    password: (v) =>
      !v ? t("resetPassword.allFieldsRequired")
      : v.length < 8 ? t("resetPassword.passwordShortError") : undefined,
    confirmPassword: (v, all) =>
      !v ? t("resetPassword.allFieldsRequired")
      : v !== all.password ? t("resetPassword.passwordMismatchError") : undefined,
  }), [t]);
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || success || !validation.validateAll()) return;

    const result = await run(
      async () => {
        if (mode === "activate") await activateAccount(token, password);
        else await resetPassword({ token, newPassword: password });
      },
      {
        errorFallback: t(`${k}.resetFailed`),
        success: t(`${k}.successMessage`),
        fields: ["password", "confirmPassword"],
        fieldAliases: { newPassword: "password" },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (!result.ok) return; // The entered passwords stay; the user can retry.
    setSuccess(true);
    setTimeout(() => navigate("/credentials/login"), 3000);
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
            {t(`${k}.title`)}
          </Typography>

          {linkState !== "checking" && linkState !== "done" && (
            <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
              {linkIsValid
                ? t(`${k}.subtitle`)
                : t("resetPassword.invalidLinkSubtitle")}
            </Typography>
          )}

          {linkState === "checking" ? (
            <CircularProgress sx={{ mt: 2 }} />
          ) : linkState === "done" ? (
            <Box sx={formStyles}>
              <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                {t("activateAccount.alreadyActivatedMessage")}
              </Alert>
              <Button fullWidth variant="contained" sx={buttonStyles} onClick={() => navigate("/credentials/login")}>
                {t("forgotPassword.backToLoginButton")}
              </Button>
            </Box>
          ) : !linkIsValid ? (
            <Box sx={formStyles}>
              <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
                {t(`${k}.invalidLinkMessage`)}
              </Alert>
              <Button
                fullWidth variant="contained" sx={buttonStyles}
                onClick={() => navigate(mode === "activate" ? "/credentials/login" : "/credentials/forgot-password")}
              >
                {t(`${k}.requestNewLinkButton`)}
              </Button>
            </Box>
          ) : (
            <>
              {success && (
                <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                  {t(`${k}.successMessage`)}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit} sx={formStyles} noValidate>
                <TextField
                  margin="normal" required fullWidth autoFocus
                  name="password" id="field-password" autoComplete="new-password"
                  label={t("resetPassword.newPasswordLabel")}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={validation.handleBlur}
                  error={!!errors.password}
                  sx={textFieldStyles}
                  helperText={errors.password ?? t("signup.passwordHelper")}
                  disabled={success}
                  slotProps={visibilityAdornment(showPassword, () => setShowPassword(!showPassword))}
                />

                <TextField
                  margin="normal" required fullWidth
                  name="confirmPassword" id="field-confirmPassword" autoComplete="new-password"
                  label={t("resetPassword.confirmPasswordLabel")}
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onBlur={validation.handleBlur}
                  error={!!errors.confirmPassword}
                  helperText={errors.confirmPassword}
                  sx={textFieldStyles}
                  disabled={success}
                  slotProps={visibilityAdornment(showConfirmPassword, () => setShowConfirmPassword(!showConfirmPassword))}
                />

                <Button
                  type="submit" fullWidth variant="contained"
                  sx={buttonStyles} loading={loading} disabled={success}
                >
                  {t(`${k}.resetButton`)}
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
