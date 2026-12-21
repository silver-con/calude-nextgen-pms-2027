import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { INPUT_CLASS } from "../form-fields";

export function NotesField({
  form,
  values,
  errors,
  label,
  defaultValue,
  className,
}: {
  form: string;
  values: Record<string, string>;
  errors: ClinicalErrors;
  label: string;
  defaultValue?: string | null;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={`${form}-notes`} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      <textarea
        id={`${form}-notes`}
        name="notes"
        rows={2}
        maxLength={1000}
        defaultValue={values.notes ?? defaultValue ?? ""}
        aria-invalid={errors.notes ? true : undefined}
        aria-describedby={errors.notes ? `${form}-notes-error` : undefined}
        className={INPUT_CLASS}
      />
      {errors.notes && (
        <p id={`${form}-notes-error`} className="mt-1 text-xs text-red-700">
          {errors.notes}
        </p>
      )}
    </div>
  );
}
