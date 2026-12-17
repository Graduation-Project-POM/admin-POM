import { useState, useEffect } from "react";
import { Stack } from "@mui/material";
import { ModalWrapper } from "../../../components/common/modal/ModalWrapper";
import { Button } from "../../../components/ui/button/Button";
import { FormField } from "../../../components/ui/Forms/FormField";
import { useTranslation } from "react-i18next";
import { useAsyncAction } from "../../../hooks/useAsyncAction";

interface TrainerRequestData {
  id: string;
  name: string;
  email: string;
  phone: string;
  specialization: string;
  bio: string;
}

interface EditTrainerRequestProps {
  open: boolean;
  onClose: () => void;
  trainer: TrainerRequestData | null;
  onSave: (updatedTrainer: TrainerRequestData) => void | Promise<unknown>;
}

const EditTrainerRequest = ({
  open,
  onClose,
  trainer,
  onSave,
}: EditTrainerRequestProps) => {
  const { t } = useTranslation();
  const { run, pending } = useAsyncAction();
  const [formData, setFormData] = useState<TrainerRequestData>({
    id: "",
    name: "",
    email: "",
    phone: "",
    specialization: "",
    bio: "",
  });

  // Refill every time the form opens, so cancelled changes don't come back.
  useEffect(() => {
    if (open && trainer) {
      setFormData(trainer);
    }
  }, [open, trainer]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Close only after the save is confirmed; on failure the form stays open
  // with the entered values and the error is shown as a toast.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const result = await run(async () => {
      await onSave(formData);
    }, { errorFallback: t("common.actionFailed", "Action failed") });
    if (result.ok) onClose();
  };

  const handleClose = () => {
    if (!pending) onClose();
  };

  return (
    <ModalWrapper
      open={open}
      onClose={handleClose}
      title={t("admin.approvals.edit.title")}
      busy={pending}
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit}>
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormField
            type="text"
            label={t("admin.approvals.edit.fullName")}
            name="name"
            value={formData.name}
            onChange={handleChange}
            required
          />

          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <FormField
              type="email"
              label={t("admin.approvals.edit.email")}
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
            />

            <FormField
              type="text"
              label={t("admin.approvals.edit.phone")}
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              required
            />
          </Stack>

          <FormField
            type="text"
            label={t("admin.approvals.edit.specialization")}
            name="specialization"
            value={formData.specialization}
            onChange={handleChange}
            required
          />

          <FormField
            type="text"
            label={t("admin.approvals.edit.biography")}
            name="bio"
            value={formData.bio}
            onChange={handleChange}
            required
          />
        </Stack>

        <Button sx={{ mt: 3 }} variantType="default" type="submit" loading={pending}>
            {t("admin.approvals.edit.saveChanges")}
        </Button>
      </form>
    </ModalWrapper>
  );
};

export default EditTrainerRequest;
