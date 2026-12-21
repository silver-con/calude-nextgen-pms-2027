import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { INPUT_CLASS } from "../form-fields";

/** A multi-line field for InlineForm. */
export function TextArea({
  form,
  name,
  label,
  hint,
  values,
  errors,
  required,
  maxLength,
  className,
}: {
  form: string;
  name: string;
  label: string;
  hint?: string;
  values: Record<string, string>;
  errors: ClinicalErrors;
  required?: boolean;
  maxLength: number;
  className?: string;
}) {
  const id = `${form}-${name}`;
  const error = errors[name];
  return (
    <div className={className}>
      <label htmlFor={id} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      <textarea
        id={id}
        name={name}
        rows={3}
        maxLength={maxLength}
        defaultValue={values[name] ?? ""}
        aria-invalid={error ? true : undefined}
        aria-required={required || undefined}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        className={INPUT_CLASS}
      />
      {(error || hint) && (
        <p id={`${id}-help`} className={`mt-1 text-xs ${error ? "text-red-700" : "text-slate-600"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
