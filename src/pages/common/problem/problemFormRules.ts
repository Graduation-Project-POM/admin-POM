import type { TFunction } from "i18next";
import type { ValidationRules } from "../../../hooks/useFormValidation";

/** What the problem Create/Edit forms validate (the form data plus the Draft/Publish choice). */
export interface ProblemValidationValues {
  title: string;
  category: string;
  points: number;
  status: "" | "draft" | "published";
}

/** Form field names, for matching backend field errors to inputs. */
export const PROBLEM_FORM_FIELDS = [
  "title",
  "category",
  "description",
  "constraints",
  "difficulty",
  "status",
  "points",
  "imageUrl",
] as const;

/** Backend problem DTO names -> form field names. */
export const PROBLEM_FIELD_ALIASES: Record<string, string> = {
  topic: "category",
  statement: "description",
  isPublished: "status",
  photoFileKey: "imageUrl",
};

/**
 * Same checks the backend makes (Title/Topic required, Points 1..1000, the
 * Draft/Publish choice when the form asks for it), run in the browser as the
 * user fills the form.
 */
export const problemRules = <V extends ProblemValidationValues>(
  t: TFunction,
  requireStatus: boolean,
): ValidationRules<V> =>
  ({
    title: (x: string) => (!x.trim() ? t("problem.form.validation.titleRequired") : undefined),
    category: (x: string) => (!x.trim() ? t("problem.form.validation.categoryRequired") : undefined),
    points: (x: number) =>
      !Number.isInteger(x) || x < 1 || x > 1000 ? t("problem.form.validation.pointsRange") : undefined,
    status: (x: string) => (requireStatus && x === "" ? t("problem.form.statusRequired") : undefined),
  }) as ValidationRules<V>;
