"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

function directoryHref(q: string, status: string) {
  const query = new URLSearchParams();
  if (q.trim()) query.set("q", q.trim());
  if (status === "inactive") query.set("status", "inactive");
  const text = query.toString();
  return text ? `/patients?${text}` : "/patients";
}

/** Search box (updates as you type) and the Active / Inactive toggle. */
export function PatientSearch({ q, status }: { q: string; status: "active" | "inactive" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Form action="/patients" role="search" className="relative min-w-64 flex-1 sm:max-w-md">
        <label htmlFor="patient-search" className="sr-only">
          Search patients
        </label>
        <input
          id="patient-search"
          name="q"
          type="search"
          defaultValue={q}
          autoComplete="off"
          placeholder="Search name, MRN, DOB (MM/DD/YYYY) or phone"
          onChange={(event) => {
            const value = event.target.value;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              startTransition(() => router.replace(directoryHref(value, status)));
            }, 300);
          }}
          className="block w-full rounded-md border border-slate-300 bg-white py-2 pr-20 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700"
        />
        {status === "inactive" && <input type="hidden" name="status" value="inactive" />}
        {pending && (
          <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500" aria-live="polite">
            Searching…
          </span>
        )}
      </Form>
      <div role="group" aria-label="Patient status" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
        {(["active", "inactive"] as const).map((value) => (
          <Link
            key={value}
            href={directoryHref(q, value)}
            aria-current={status === value ? "page" : undefined}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              status === value ? "bg-teal-700 text-white" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            {value === "active" ? "Active" : "Inactive"}
          </Link>
        ))}
      </div>
    </div>
  );
}
