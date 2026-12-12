import { useEffect, useState } from "react";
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
import { brand, neutral, statusTone } from '../../../theme';

interface FormState {
  gradeLevel: string;
  city: string;
  schoolName: string;
  nationalId: string;
}

type FieldErrors = Partial<Record<keyof FormState, string>>;

const emptyForm: FormState = { gradeLevel: "", city: "", schoolName: "", nationalId: "" };

export const StudentAcademicInfo = () => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<MyStudentProfile | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});

  const load = async () => {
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
  };

  useEffect(() => {
    load();
  }, []);

  const handleChange = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    // Clear that field's error as the user corrects it.
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    setSuccess(null);
  };

  // Per-field validation with clear, translated messages.
  const validate = (): FieldErrors => {
    const e: FieldErrors = {};

    if (!form.gradeLevel.trim()) e.gradeLevel = t("profile.student.validation.gradeLevelRequired");
    if (!form.city.trim()) e.city = t("profile.student.validation.cityRequired");

    const school = form.schoolName.trim();
    if (!school) e.schoolName = t("profile.student.validation.schoolNameRequired");
    else if (school.length < 2) e.schoolName = t("profile.student.validation.schoolNameShort");

    const nid = form.nationalId.trim();
    if (!nid) e.nationalId = t("profile.student.validation.nationalIdRequired");
    else if (nid.length !== 9) e.nationalId = t("profile.student.validation.nationalIdLength");

    return e;
  };

  const handleSave = async () => {
    setError(null);
    setSuccess(null);

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSaving(true);
    try {
      await updateMyStudentProfile(form);
      setSuccess(t("profile.student.saved"));
      setIsEditing(false);
      await load();
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t("profile.student.saveError")));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (profile) {
      setForm({
        gradeLevel: profile.gradeLevel ?? "",
        city: profile.city ?? "",
        schoolName: profile.schoolName ?? "",
        nationalId: profile.nationalId ?? "",
      });
    }
    setIsEditing(false);
    setError(null);
    setErrors({});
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
                <Button variant="contained" startIcon={<Save size={16} />} onClick={handleSave} disabled={saving}
                  sx={{ borderRadius: "40px", textTransform: "none", fontWeight: 600, bgcolor: brand[500], "&:hover": { bgcolor: brand[600] } }}>
                  {saving ? t("common.loading") : t("buttons.save")}
                </Button>
                <Button variant="outlined" onClick={handleCancel}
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
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.gradeLevel")} value={form.gradeLevel}
                  onChange={handleChange("gradeLevel")} disabled={!isEditing}
                  error={!!errors.gradeLevel} helperText={errors.gradeLevel} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.city")} value={form.city}
                  onChange={handleChange("city")} disabled={!isEditing}
                  error={!!errors.city} helperText={errors.city} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.schoolName")} value={form.schoolName}
                  onChange={handleChange("schoolName")} disabled={!isEditing}
                  error={!!errors.schoolName} helperText={errors.schoolName} sx={fieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth required size="small" label={t("profile.student.nationalId")} value={form.nationalId}
                  slotProps={{ htmlInput: { dir: "ltr", style: { textAlign: "start" } } }}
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
