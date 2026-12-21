"use client";

import { INPUT_CLASS } from "../form-fields";

/** A labelled input inside a coding table row. */
export function CellInput({
  label,
  error,
  className,
  ...input
}: { label: string; error?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "aria-label">) {
  return (
    <label className={`block text-xs font-medium text-slate-700 ${className ?? ""}`}>
      {label}
      <input aria-invalid={error ? true : undefined} className={`${INPUT_CLASS} font-normal`} {...input} />
      {error && <span className="mt-1 block font-normal text-red-700">{error}</span>}
    </label>
  );
}
