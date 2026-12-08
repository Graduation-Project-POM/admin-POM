import { useEffect, useRef, useState } from "react";
import { Box, Button, Typography, Paper, Container, Alert, CircularProgress } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { containerStyles, paperStyles, titleStyles, subtitleStyles, formStyles, buttonStyles } from "../authStyle";
import { confirmEmailChange, verifyEmail } from "../../../services/authService";
import { getApiErrorMessage } from "../../../utils/apiError";
import { LanguageToggle } from "../../common/LanguageToggle";
import { useAuth } from "../../../services/AuthContext";

/**
 * Opened from an e-mailed link that needs no input: /verify-email?token=...
 * (mode "verify") or /confirm-email-change?token=... (mode "emailChange").
 * The token is sent once; the page then shows the result.
 */
export default function LinkConfirm({ mode }: { mode: "verify" | "emailChange" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token: sessionToken, logout } = useAuth();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const k = mode === "verify" ? "verifyEmail" : "confirmEmailChange";

  const [state, setState] = useState<"working" | "done" | "failed">(token ? "working" : "failed");
  const [error, setError] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    // Links are single-use: never send the same token twice (StrictMode runs effects twice).
    if (!token || sent.current) return;
    sent.current = true;
    (mode === "verify" ? verifyEmail(token) : confirmEmailChange(token))
      .then(() => {
        setState("done");
        // A changed address ends every session; sign this device out locally too.
        if (mode === "emailChange" && sessionToken) logout();
      })
      .catch((err) => {
        setError(getApiErrorMessage(err, t(`${k}.failed`)));
        setState("failed");
      });
  }, [token, mode, k, t, sessionToken, logout]);

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t(`${k}.title`)}
          </Typography>

          {state === "working" && (
            <>
              <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
                {t(`${k}.working`)}
              </Typography>
              <CircularProgress sx={{ mt: 2 }} />
            </>
          )}

          {state === "done" && (
            <Box sx={formStyles}>
              <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
                {t(`${k}.successMessage`)}
              </Alert>
              <Button fullWidth variant="contained" sx={buttonStyles} onClick={() => navigate("/credentials/login")}>
                {t("forgotPassword.backToLoginButton")}
              </Button>
            </Box>
          )}

          {state === "failed" && (
            <Box sx={formStyles}>
              <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
                {token ? error : t("errors.INVALID_OR_EXPIRED_LINK")}
              </Alert>
              {mode === "verify" ? (
                <Button
                  fullWidth
                  variant="contained"
                  sx={buttonStyles}
                  onClick={() => navigate("/credentials/resend-verification")}
                >
                  {t("resendVerification.sendLinkButton")}
                </Button>
              ) : (
                <Button fullWidth variant="contained" sx={buttonStyles} onClick={() => navigate("/")}>
                  {t("confirmEmailChange.back")}
                </Button>
              )}
            </Box>
          )}
        </Paper>
      </Box>
    </Container>
  );
}
