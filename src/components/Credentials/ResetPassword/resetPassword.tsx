import { useEffect, useState } from "react";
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
import { getApiErrorMessage } from "../../../utils/apiError";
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
      if (mode === "activate") await activateAccount(token, password);
      else await resetPassword({ token, newPassword: password });
      setSuccess(t(`${k}.successMessage`));
      setTimeout(() => navigate("/credentials/login"), 3000);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t(`${k}.resetFailed`)));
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
                    t(`${k}.resetButton`)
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
