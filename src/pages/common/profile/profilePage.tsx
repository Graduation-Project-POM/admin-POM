import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Box,
  Typography,
  TextField,
  Button,
  Card,
  CardContent,
  Grid,
  Divider,
  Avatar,
  Chip,
} from "@mui/material";
import { Edit, Save } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { useAuth } from "../../../services/AuthContext";
import { StudentAcademicInfo } from "./StudentAcademicInfo";
import { getMyStudentProfile, type MyStudentProfile } from "../../../services/studentService";
import { getCurrentUser, updateCurrentUser, type BackendUser } from "../../../services/userService";
import { getMyTrainerProfile, updateMyTrainerProfile } from "../../../services/trainerService";
import { getApiErrorMessage } from "../../../utils/apiError";
import { notify } from "../../../components/common/notifications";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { ErrorState } from "../../../components/common/states";
import { brand, neutral, statusTone } from '../../../theme';

interface ProfileData {
  fullName: string;
  displayName: string;
  email: string;
  phone: string;
  specialization: string;
  bio: string;
}

const FORM_FIELDS: (keyof ProfileData)[] = ["fullName", "displayName", "email", "phone", "specialization", "bio"];
const PHONE_RE = /^[+0-9][0-9\s\-()]{6,}$/;

const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const { role } = useAuth();
  const isStudent = (role ?? "").toLowerCase() === "student";
  const isTrainer = (role ?? "").toLowerCase() === "trainer";

  const [profile, setProfile] = useState<ProfileData>({
    fullName: "",
    displayName: "",
    email: "",
    phone: "",
    specialization: "",
    bio: "",
  });
  const [loadedUser, setLoadedUser] = useState<BackendUser | null>(null);
  const [studentStats, setStudentStats] = useState<MyStudentProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, pending: saving } = useAsyncAction();
  const [isEditing, setIsEditing] = useState(false);
  // Data that arrives while the user is editing (a slow first load, or a reload after a
  // language switch) updates the stored copy only, never the fields being edited.
  const editingRef = useRef(false);
  const setEditing = (value: boolean) => {
    editingRef.current = value;
    setIsEditing(value);
  };
  // Trainers: the specialization comes from a second request. Editing starts only after it
  // has finished (loaded or failed), so it cannot overwrite what was typed.
  const [specState, setSpecState] = useState<"loading" | "ready" | "failed">("loading");
  const [loadedSpecialization, setLoadedSpecialization] = useState("");
  const profileReady = !!loadedUser && (!isTrainer || specState !== "loading");

  const applyUser = (u: BackendUser, force = false) => {
    setLoadedUser(u);
    if (editingRef.current && !force) return;
    // Merge (don't clobber the trainer's specialization, which is loaded separately).
    setProfile((prev) => ({
      ...prev,
      fullName: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim(),
      displayName: u.userName ?? "",
      email: u.email ?? "",
      phone: u.phoneNumber ?? "",
      bio: u.bio ?? "",
    }));
  };

  const loadProfile = useCallback(() => {
    getCurrentUser()
      .then(applyUser)
      .catch((err) => setLoadError(getApiErrorMessage(err, t("profile.loadError"))));
    // Trainers also have a Specialization (stored on the Trainer profile).
    if (isTrainer) {
      getMyTrainerProfile()
        .then((tr) => {
          const specialization = tr.specialization ?? "";
          setLoadedSpecialization(specialization);
          if (!editingRef.current) setProfile((prev) => ({ ...prev, specialization }));
          setSpecState("ready");
        })
        .catch((err) => {
          setSpecState("failed");
          notify.apiError(err, t("profile.notify.specializationLoadFailed"));
        });
    }
    if (isStudent) {
      getMyStudentProfile()
        .then(setStudentStats)
        .catch((err) => notify.apiError(err, t("profile.notify.statsLoadFailed")));
    }
  }, [t, isTrainer, isStudent]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleChange = (field: keyof ProfileData) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setProfile((prev) => ({ ...prev, [field]: event.target.value }));
  };

  // Checked as the user leaves each field and live after that (no requests).
  const rules = useMemo<ValidationRules<ProfileData>>(() => ({
    fullName: (value) => {
      const name = value.trim();
      const parts = name.split(/\s+/).filter(Boolean);
      if (!name) return t("profile.validation.fullNameRequired");
      if (parts.length < 2 || parts.some((p) => p.length < 2)) return t("profile.validation.fullNameInvalid");
    },
    displayName: (value) => {
      const username = value.trim();
      if (!username) return t("profile.validation.usernameRequired");
      if (username.length < 4) return t("profile.validation.usernameShort");
    },
    // The e-mail address is read-only here (changed from Account Settings).
    phone: (value) =>
      value.trim() && !PHONE_RE.test(value.trim()) ? t("profile.validation.phoneInvalid") : undefined,
    specialization: (value) =>
      isTrainer && !value.trim() ? t("profile.trainer.validation.specializationRequired") : undefined,
  }), [t, isTrainer]);
  const validation = useFormValidation(profile, rules);
  const { errors } = validation;

  const handleSave = async () => {
    if (!loadedUser || saving || !validation.validateAll()) return;

    const parts = profile.fullName.trim().split(/\s+/).filter(Boolean);
    const firstName = parts[0];
    const lastName = parts.slice(1).join(" ");
    const result = await run(
      async () => {
        await updateCurrentUser({
          firstName,
          middleName: loadedUser.middleName ?? "",
          lastName,
          // Read-only here: always send the stored address back unchanged.
          email: loadedUser.email,
          userName: profile.displayName.trim(),
          phoneNumber: profile.phone.trim() || undefined,
          gender: loadedUser.gender ?? undefined,
          profileImageUrl: loadedUser.profileImageUrl ?? "",
          bio: profile.bio,
        });
        // Trainers also persist their Specialization (separate Trainer profile).
        if (isTrainer) {
          await updateMyTrainerProfile(profile.specialization.trim());
        }
      },
      {
        errorFallback: t("profile.saveError"),
        success: t("profile.saved"),
        fields: FORM_FIELDS,
        fieldAliases: { userName: "displayName", firstName: "fullName", lastName: "fullName", phoneNumber: "phone" },
        onFieldErrors: validation.setServerErrors,
      },
    );
    if (!result.ok) return; // Stay in edit mode with the entered values.
    if (isTrainer) setLoadedSpecialization(profile.specialization.trim());
    setEditing(false);
    validation.reset();
    // Saved. Re-read the stored values; if that fails the entered values stay on screen.
    getCurrentUser().then(applyUser).catch(() => undefined);
  };

  const handleCancel = () => {
    if (saving) return;
    if (loadedUser) applyUser(loadedUser, true);
    if (isTrainer) setProfile((prev) => ({ ...prev, specialization: loadedSpecialization }));
    validation.reset();
    setEditing(false);
  };

  const fieldSx = {
    "& .MuiOutlinedInput-root": { borderRadius: "12px", backgroundColor: neutral[0] },
    // Student view: keep read-only values legible instead of washed-out grey.
    ...(isStudent && {
      "& .MuiOutlinedInput-root.Mui-disabled": { backgroundColor: neutral[50] },
      "& .MuiOutlinedInput-root.Mui-disabled fieldset": { borderColor: neutral[200] },
      "& .MuiInputBase-input.Mui-disabled": { WebkitTextFillColor: neutral[800] },
      "& .MuiInputLabel-root.Mui-disabled": { color: neutral[500] },
    }),
  };
  const fullNameTrimmed = profile.fullName.trim();
  const headerName = isStudent ? fullNameTrimmed || profile.displayName : profile.displayName;
  const roleLabel = isStudent ? t("profile.roles.student") : role;

  return (
    <Box
      sx={{
        p: { xs: 2, sm: 3, md: 4 },
        backgroundColor: neutral[50],
        minHeight: "100vh",
      }}
    >
      <Box sx={{ mb: 4 }}>
        <Typography
          variant="h4"
          sx={{ fontWeight: 800, color: neutral[900], letterSpacing: "-0.02em", mb: 1 }}
        >
          {t("profile.title")}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
          <Typography
            variant="body1"
            sx={{ color: neutral[500], borderInlineStart: `3px solid ${brand[500]}`, paddingInlineStart: 2, fontWeight: 500 }}
          >
            {t("profile.subtitle")}
          </Typography>
        </Box>
      </Box>

      <Grid container spacing={4}>
        <Grid size={{ xs: 12, md: 10 }}>
          <Card
            sx={{
              borderRadius: "20px",
              border: `1px solid ${neutral[200]}`,
              boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
              overflow: "visible",
            }}
          >
            <CardContent sx={{ p: 3 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 3, flexWrap: "wrap", gap: 2 }}>
                <Box sx={{ display: "flex", gap: { xs: 1.5, sm: 2.5 }, alignItems: "center", minWidth: 0, flex: 1 }}>
                  <Avatar
                    sx={{
                      bgcolor: brand[500],
                      width: { xs: 64, sm: 76 },
                      height: { xs: 64, sm: 76 },
                      fontSize: { xs: "1.5rem", sm: "1.8rem" },
                      fontWeight: 600,
                      boxShadow: "0 4px 12px rgba(139,29,35,0.2)",
                      ...(isStudent && { border: `3px solid ${neutral[0]}`, outline: `2px solid ${statusTone.danger.border}` }),
                    }}
                  >
                    {(isStudent ? headerName : profile.fullName).charAt(0)}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: neutral[900], wordBreak: "break-word", lineHeight: 1.3 }}>
                      {headerName}
                    </Typography>
                    {isStudent && fullNameTrimmed && profile.displayName && (
                      <Typography
                        dir="ltr"
                        sx={{ fontSize: "0.85rem", color: neutral[500], unicodeBidi: "isolate", textAlign: "start" }}
                      >
                        @{profile.displayName}
                      </Typography>
                    )}
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5, flexWrap: "wrap" }}>
                      {role && (
                        <Chip
                          label={roleLabel}
                          size="small"
                          sx={{
                            bgcolor: neutral[100],
                            color: neutral[800],
                            fontWeight: 500,
                            fontSize: "0.7rem",
                            borderRadius: "30px",
                          }}
                        />
                      )}
                      {isStudent && studentStats && (
                        <>
                          <Chip
                            label={`${t("profile.student.totalPointsLabel")}: ${studentStats.totalPoints ?? t("integrationContest.notAvailable")}`}
                            size="small"
                            sx={{ bgcolor: "#fef2f2", color: brand[500], fontWeight: 700, fontSize: "0.7rem", borderRadius: "30px" }}
                          />
                          <Chip
                            label={
                              studentStats.rank != null
                                ? `${t("profile.student.rankLabel")}: #${studentStats.rank}`
                                : t("integrationContest.notRanked")
                            }
                            size="small"
                            sx={{ bgcolor: statusTone.warning.bg, color: statusTone.warning.fg, fontWeight: 700, fontSize: "0.7rem", borderRadius: "30px" }}
                          />
                          <Chip
                            label={t("integrationContest.solvedBreakdown", {
                              total: studentStats.totalSolved ?? studentStats.problemSolved ?? 0,
                              bank: studentStats.bankSolved ?? 0,
                              contest: studentStats.contestSolved ?? 0,
                            })}
                            size="small"
                            sx={{ bgcolor: neutral[100], color: neutral[600], fontWeight: 600, fontSize: "0.7rem", borderRadius: "30px" }}
                          />
                        </>
                      )}
                    </Box>
                  </Box>
                </Box>
                {!isEditing ? (
                  <Button
                    variant="outlined"
                    startIcon={<Edit size={16} />}
                    // Not before the profile has loaded: the arriving data would overwrite what was typed.
                    disabled={!profileReady}
                    onClick={() => setEditing(true)}
                    sx={{
                      borderRadius: "40px",
                      textTransform: "none",
                      fontWeight: 600,
                      borderColor: neutral[300],
                      color: neutral[800],
                    }}
                  >
                    {t("profile.editProfile")}
                  </Button>
                ) : (
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                    <Button
                      variant="contained"
                      startIcon={<Save size={16} />}
                      onClick={() => void handleSave()}
                      loading={saving}
                      sx={{
                        borderRadius: "40px",
                        textTransform: "none",
                        fontWeight: 600,
                        bgcolor: brand[500],
                        "&:hover": { bgcolor: brand[600] },
                      }}
                    >
                      {t("buttons.save")}
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={handleCancel}
                      disabled={saving}
                      sx={{
                        borderRadius: "40px",
                        textTransform: "none",
                        fontWeight: 600,
                        borderColor: neutral[300],
                        color: neutral[500],
                      }}
                    >
                      {t("buttons.cancel")}
                    </Button>
                  </Box>
                )}
              </Box>

              <Divider sx={{ my: 2, borderColor: neutral[200] }} />

              {/* The profile could not be loaded: shown in place, with a retry. */}
              {loadError && (
                <Box sx={{ mb: 2 }}>
                  <ErrorState
                    message={loadError}
                    onClose={() => setLoadError(null)}
                    action={
                      <Button color="inherit" size="small" onClick={() => { setLoadError(null); loadProfile(); }}>
                        {t("common.retry")}
                      </Button>
                    }
                  />
                </Box>
              )}

              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, color: neutral[900], mb: 2.5, fontSize: "1.1rem" }}
              >
                {t("profile.personalInformation")}
              </Typography>

              <Grid container spacing={3}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    required
                    label={t("profile.fields.fullName")}
                    value={profile.fullName}
                    name="fullName"
                    id="field-fullName"
                    onBlur={validation.handleBlur}
                    onChange={handleChange("fullName")}
                    disabled={!isEditing}
                    error={!!errors.fullName}
                    helperText={errors.fullName}
                    variant="outlined"
                    size="small"
                    sx={fieldSx}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    required
                    label={t("profile.fields.displayName")}
                    value={profile.displayName}
                    name="displayName"
                    id="field-displayName"
                    onBlur={validation.handleBlur}
                    onChange={handleChange("displayName")}
                    disabled={!isEditing}
                    error={!!errors.displayName}
                    helperText={errors.displayName}
                    variant="outlined"
                    size="small"
                    sx={fieldSx}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    required
                    label={t("profile.fields.emailAddress")}
                    type="email"
                    value={profile.email}
                    disabled
                    slotProps={{ htmlInput: { dir: "ltr" } }}
                    helperText={
                      <Trans
                        i18nKey="profile.emailReadOnlyHint"
                        components={{ settingsLink: <RouterLink to="/settings" style={{ color: brand[500], fontWeight: 600 }} /> }}
                      />
                    }
                    variant="outlined"
                    size="small"
                    sx={fieldSx}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label={t("form.labels.phone")}
                    slotProps={isStudent ? { htmlInput: { dir: "ltr", style: { textAlign: "start" } } } : undefined}
                    value={profile.phone}
                    name="phone"
                    id="field-phone"
                    onBlur={validation.handleBlur}
                    onChange={handleChange("phone")}
                    disabled={!isEditing}
                    error={!!errors.phone}
                    helperText={errors.phone}
                    variant="outlined"
                    size="small"
                    sx={fieldSx}
                  />
                </Grid>
                {isTrainer && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      required
                      label={t("profile.trainer.specialization")}
                      value={profile.specialization}
                      name="specialization"
                    id="field-specialization"
                    onBlur={validation.handleBlur}
                    onChange={handleChange("specialization")}
                      disabled={!isEditing}
                      error={!!errors.specialization}
                      helperText={errors.specialization}
                      variant="outlined"
                      size="small"
                      sx={fieldSx}
                    />
                  </Grid>
                )}
              </Grid>

              <Box sx={{ mt: 3 }}>
                <Typography
                  variant="subtitle2"
                  sx={{ fontWeight: 600, color: neutral[900], mb: 1 }}
                >
                  {t('profile.fields.bio')}
                </Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={4}
                  value={profile.bio}
                  onChange={handleChange("bio")}
                  disabled={!isEditing}
                  variant="outlined"
                  sx={{
                    "& .MuiOutlinedInput-root": { borderRadius: "16px" },
                  }}
                />
              </Box>

              {!isEditing && (
                <Box sx={{ mt: 3, display: "flex", justifyContent: "flex-end" }}>
                  <Button
                    variant="contained"
                    // Not before the profile has loaded: the arriving data would overwrite what was typed.
                    disabled={!profileReady}
                    onClick={() => setEditing(true)}
                    sx={{
                      borderRadius: "40px",
                      textTransform: "none",
                      fontWeight: 600,
                      bgcolor: brand[500],
                      "&:hover": { bgcolor: brand[600] },
                    }}
                  >
                    {t('profile.editProfile')}
                  </Button>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {isStudent && (
        <Grid container>
          <Grid size={{ xs: 12, md: 10 }}>
            <StudentAcademicInfo />
          </Grid>
        </Grid>
      )}
    </Box>
  );
};

export default ProfilePage;
