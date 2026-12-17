import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Card,
  CardContent,
  Typography,
  Divider,
  Grid,
  TextField,
  Button,
  Alert,
  CircularProgress,
} from "@mui/material";
import { Edit, Save, GraduationCap } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  getMyStudentProfile,
  updateMyStudentProfile,
  type MyStudentProfile,
} from "../../../services/studentService";
import { getApiErrorMessage } from "../../../utils/apiError";
import { useAsyncAction } from "../../../hooks/useAsyncAction";
import { useFormValidation, type ValidationRules } from "../../../hooks/useFormValidation";
import { brand, neutral, statusTone } from '../../../theme';

interface FormState {
  gradeLevel: string;
  city: string;
  schoolName: string;
  nationalId: string;
}


const emptyForm: FormState = { gradeLevel: "", city: "", schoolName: "", nationalId: "" };
const FORM_FIELDS = Object.keys(emptyForm) as (keyof FormState)[];

export const StudentAcademicInfo = () => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<MyStudentProfile | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const { run, pending: saving } = useAsyncAction();
  // Only for a failed load: the section has nothing to show then.
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getMyStudentProfile();
      setProfile(data);
      setForm({
        gradeLevel: data.gradeLevel ?? "",
        city: data.city ?? "",
        schoolName: data.schoolName ?? "",
        nationalId: data.nationalId ?? "",
      });
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t("profile.student.loadError")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChange = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  // Per-field rules, checked as the user leaves each field and live after that.
  const rules = useMemo<ValidationRules<FormState>>(() => ({
    gradeLevel: (v) => (!v.trim() ? t("profile.student.validation.gradeLevelRequired") : undefined),
    city: (v) => (!v.trim() ? t("profile.student.validation.cityRequired") : undefined),
    schoolName: (v) =>
      !v.trim() ? t("profile.student.validation.schoolNameRequired")
      : v.trim().length < 2 ? t("profile.student.validation.schoolNameShort") : undefined,
    nationalId: (v) =>
      !v.trim() ? t("profile.student.validation.nationalIdRequired")
      : v.trim().length !== 9 ? t("profile.student.validation.nationalIdLength") : undefined,
  }), [t]);
  const validation = useFormValidation(form, rules);
  const { errors } = validation;

  const handleSave = async () => {
    if (saving || !validation.validateAll()) return;
    const result = await run(() => updateMyStudentProfile(form), {
      errorFallback: t("profile.student.saveError"),
      success: t("profile.student.saved"),
      fields: FORM_FIELDS,
      onFieldErrors: validation.setServerErrors,
    });
    if (!result.ok) return; // Stay in edit mode with the entered values.
    setIsEditing(false);
    validation.reset();
    void load();
  };

  const handleCancel = () => {
    if (saving) return;
    if (profile) {
      setForm({
        gradeLevel: profile.gradeLevel ?? "",
        city: profile.city ?? "",
        schoolName: profile.schoolName ?? "",
        nationalId: profile.nationalId ?? "",
      });
    }
    setIsEditing(false);
    validation.reset();
  };

  const fieldSx = {
    "& .MuiOutlinedInput-root": { borderRadius: "12px", backgroundColor: neutral[0] },
    "& .MuiOutlinedInput-root.Mui-disabled": { backgroundColor: neutral[50] },
    "& .MuiOutlinedInput-root.Mui-disabled fieldset": { borderColor: neutral[200] },
    "& .MuiInputBase-input.Mui-disabled": { WebkitTextFillColor: neutral[800] },
    "& .MuiInputLabel-root.Mui-disabled": { color: neutral[500] },
  };

  return (
    <Card sx={{ borderRadius: "20px", border: `1px solid ${neutral[200]}`, boxShadow: "0 4px 12px rgba(0,0,0,0.03)", mt: 4, overflow: "visible" }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2, flexWrap: "wrap", gap: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
            <Box sx={{ bgcolor: statusTone.danger.bg, p: 1.25, borderRadius: "12px", display: "flex", flexShrink: 0 }}>
              <GraduationCap size={22} color={brand[500]} />
            </Box>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: neutral[900], fontSize: "1.1rem" }}>
                {t("profile.student.title")}
              </Typography>
              <Typography sx={{ fontSize: "0.85rem", color: neutral[500] }}>
                {t("profile.student.subtitle")}
              </Typography>
            </Box>
          </Box>
          {!loading && (
            isEditing ? (
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button variant="contained" startIcon={<Save size={16} />} onClick={() => void handleSave()} loading={saving}
                  sx={{ borderRadius: "40px", textTransform: "none", fontWeight: 600, bgcolor: brand[500], "&:hover": { bgcolor: brand[600] } }}>
                  {t("buttons.save")}
                </Button>
                <Button variant="outlined" onClick={handleCancel} disabled={saving}
                  sx={{ borderRadius: "40px", textTransform: "none", fontWeight: 600, borderColor: neutral[300], color: neutral[500] }}>
                  {t("buttons.cancel")}
                </Button>
              </Box>
            ) : (
              <Button variant="outlined" startIcon={<Edit size={16} />} onClick={() => setIsEditing(true)}
                sx={{ borderRadius: "40px", textTransform: "none", fontWeight: 600, borderColor: neutral[300], color: neutral[800] }}>
                {t("profile.editProfile")}
              </Button>
            )
          )}
        </Box>

        <Divider sx={{ my: 2, borderColor: neutral[200] }} />

        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress sx={{ color: brand[500] }} />
          </Box>
        ) : (
          <>
            {error && (
              <Alert
                severity="error"
                sx={{ mb: 2 }}
                action={<Button color="inherit" size="small" onClick={() => void load()}>{t("common.retry")}</Button>}
              >
                {error}
              </Alert>
            )}
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.gradeLevel")} value={form.gradeLevel}
                  name="gradeLevel" id="field-gradeLevel" onBlur={validation.handleBlur}
                  onChange={handleChange("gradeLevel")} disabled={!isEditing}
                  error={!!errors.gradeLevel} helperText={errors.gradeLevel} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.city")} value={form.city}
                  name="city" id="field-city" onBlur={validation.handleBlur}
                  onChange={handleChange("city")} disabled={!isEditing}
                  error={!!errors.city} helperText={errors.city} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.schoolName")} value={form.schoolName}
                  name="schoolName" id="field-schoolName" onBlur={validation.handleBlur}
                  onChange={handleChange("schoolName")} disabled={!isEditing}
                  error={!!errors.schoolName} helperText={errors.schoolName} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.nationalId")} value={form.nationalId}
                  slotProps={{ htmlInput: { dir: "ltr", style: { textAlign: "start" } } }}
                  name="nationalId" id="field-nationalId" onBlur={validation.handleBlur}
                  onChange={handleChange("nationalId")} disabled={!isEditing}
                  error={!!errors.nationalId} helperText={errors.nationalId} sx={fieldSx} />
              </Grid>
            </Grid>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default StudentAcademicInfo;
