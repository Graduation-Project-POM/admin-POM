import { useMemo, useState } from "react";
import {
  Box,
  Button,
  TextField,
  Typography,
  Paper,
  Container,
  Alert,
  Link,
  InputAdornment,
  IconButton,
} from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  containerStyles,
  paperStyles,
  titleStyles,
  subtitleStyles,
  formStyles,
  textFieldStyles,
  buttonStyles,
  linkStyles,
} from "../authStyle";
import { AUTH_NOTICE_KEY, CHANGE_PASSWORD_PATH, loginUser } from "../../../services/authService";
import { useAuth } from "../../../services/AuthContext";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation } from "../../../hooks/useFormValidation";
import { LanguageToggle } from "../../common/LanguageToggle";

export default function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login } = useAuth();

  const [userName, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const { run, pending } = useAsyncAction();
  // Why the previous session ended (set when the app sent the user here). Shown once.
  const [notice] = useState(() => {
    const code = sessionStorage.getItem(AUTH_NOTICE_KEY);
    sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return code ? t(`errors.${code}`, { defaultValue: t("errors.SESSION_ENDED") }) : "";
  });

  const values = useMemo(() => ({ userName, password }), [userName, password]);
  const rules = useMemo(() => {
    const required = t("login.validationRequired", { defaultValue: "Username and password are required" });
    return {
      userName: (v: string) => (!v ? required : undefined),
      password: (v: string) => (!v ? required : undefined),
    };
  }, [t]);
  const validation = useFormValidation(values, rules);
  const { errors } = validation;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending || !validation.validateAll()) return;

    // A wrong user name or password is shown as a toast; the entered user name stays.
    const result = await run(() => loginUser(userName, password), {
      errorFallback: t("login.loginFailed"),
    });
    if (!result.ok) return;
    const response = result.data;

    login({
      token: response.accessToken,
      refreshToken: response.refreshToken,
      role: response.role,
      userName: response.userName,
      trainerId: response.trainerId ?? null,
      mustChangePassword: Boolean(response.mustChangePassword),
    });

    if (response.mustChangePassword) navigate(CHANGE_PASSWORD_PATH);
    else if (response.role === "Admin") navigate("/admin/dashboard");
    else if (response.role === "Trainer") navigate("/trainer/dashboard");
    else navigate("/student/dashboard");
  };

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t("login.welcomeBackTitle")}
          </Typography>

          <Typography
            variant="body2"
            color="text.secondary"
            sx={subtitleStyles}
          >
            {t("login.welcomeBackSubtitle")}
          </Typography>

          {/* Why the previous session ended: page content, shown once. */}
          {notice && (
            <Alert severity="info" sx={{ width: "100%", mb: 2 }}>
              {notice}
            </Alert>
          )}

          <Box component="form" onSubmit={handleLogin} sx={formStyles} noValidate>
            <TextField
              margin="normal"
              required
              fullWidth
              id="field-userName"
              name="userName"
              autoComplete="username"
              label={t("login.usernameLabel")}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              onBlur={validation.handleBlur}
              error={!!errors.userName}
              helperText={errors.userName}
              sx={textFieldStyles}
            />

            <TextField
              margin="normal"
              required
              fullWidth
              name="password"
              id="field-password"
              autoComplete="current-password"
              label={t("login.passwordLabel")}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={validation.handleBlur}
              error={!!errors.password}
              helperText={errors.password}
              sx={textFieldStyles}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={t("login.togglePasswordVisibility")}
                        onClick={() => setShowPassword(!showPassword)}
                        edge="end"
                      >
                        {showPassword ? <Visibility /> : <VisibilityOff />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
              <Link
                component="button"
                type="button"
                variant="body2"
                onClick={() => navigate("/credentials/forgot-password")}
                sx={linkStyles}
              >
                {t("login.forgotPasswordLink")}
              </Link>
            </Box>

            <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 0.5 }}>
              <Link
                component="button"
                type="button"
                variant="body2"
                onClick={() => navigate("/credentials/resend-verification")}
                sx={linkStyles}
              >
                {t("login.resendConfirmationLink")}
              </Link>
            </Box>

            <Button
              type="submit"
              fullWidth
              variant="contained"
              sx={buttonStyles}
              loading={pending}
            >
              {t("login.signInButton")}
            </Button>

            <Box sx={{ textAlign: "center", mt: 2 }}>
              <Typography variant="body2" color="text.secondary">
                {t("login.noAccountQuestion")}{" "}
                <Link
                  component="button"
                  type="button"
                  variant="body2"
                  onClick={() => navigate("/credentials/signup")}
                  sx={linkStyles}
                >
                  {t("login.signUpLink")}
                </Link>
              </Typography>
            </Box>
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}
