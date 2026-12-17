import { useMemo, useState } from "react";
import {
  Box, Button, TextField, Typography, Paper, Container, Alert, Link,
  InputAdornment, IconButton,
} from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  containerStyles, paperStyles, titleStyles, subtitleStyles,
  formStyles, textFieldStyles, buttonStyles, linkStyles,
} from "../authStyle";
import { signupUser } from "../../../services/authService";
import { RoleId } from "../../../services/userService";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";

interface SignupValues {
  firstName: string;
  lastName: string;
  userName: string;
  email: string;
  password: string;
  confirmPassword: string;
}
const EMPTY: SignupValues = { firstName: "", lastName: "", userName: "", email: "", password: "", confirmPassword: "" };
const FIELDS = Object.keys(EMPTY) as (keyof SignupValues)[];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
import { LanguageToggle } from "../../common/LanguageToggle";

export default function Signup() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Public sign-up is for students only (trainer accounts are created by an
  // admin). New students wait for admin approval before they can log in.
  const [values, setValues] = useState<SignupValues>(EMPTY);
  const { firstName, lastName, userName, email, password } = values;
  const set = (name: keyof SignupValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((prev) => ({ ...prev, [name]: e.target.value }));

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const { run, pending } = useAsyncAction();
  const [success, setSuccess] = useState("");

  // The same checks as before, now per field and as the user goes.
  const rules = useMemo<ValidationRules<SignupValues>>(() => {
    const required = t("signup.fieldRequired");
    return {
      firstName: (v) =>
        !v ? required
        : v.trim().length < 2 ? t("signup.nameShortError", { defaultValue: "First and last name must be at least 2 characters" }) : undefined,
      lastName: (v) =>
        !v ? required
        : v.trim().length < 2 ? t("signup.nameShortError", { defaultValue: "First and last name must be at least 2 characters" }) : undefined,
      userName: (v) =>
        !v ? required
        : v.trim().length < 4 ? t("signup.usernameShortError", { defaultValue: "Username must be at least 4 characters" }) : undefined,
      email: (v) =>
        !v ? required
        : !EMAIL_RE.test(v) ? t("signup.invalidEmailError", { defaultValue: "Please enter a valid email address" }) : undefined,
      password: (v) =>
        !v ? required
        : v.length < 8 ? t("signup.passwordShortError", { defaultValue: "Password must be at least 8 characters" }) : undefined,
      confirmPassword: (v, all) =>
        v !== all.password ? t("signup.passwordMismatchError", { defaultValue: "Passwords do not match" }) : undefined,
    };
  }, [t]);
  const validation = useFormValidation(values, rules);
  const { errors } = validation;
  const fieldProps = (name: keyof SignupValues) => ({
    id: `field-${name}`,
    name,
    value: values[name],
    onChange: set(name),
    onBlur: validation.handleBlur,
    error: !!errors[name],
  });

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending || !validation.validateAll()) return;
    setSuccess("");

    const result = await run(
      () =>
        signupUser({
          firstName,
          middleName: "",
          lastName,
          email,
          userName,
          phoneNumber: null,
          gender: "female",
          profileImageUrl: "",
          password,
          roleID: RoleId.Student,
        }),
      {
        errorFallback: t("signup.signupFailed"),
        fields: FIELDS,
        onFieldErrors: validation.setServerErrors,
      },
    );
    // The same neutral answer whether or not these details were already used:
    // the next step is always the confirmation link sent by e-mail.
    if (result.ok) setSuccess(t("signup.accountCreated"));
  };

  return (
    <Container component="main" maxWidth="sm">
      <LanguageToggle floating />
      <Box sx={containerStyles}>
        <Paper elevation={3} sx={paperStyles}>
          <Typography component="h1" variant="h4" sx={titleStyles}>
            {t("signup.createAccountTitle")}
          </Typography>

          <Typography variant="body2" color="text.secondary" sx={subtitleStyles}>
            {t("signup.createAccountSubtitle")}
          </Typography>

          {/* The result of the sign-up, with its next step (a link), stays on the page. */}
          {success && (
            <Alert severity="success" sx={{ width: "100%", mb: 2 }}>
              {success}{" "}
              <Link
                component="button" type="button" variant="body2"
                onClick={() => navigate("/credentials/resend-verification")}
                sx={linkStyles}
              >
                {t("resendVerification.sendLinkButton")}
              </Link>
            </Alert>
          )}

          <Box component="form" onSubmit={handleSignup} sx={formStyles} noValidate>
            <TextField
              margin="normal" required fullWidth
              label={t("signup.firstNameLabel")}
              {...fieldProps("firstName")}
              helperText={errors.firstName}
              sx={textFieldStyles}
            />

            <TextField
              margin="normal" required fullWidth
              label={t("signup.lastNameLabel")}
              {...fieldProps("lastName")}
              helperText={errors.lastName}
              sx={textFieldStyles}
            />

            <TextField
              margin="normal" required fullWidth
              label={t("signup.usernameLabel")}
              autoComplete="username"
              {...fieldProps("userName")}
              helperText={errors.userName}
              sx={textFieldStyles}
            />

            <TextField
              margin="normal" required fullWidth
              autoComplete="email" type="email"
              label={t("signup.emailLabel")}
              {...fieldProps("email")}
              helperText={errors.email}
              slotProps={{ htmlInput: { dir: "ltr" } }}
              sx={textFieldStyles}
            />

            <TextField
              margin="normal" required fullWidth
              autoComplete="new-password"
              label={t("signup.passwordLabel")}
              type={showPassword ? "text" : "password"}
              {...fieldProps("password")}
              sx={textFieldStyles}
              helperText={errors.password ?? t("signup.passwordHelper")}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                        {showPassword ? <Visibility /> : <VisibilityOff />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            <TextField
              margin="normal" required fullWidth
              autoComplete="new-password"
              label={t("signup.confirmPasswordLabel")}
              type={showConfirmPassword ? "text" : "password"}
              {...fieldProps("confirmPassword")}
              helperText={errors.confirmPassword}
              sx={textFieldStyles}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowConfirmPassword(!showConfirmPassword)} edge="end">
                        {showConfirmPassword ? <Visibility /> : <VisibilityOff />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            <Button type="submit" fullWidth variant="contained" sx={buttonStyles} loading={pending}>
              {t("signup.signUpButton")}
            </Button>

            <Box sx={{ textAlign: "center", mt: 2 }}>
              <Typography variant="body2" color="text.secondary">
                {t("signup.alreadyHaveAccount")}{" "}
                <Link
                  component="button" type="button" variant="body2"
                  onClick={() => navigate("/credentials/login")}
                  sx={linkStyles}
                >
                  {t("signup.signInLink")}
                </Link>
              </Typography>
            </Box>
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}