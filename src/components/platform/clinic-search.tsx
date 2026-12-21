"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

/** Search box for the clinic directory. Updates as you type. */
export function ClinicSearch({ q }: { q: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Form action="/platform-admin" role="search" className="relative mb-4 max-w-md">
      <label htmlFor="clinic-search" className="sr-only">
        Search clinics
      </label>
      <input
        id="clinic-search"
        name="q"
        type="search"
        defaultValue={q}
        autoComplete="off"
        placeholder="Search name, NPI or Tax ID"
        onChange={(event) => {
          const value = event.target.value.trim();
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            startTransition(() =>
              router.replace(value ? `/platform-admin?${new URLSearchParams({ q: value })}` : "/platform-admin"),
            );
          }, 300);
        }}
        className="block w-full rounded-md border border-slate-300 bg-white py-2 pr-20 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700"
      />
      {pending && (
        <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500" aria-live="polite">
          Searching…
        </span>
      )}
    </Form>
  );
}
