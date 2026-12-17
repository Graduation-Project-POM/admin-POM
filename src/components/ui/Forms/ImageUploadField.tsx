import React, { useRef, useState } from "react";
import { Box, Typography, CircularProgress } from "@mui/material";
import { useTranslation } from "react-i18next";
import { ImagePlus, X } from "lucide-react";
import { Button } from "../button/Button";
import { Label } from "../label/Label";
import { problemsService } from "../../../services/problemsService";
import { resolveMediaUrl, checkImageFile, IMAGE_ACCEPT } from "../../../utils/media";
import { notify } from "../../common/notifications";
import { neutral, radius, statusTone } from '../../../theme';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  /** Read-only: the image is shown but can't be changed or removed. */
  disabled?: boolean;
}


export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  label,
  value,
  onChange,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  // Only for the file check done here (type/size): shown under the field.
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; 
    if (!file || uploading) return;
    const fileProblem = checkImageFile(file);
    if (fileProblem) {
      setError(
        fileProblem === "size"
          ? t("student.groupDetails.imageTooLarge", "The image must be 5 MB or smaller.")
          : t("student.groupDetails.imageTypeInvalid", "Unsupported image type. Use PNG, JPG, GIF or WEBP."),
      );
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const url = await problemsService.uploadImage(file);
      onChange(url);
    } catch (err) {
      // The upload failed: say so as a toast; the image chosen before (if any) stays.
      notify.apiError(err, t("problem.form.imageUploadFailed", "Failed to upload image"));
    } finally {
      setUploading(false);
    }
  };

  const preview = resolveMediaUrl(value);

  return (
    <Box sx={{ width: "100%" }}>
      <Label>{label}</Label>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={handleFile}
      />
      <Box
        aria-busy={uploading}
        sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}
      >
        <Button
          type="button"
          variantType="outline"
          startIcon={
            uploading ? <CircularProgress size={16} /> : <ImagePlus size={16} />
          }
          onClick={() => inputRef.current?.click()}
          disabled={uploading || disabled}
        >
          {uploading
            ? t("problem.form.imageUploading", "Uploading...")
            : value
              ? t("problem.form.imageChange", "Change image")
              : t("problem.form.imageChoose", "Choose image")}
        </Button>
        {value && !uploading && !disabled && (
          <Button
            type="button"
            variantType="danger"
            size="small"
            startIcon={<X size={14} />}
            onClick={() => onChange("")}
          >
            {t("problem.form.imageRemove", "Remove")}
          </Button>
        )}
      </Box>
      {preview && (
        <Box
          component="img"
          src={preview}
          alt={t("ui.common.imagePreview")}
          sx={{
            mt: 1.5,
            maxHeight: 140,
            maxWidth: "100%",
            objectFit: "contain",
            borderRadius: `${radius.md}px`,
            border: `1px solid ${neutral[200]}`,
            bgcolor: neutral[50],
            display: "block",
          }}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      )}
      {error && (
        <Typography
          role="alert"
          sx={{ mt: 1, color: statusTone.danger.fg, fontSize: "12px", fontWeight: 600 }}
        >
          {error}
        </Typography>
      )}
    </Box>
  );
};
