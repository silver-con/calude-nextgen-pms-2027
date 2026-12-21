"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { generateSuperbillAction } from "@/app/(app)/billing/actions";
import { type BillingAccess, formatVisitDate, type ReadyVisit } from "@/src/lib/billing-format";
import type { ActionResult } from "@/src/lib/clinical-format";
import { Badge, Notice } from "../clinical/ui";

/** Signed visits that have no live claim yet. */
export function ReadyToBill({ visits, total, access }: { visits: ReadyVisit[]; total: number; access: BillingAccess }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [billing, setBilling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function generate(encounterId: string) {
    setBilling(encounterId);
    startTransition(async () => {
      setError(null);
      let result: ActionResult<string>;
      try {
        result = await generateSuperbillAction(encounterId);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      if (result.ok) router.push(`/billing/${result.data}`);
      else setError(result.errors.form ?? "Couldn't create the claim.");
    });
  }

  return (
    <section
      aria-labelledby="ready-to-bill"
      className={`my-5 rounded-lg border bg-white ${total > 0 ? "border-amber-300" : "border-slate-200"}`}
    >
      <header
        className={`flex flex-wrap items-center gap-2 rounded-t-lg px-5 py-3 ${total > 0 ? "border-b border-amber-200 bg-amber-50" : ""}`}
      >
        <h2 id="ready-to-bill" className="font-semibold text-slate-900">
          Signed Visits Ready to Bill
        </h2>
        <Badge className={total > 0 ? "bg-amber-200 text-amber-950" : "bg-slate-100 text-slate-700"}>{total}</Badge>
        {total === 0 && <p className="text-sm text-slate-600">Every signed visit has a claim.</p>}
      </header>
      {error && (
        <div className="px-5 pt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {visits.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {visits.map((visit) => (
            <li key={visit.encounterId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 text-sm">
              <div className="min-w-48">
                <p className="font-medium text-slate-900">
                  {access.canOpenChart ? (
                    // No prefetch: opening a chart is an audited VIEW.
                    <Link href={`/patients/${visit.patient.id}`} prefetch={false} className="text-teal-800 hover:underline">
                      {visit.patient.name}
                    </Link>
                  ) : (
                    visit.patient.name
                  )}{" "}
                  <span className="font-mono text-xs font-normal whitespace-nowrap text-slate-500">{visit.patient.mrn}</span>
                </p>
                <p className="text-xs text-slate-600">
                  {formatVisitDate(visit.visitDate, visit.timeZone)} · {visit.provider} · {visit.payer}
                </p>
              </div>
              <p className="min-w-0 flex-1 text-xs text-slate-700">
                <span className="font-medium">ICD-10</span> {visit.diagnoses.join(", ") || "none"}
                <br />
                <span className="font-medium">CPT</span>{" "}
                {visit.procedures.length > 0 ? visit.procedures.join(", ") : "none on the note; add them on the claim"}
              </p>
              {access.canManage && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => generate(visit.encounterId)}
                  className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {pending && billing === visit.encounterId ? "Generating…" : "Generate Superbill"}
                  <span className="sr-only"> for {visit.patient.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {total > visits.length && (
        <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-600">
          Showing the {visits.length} oldest of {total}.
        </p>
      )}
    </section>
  );
}
