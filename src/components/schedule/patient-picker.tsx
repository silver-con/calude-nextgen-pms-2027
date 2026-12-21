"use client";

import { useEffect, useRef, useState } from "react";
import { findPatientsAction } from "@/app/(app)/schedule/actions";
import type { PatientChoice } from "@/src/lib/appointment-format";
import { INPUT_CLASS } from "../form-fields";

/** Searches active patients by name, MRN, date of birth or phone. */
export function PatientPicker({
  selected,
  error,
  onSelect,
}: {
  selected: PatientChoice | null;
  error?: string;
  onSelect: (patient: PatientChoice | null) => void;
}) {
  const [results, setResults] = useState<PatientChoice[] | null>(null);
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Only the newest search may show its results. */
  const latest = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  function search(text: string) {
    clearTimeout(timer.current);
    const current = ++latest.current;
    if (text.trim().length < 2) {
      setResults(null);
      setMessage("");
      return;
    }
    timer.current = setTimeout(async () => {
      setMessage("Searching…");
      let found: PatientChoice[] | null = null;
      let problem = "Couldn't reach the server. Try again.";
      try {
        const result = await findPatientsAction(text);
        if (result.ok) found = result.data;
        else problem = result.errors.form;
      } catch {
        // Shows the message above.
      }
      if (current !== latest.current) return;
      setResults(found);
      setMessage(found === null ? problem : found.length === 0 ? "No active patients match this search." : "");
    }, 250);
  }

  if (selected) {
    return (
      <div>
        <p className="text-xs font-medium text-slate-700">Patient</p>
        <div className="mt-1 flex items-center justify-between gap-3 rounded-md border border-teal-200 bg-teal-50/50 px-3 py-2">
          <Choice patient={selected} />
          <button
            type="button"
            onClick={() => {
              setResults(null);
              onSelect(null);
            }}
            className="text-xs font-medium text-teal-700 hover:underline"
          >
            Change
          </button>
        </div>
        {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div>
      <label htmlFor="patient-picker" className="text-xs font-medium text-slate-700">
        Patient<span className="text-red-600"> *</span>
      </label>
      <input
        id="patient-picker"
        type="search"
        autoComplete="off"
        autoFocus
        placeholder="Search name, MRN, DOB (MM/DD/YYYY) or phone"
        aria-invalid={error ? true : undefined}
        aria-describedby="patient-picker-message"
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          // Enter picks a single match instead of submitting the form.
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (results?.length === 1) onSelect(results[0]);
        }}
        className={INPUT_CLASS}
      />
      <p id="patient-picker-message" role="status" className={`mt-1 text-xs ${error && !message ? "text-red-700" : "text-slate-500"}`}>
        {message || error}
      </p>
      {results && results.length > 0 && (
        <ul aria-label="Matching patients" className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {results.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => onSelect(patient)}
                className="block w-full px-3 py-2 text-left hover:bg-teal-50"
              >
                <Choice patient={patient} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Choice({ patient }: { patient: PatientChoice }) {
  return (
    <span className="block text-sm">
      <span className="font-medium text-slate-900">{patient.name}</span>
      <span className="block text-xs text-slate-600">
        <span className="font-mono">{patient.mrn}</span> · {patient.dob} ({patient.age})
      </span>
    </span>
  );
}
