"use client";

// Small building blocks shared by the four Clinical Profile cards.
import { useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { INPUT_CLASS } from "../form-fields";

export function ClinicalCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="flex-1 px-5 py-4">{children}</div>
    </section>
  );
}

export function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">{children}</p>;
}

export function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50"
    >
      + {children}
    </button>
  );
}

export function SmallButton({
  onClick,
  disabled,
  tone = "default",
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded border px-2 py-0.5 text-xs font-medium disabled:opacity-50 ${
        tone === "danger"
          ? "border-red-200 text-red-700 hover:bg-red-50"
          : "border-slate-300 text-slate-700 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}

/** A collapsible list of inactive or resolved items. */
export function Folded({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="group mt-3">
      <summary className="cursor-pointer list-none text-xs [&::-webkit-details-marker]:hidden font-medium text-slate-600 select-none hover:text-slate-900">
        <span className="inline-block transition group-open:rotate-90">▸</span> {label} ({count})
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

export function Notice({ tone, children }: { tone: "error" | "info"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`mb-3 rounded-md border px-3 py-2 text-xs ${
        tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-sky-200 bg-sky-50 text-sky-900"
      }`}
    >
      {children}
    </p>
  );
}

// ─── Inline forms ───────────────────────────────────────────

type FieldProps = {
  form: string;
  name: string;
  label: string;
  values: Record<string, string>;
  errors: ClinicalErrors;
  required?: boolean;
  className?: string;
};

function Shell({ form, name, label, errors, required, className, children }: Omit<FieldProps, "values"> & { children: React.ReactNode }) {
  const error = errors[name];
  return (
    <div className={className}>
      <label htmlFor={`${form}-${name}`} className="text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children}
      {error && (
        <p id={`${form}-${name}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({
  defaultValue,
  ...props
}: FieldProps & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "form" | "required" | "className">) {
  const { form, name, label, values, errors, required, className, ...input } = props;
  const error = errors[name];
  return (
    <Shell form={form} name={name} label={label} errors={errors} required={required} className={className}>
      <input
        id={`${form}-${name}`}
        name={name}
        defaultValue={values[name] ?? defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${form}-${name}-error` : undefined}
        aria-required={required || undefined}
        className={INPUT_CLASS}
        {...input}
      />
    </Shell>
  );
}

export function Select({
  options,
  placeholder,
  defaultValue,
  onChange,
  ...props
}: FieldProps & {
  options: Record<string, string>;
  placeholder?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  const { form, name, label, values, errors, required, className } = props;
  const error = errors[name];
  return (
    <Shell form={form} name={name} label={label} errors={errors} required={required} className={className}>
      <select
        id={`${form}-${name}`}
        name={name}
        defaultValue={values[name] ?? defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${form}-${name}-error` : undefined}
        aria-required={required || undefined}
        onChange={onChange && ((event) => onChange(event.target.value))}
        className={INPUT_CLASS}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Shell>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
    >
      {pending ? "Saving…" : label}
    </button>
  );
}

/**
 * An Add form that opens inside its card. On success it hands the fresh data
 * to `onSaved` and closes; on error it shows the messages and refills the
 * fields with what was typed.
 */
export function InlineForm<T>({
  id,
  title,
  submitLabel,
  action,
  onSaved,
  onCancel,
  children,
}: {
  id: string;
  title: string;
  submitLabel: string;
  action: (formData: FormData) => Promise<ActionResult<T>>;
  onSaved: (data: T, notice?: string) => void;
  onCancel: () => void;
  children: (field: { form: string; values: Record<string, string>; errors: ClinicalErrors }) => React.ReactNode;
}) {
  const [attempt, setAttempt] = useState({ count: 0, values: {} as Record<string, string>, errors: {} as ClinicalErrors });

  async function submit(formData: FormData) {
    let result: ActionResult<T>;
    try {
      result = await action(formData);
    } catch {
      result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
    }
    if (result.ok) {
      onSaved(result.data, result.notice);
      return;
    }
    const values: Record<string, string> = {};
    for (const [name, value] of formData) if (typeof value === "string") values[name] = value;
    setAttempt((current) => ({ count: current.count + 1, values, errors: result.errors }));
  }

  return (
    <form
      action={submit}
      noValidate
      aria-label={title}
      className="mb-4 rounded-md border border-teal-200 bg-teal-50/40 p-3"
    >
      <p className="mb-2 text-sm font-semibold text-slate-900">{title}</p>
      {attempt.errors.form && <Notice tone="error">{attempt.errors.form}</Notice>}
      {/* Remount after each attempt so the fields show what was submitted. */}
      <div key={attempt.count}>{children({ form: id, values: attempt.values, errors: attempt.errors })}</div>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Cancel
        </button>
        <SubmitButton label={submitLabel} />
      </div>
    </form>
  );
}

/**
 * Runs a one-click change (status, NKDA) and reports its error or notice.
 * Calls run one at a time.
 */
export function useClinicalChange<T>(onSaved: (data: T) => void) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  function run(change: () => Promise<ActionResult<T>>) {
    startTransition(async () => {
      setMessage(null);
      let result: ActionResult<T>;
      try {
        result = await change();
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      if (result.ok) {
        onSaved(result.data);
        if (result.notice) setMessage({ tone: "info", text: result.notice });
      } else {
        setMessage({ tone: "error", text: result.errors.form ?? "Couldn't save the change." });
      }
    });
  }

  return { pending, run, message, setMessage };
}
