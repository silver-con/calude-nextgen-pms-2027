"use client";

import { useState } from "react";
import { normalizeIcd10 } from "@/src/lib/clinical-input";
import { type CodeSuggestion, fitCodes, ICD10_PATTERN } from "@/src/lib/lab-format";

/** Medical necessity codes as removable chips, with suggestions from the visit and problem list. */
export function Icd10Picker({
  id,
  label,
  codes,
  suggestions,
  error,
  onChange,
}: {
  id: string;
  /** Names the test, for screen readers. */
  label: string;
  codes: string[];
  suggestions: CodeSuggestion[];
  error?: string;
  onChange: (codes: string[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);
  const describe = new Map(suggestions.map(({ icd10Code, description }) => [icd10Code, description]));
  const unused = [...describe].filter(([code]) => !codes.includes(code));

  function add(code: string) {
    const next = fitCodes([...codes, code]);
    if (!codes.includes(code) && !next.includes(code)) {
      setTypedError("No room for another code on this test.");
      return;
    }
    setTypedError(null);
    onChange(next);
  }

  function addTyped() {
    if (!typed.trim()) return setTypedError(null);
    const code = normalizeIcd10(typed.trim());
    if (!ICD10_PATTERN.test(code)) {
      setTypedError("Enter an ICD-10-CM code such as I10 or E11.9.");
      return;
    }
    setTyped("");
    add(code);
  }

  const message = typedError ?? error;
  return (
    <div role="group" aria-label={`ICD-10 codes for ${label}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-slate-700">ICD-10</span>
        {codes.map((code) => (
          <span
            key={code}
            title={describe.get(code)}
            className="inline-flex items-center gap-1 rounded bg-teal-50 py-0.5 pr-1 pl-1.5 font-mono text-xs text-teal-900 ring-1 ring-teal-200 ring-inset"
          >
            {code}
            <button
              type="button"
              aria-label={`Remove ${code} from ${label}`}
              onClick={() => onChange(codes.filter((other) => other !== code))}
              className="rounded px-1 font-sans text-teal-800 hover:bg-teal-100"
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={typed}
          aria-label={`Add an ICD-10 code to ${label}`}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-error` : undefined}
          placeholder="Add code"
          maxLength={10}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={addTyped}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            addTyped();
          }}
          className="w-24 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700 aria-invalid:border-red-500"
        />
      </div>
      {unused.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500">Suggested</span>
          {unused.map(([code, description]) => (
            <button
              key={code}
              type="button"
              onClick={() => add(code)}
              className="max-w-64 truncate rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-slate-700 hover:bg-slate-50"
            >
              + <span className="font-mono">{code}</span> {description}
            </button>
          ))}
        </div>
      )}
      {message && (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
