import Link from "next/link";
import { CLAIM_PAGE_SIZE, type listClaims } from "@/src/lib/billing";
import { formatCents, formatVisitDate } from "@/src/lib/billing-format";
import type { ClaimsQuery } from "@/src/lib/billing-input";
import { claimsHref } from "./claim-filters";
import { ClaimStatusPill } from "./claim-status-pill";

type Props = Awaited<ReturnType<typeof listClaims>> & { query: ClaimsQuery };

export function ClaimsTable({ claims, total, page, pageCount, query }: Props) {
  if (claims.length === 0) {
    return (
      <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        {query.q || query.status !== "ALL" ? "No claims match." : "No claims yet."}
      </p>
    );
  }
  const firstShown = (page - 1) * CLAIM_PAGE_SIZE + 1;
  const pageLink = (target: number, enabled: boolean, label: string) =>
    enabled ? (
      <Link href={claimsHref(query.q, query.status, target)} className="font-medium text-teal-700 hover:underline">
        {label}
      </Link>
    ) : (
      <span className="text-slate-400">{label}</span>
    );

  return (
    <>
      <div className="relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-2xl text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Claim #</th>
              <th className="px-4 py-2.5 font-medium">Visit date</th>
              <th className="px-4 py-2.5 font-medium">Patient</th>
              <th className="px-4 py-2.5 font-medium">Payer</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Charges</th>
              <th className="px-4 py-2.5 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {claims.map((claim) => (
              <tr key={claim.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 whitespace-nowrap">
                  {/* No prefetch: opening a claim is an audited VIEW. */}
                  <Link
                    href={`/billing/${claim.id}`}
                    prefetch={false}
                    className="font-mono text-xs font-medium text-teal-800 hover:underline"
                  >
                    {claim.claimNumber}
                  </Link>
                </td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatVisitDate(claim.visitDate, claim.timeZone)}</td>
                <td className="px-4 py-3">
                  {claim.patient.name}
                  <span className="block font-mono text-xs text-slate-500">{claim.patient.mrn}</span>
                </td>
                <td className="px-4 py-3">{claim.payer}</td>
                <td className="px-4 py-3">
                  <ClaimStatusPill status={claim.status} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatCents(claim.totalChargeCents)}</td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{formatCents(claim.balanceDueCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p>
          Showing {firstShown}–{firstShown + claims.length - 1} of {total}
        </p>
        {pageCount > 1 && (
          <div className="flex items-center gap-4">
            {pageLink(page - 1, page > 1, "‹ Previous")}
            <span>
              Page {page} of {pageCount}
            </span>
            {pageLink(page + 1, page < pageCount, "Next ›")}
          </div>
        )}
      </nav>
    </>
  );
}
