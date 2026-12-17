import { useEffect, useRef, useState } from "react";
import { Box, Button, Typography, Paper, Container, Alert, CircularProgress } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { containerStyles, paperStyles, titleStyles, subtitleStyles, formStyles, buttonStyles } from "../authStyle";
import { confirmEmailChange, getLinkStatus, verifyEmail } from "../../../services/authService";
import { getApiErrorMessage, parseApiError } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { LanguageToggle } from "../../common/LanguageToggle";
import { useAuth } from "../../../services/AuthContext";

/**
 * Opened from an e-mailed link: /verify-email?token=... (mode "verify") or
 * /confirm-email-change?token=... (mode "emailChange").
 *
 * Opening the page changes nothing: mail scanners and link previews open links
 * automatically, so the token is sent (POST) only when the person presses the
 * confirm button, and only once. The page then shows the result.
 *
 * On opening, the page asks whether the link can still be used. The button is shown
 * only then; a link that was already used (address already confirmed) or is no longer
 * valid shows just the message.
 */
export default function LinkConfirm({ mode }: { mode: "verify" | "emailChange" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token: sessionToken, logout } = useAuth();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const k = mode === "verify" ? "verifyEmail" : "confirmEmailChange";

  const [state, setState] = useState<"checking" | "ready" | "working" | "done" | "failed">(token ? "checking" : "failed");
  const [error, setError] = useState("");
  const [alreadyConfirmed, setAlreadyConfirmed] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getLinkStatus(token, mode === "verify" ? "verify" : "emailChange")
      .then((status) => {
        if (cancelled) return;
        if (status === "valid") setState("ready");
        else if (status === "done") {
          setAlreadyConfirmed(true);
          setState("done");
        } else setState("failed");
      })
      // The check could not be made (e.g. no connection): show the button; using the link
      // still checks everything.
      .catch(() => !cancelled && setState("ready"));
    return () => {
      cancelled = true;
    };
  }, [token, mode]);

  const confirm = () => {
    // Links are single-use: never send the same token twice (double clicks included).
    if (!token || sent.current) return;
    sent.current = true;
    setState("working");
    (mode === "verify" ? verifyEmail(token) : confirmEmailChange(token))
      .then((result) => {
        setAlreadyConfirmed(mode === "verify" && "alreadyConfirmed" in result && Boolean(result.alreadyConfirmed));
        setState("done");
        // A changed address ends every session; sign this device out locally too.
        if (mode === "emailChange" && sessionToken) logout();
      })
      .catch((err) => {
        // No answer at all (offline, server down): the link was not used, so the
        // button comes back for a retry and the problem is shown as a toast.
        if (parseApiError(err, "").kind === "network") {
          sent.current = false;
          setState("ready");
          notify.apiError(err, t(`${k}.failed`));
          return;
        }
        // The server refused the link: that is this page's result, shown in place.
        setError(getApiErrorMessage(err, t(`${k}.failed`)));
        setState("failed");
      });
  };

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t(`${k}.title`)}
          </Typography>

          {state === "ready" && (
            <Box sx={formStyles}>
              <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
                {t(`${k}.prompt`)}
              </Typography>
              <Button fullWidth variant="contained" sx={buttonStyles} onClick={confirm}>
                {t(`${k}.confirmButton`)}
              </Button>
            </Box>
          )}

          {state === "checking" && <CircularProgress sx={{ mt: 2 }} />}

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
                {alreadyConfirmed ? t("verifyEmail.alreadyConfirmedMessage") : t(`${k}.successMessage`)}
              </Alert>
              <Button fullWidth variant="contained" sx={buttonStyles} onClick={() => navigate("/credentials/login")}>
                {t("forgotPassword.backToLoginButton")}
              </Button>
            </Box>
          )}

          {state === "failed" && (
            <Box sx={formStyles}>
              <Alert severity="error" sx={{ width: "100%", mb: 2 }}>
                {error || t("errors.INVALID_OR_EXPIRED_LINK")}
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
