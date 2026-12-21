"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import type { SuperbillStatus } from "@/app/generated/prisma/enums";
import { CLAIM_STATUS_LABELS } from "@/src/lib/billing-format";

type Status = SuperbillStatus | "ALL";
const STATUSES: Status[] = ["ALL", ...(Object.keys(CLAIM_STATUS_LABELS) as SuperbillStatus[])];

export function claimsHref(q: string, status: Status, page = 1) {
  const query = new URLSearchParams();
  if (q.trim()) query.set("q", q.trim());
  if (status !== "ALL") query.set("status", status);
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `/billing?${text}` : "/billing";
}

/** Search box (updates as you type) and the status pills. */
export function ClaimFilters({ q, status }: { q: string; status: Status }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="mb-4 space-y-3">
      <Form action="/billing" role="search" className="relative sm:max-w-md">
        <label htmlFor="claim-search" className="sr-only">
          Search claims
        </label>
        <input
          id="claim-search"
          name="q"
          type="search"
          defaultValue={q}
          autoComplete="off"
          placeholder="Search claim #, patient name or MRN"
          onChange={(event) => {
            const value = event.target.value;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              startTransition(() => router.replace(claimsHref(value, status), { scroll: false }));
            }, 300);
          }}
          className="block w-full rounded-md border border-slate-300 bg-white py-2 pr-20 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700"
        />
        {status !== "ALL" && <input type="hidden" name="status" value={status} />}
        {pending && (
          <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500" aria-live="polite">
            Searching…
          </span>
        )}
      </Form>
      <div role="group" aria-label="Claim status" className="flex flex-wrap gap-1.5">
        {STATUSES.map((value) => (
          <Link
            key={value}
            href={claimsHref(q, value)}
            scroll={false}
            aria-current={status === value ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              status === value
                ? "border-teal-700 bg-teal-700 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {value === "ALL" ? "All" : CLAIM_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>
    </div>
  );
}
