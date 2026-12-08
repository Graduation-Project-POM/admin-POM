import { useEffect, useState } from "react";
import { Alert, Box, Stack } from "@mui/material";
import { Library } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PageHeader, SectionCard } from "../../../components/common/shell";
import { ErrorState, LoadingState } from "../../../components/common/states";
import { FormField } from "../../../components/ui/Forms/FormField";
import { Button } from "../../../components/ui/button/Button";
import { getApiErrorMessage } from "../../../utils/apiError";
import { settingsService, type ProblemBankSettings } from "../../../services/settingsService";

/** Platform-wide settings (admins). Currently the Problem Bank submission limit. */
export default function SystemSettingsPage() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<ProblemBankSettings | null>(null);
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    settingsService
      .get()
      .then((data) => {
        if (!active) return;
        setSettings(data.problemBank);
        setValue(String(data.problemBank.maxSubmissionsPerStudentPerProblem));
      })
      .catch((err) => {
        if (active) setLoadError(getApiErrorMessage(err, t("integrationProblem.settings.loadError")));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  const range = settings ? { min: settings.minimum, max: settings.maximum } : { min: 1, max: 100 };
  const trimmed = value.trim();
  // Whole numbers only, like the server (it refuses "5.0" or "5e0").
  const parsed = /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : NaN;
  const invalid = trimmed !== "" && (!Number.isInteger(parsed) || parsed < range.min || parsed > range.max);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResult(null);
    if (trimmed === "" || invalid) {
      setResult({ ok: false, text: t("integrationProblem.settings.outOfRange", range) });
      return;
    }
    setSaving(true);
    try {
      const saved = await settingsService.updateProblemBank(parsed);
      setSettings(saved);
      setValue(String(saved.maxSubmissionsPerStudentPerProblem));
      setResult({ ok: true, text: t("integrationProblem.settings.saved") });
    } catch (err) {
      setResult({ ok: false, text: getApiErrorMessage(err, t("integrationProblem.settings.saveError")) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title={t("integrationProblem.settings.title")}
        subtitle={t("integrationProblem.settings.subtitle")}
      />

      {loading ? (
        <LoadingState />
      ) : loadError || !settings ? (
        <ErrorState message={loadError ?? t("integrationProblem.settings.loadError")} />
      ) : (
        <Box sx={{ maxWidth: 640 }}>
          <SectionCard title={t("integrationProblem.settings.bankSection")} icon={Library}>
            <form onSubmit={handleSubmit} noValidate>
              <Stack spacing={2.5}>
                {result && (
                  <Alert severity={result.ok ? "success" : "error"} onClose={() => setResult(null)}>
                    {result.text}
                  </Alert>
                )}
                <FormField
                  type="number"
                  label={t("integrationProblem.settings.limitLabel")}
                  name="maxSubmissionsPerStudentPerProblem"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  required
                  error={invalid}
                  helperText={
                    invalid
                      ? t("integrationProblem.settings.outOfRange", range)
                      : t("integrationProblem.settings.limitHelp", range)
                  }
                  inputDir="ltr"
                />
                <Box>
                  <Button variantType="default" type="submit" disabled={saving || invalid || trimmed === ""}>
                    {saving ? t("integrationProblem.settings.saving") : t("integrationProblem.settings.save")}
                  </Button>
                </Box>
              </Stack>
            </form>
          </SectionCard>
        </Box>
      )}
    </Box>
  );
}
