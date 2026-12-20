import type { FieldErrors, FormValues } from "@/src/lib/patient-input";

export const INPUT_CLASS =
  "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700 aria-invalid:border-red-500";

type Common = {
  name: string;
  label: string;
  values: FormValues;
  errors: FieldErrors;
  required?: boolean;
  hint?: string;
  className?: string;
};

function FieldShell({
  name,
  label,
  required,
  hint,
  error,
  className,
  children,
}: Omit<Common, "values" | "errors"> & { error?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${name}-hint`} className="mt-1 text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function describedBy(name: string, error?: string, hint?: string) {
  return error ? `${name}-error` : hint ? `${name}-hint` : undefined;
}

export function TextField({
  name,
  label,
  values,
  errors,
  required,
  hint,
  className,
  defaultValue,
  ...input
}: Common & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "required" | "className">) {
  const error = errors[name];
  return (
    <FieldShell name={name} label={label} required={required} hint={hint} error={error} className={className}>
      <input
        id={name}
        name={name}
        defaultValue={values[name] ?? defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, error, hint)}
        aria-required={required || undefined}
        className={INPUT_CLASS}
        {...input}
      />
    </FieldShell>
  );
}

export function SelectField({
  name,
  label,
  values,
  errors,
  required,
  hint,
  className,
  options,
  placeholder,
  onChange,
}: Common & {
  options: { value: string; label: string }[];
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  const error = errors[name];
  return (
    <FieldShell name={name} label={label} required={required} hint={hint} error={error} className={className}>
      <select
        id={name}
        name={name}
        defaultValue={values[name] ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, error, hint)}
        aria-required={required || undefined}
        onChange={onChange && ((event) => onChange(event.target.value))}
        className={INPUT_CLASS}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function FormSection({
  title,
  description,
  children,
  action,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
