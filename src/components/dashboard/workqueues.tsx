import Link from "next/link";
import { canCheckIn, formatTime, TONES, waitingSince } from "@/src/lib/appointment-format";
import { formatCents, formatVisitDate } from "@/src/lib/billing-format";
import type { DashboardData } from "@/src/lib/dashboard";
import { AUTH_STATUS_CLASS, AUTH_STATUS_LABELS, CATEGORY_CLASS, CATEGORY_LABELS } from "@/src/lib/document-format";
import { VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { formatDate } from "@/src/lib/patient-format";
import { Badge, ClinicalCard, EmptyState } from "../clinical/ui";
import { StatusPill } from "../schedule/status-pill";
import { TelehealthBadge } from "../schedule/telehealth-badge";
import { WaitTimer } from "../schedule/wait-timer";

const LINK = "font-medium text-teal-800 hover:underline";

// Links here are never prefetched: opening a chart, schedule or claim is an audited VIEW.
function HeaderLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={`text-sm ${LINK}`}>
      {children}
    </Link>
  );
}

function Row({
  href,
  title,
  badge,
  children,
}: {
  /** Plain text when the user may not open the page. */
  href: string | null;
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {href ? (
          <Link href={href} prefetch={false} className={LINK}>
            {title}
          </Link>
        ) : (
          <span className="font-medium text-slate-900">{title}</span>
        )}
        {badge}
      </div>
      <p className="text-xs text-slate-600">{children}</p>
    </li>
  );
}

function Queue({
  title,
  total,
  shown,
  empty,
  children,
}: {
  title: string;
  total: number;
  shown: number;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4 first:mt-0">
      <h3 className="mb-1 text-sm font-semibold text-slate-700">
        {title} ({total})
      </h3>
      {total === 0 ? <EmptyState>{empty}</EmptyState> : <ul className="divide-y divide-slate-100">{children}</ul>}
      {total > shown && (
        <p className="mt-1 text-xs text-slate-600">
          Showing {shown} of {total}.
        </p>
      )}
    </div>
  );
}

const SEVERITY = {
  critical: <Badge className="bg-red-700 font-bold text-white">Critical</Badge>,
  abnormal: <Badge className="bg-amber-100 text-amber-900">Abnormal</Badge>,
  normal: null,
};

function VisitTimer({ visit, loadedAt }: { visit: Parameters<typeof waitingSince>[0]; loadedAt: string }) {
  const since = waitingSince(visit);
  return since && <WaitTimer since={since} checkedInAt={visit.checkedInAt} loadedAt={loadedAt} />;
}

export function Workqueues({ data }: { data: DashboardData }) {
  const { schedule, labs, draftNotes, priorAuths, documents, billing, canOpenChart } = data;
  return (
    <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
      {schedule && (
        <ClinicalCard title="Today's Clinic Schedule" action={<HeaderLink href="/schedule">Open schedule</HeaderLink>}>
          {schedule.appointments.length === 0 ? (
            <EmptyState>No appointments today.</EmptyState>
          ) : (
            <ul
              tabIndex={0}
              aria-label="Today's appointments"
              className="-my-2 max-h-96 divide-y divide-slate-100 overflow-y-auto"
            >
              {schedule.appointments.map((visit) => (
                <li key={visit.id} className="flex gap-3 py-2 text-sm">
                  <p className="w-18 shrink-0 font-medium text-slate-900 tabular-nums">
                    {formatTime(visit.startTime, visit.timeZone)}
                  </p>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      {canOpenChart ? (
                        <Link href={`/patients/${visit.patient.id}`} prefetch={false} className={LINK}>
                          {visit.patient.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-900">{visit.patient.name}</span>
                      )}
                      <span className="flex flex-wrap items-center gap-1.5">
                        {visit.isTelehealth && <TelehealthBadge />}
                        {canCheckIn(visit.status, visit.isTelehealth) && (
                          <Badge className={TONES.slate}>Standby</Badge>
                        )}
                        <VisitTimer visit={visit} loadedAt={data.loadedAt} />
                        <StatusPill status={visit.status} />
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {VISIT_TYPE_LABELS[visit.visitType]} ·{" "}
                      {!visit.isTelehealth && `${visit.roomNumber ?? "No room yet"} · `} {visit.provider}
                      {visit.location && ` · ${visit.location}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ClinicalCard>
      )}

      {labs && (
        <ClinicalCard title={draftNotes ? "Clinical Inbox: Labs & Unsigned Notes" : "Clinical Inbox: Labs"}>
          <Queue title="Labs to sign off" total={labs.total} shown={labs.orders.length} empty="No results waiting for review.">
            {labs.orders.map((order) => (
              <Row
                key={order.id}
                href={`/patients/${order.patient.id}/labs`}
                title={order.patient.name}
                badge={SEVERITY[order.severity]}
              >
                <span className="font-mono">{order.orderNumber}</span> · {order.tests}
              </Row>
            ))}
          </Queue>
          {draftNotes && (
            <Queue title="Unsigned notes" total={draftNotes.total} shown={draftNotes.notes.length} empty="Every note is signed.">
              {draftNotes.notes.map((note) => (
                <Row
                  key={note.id}
                  href={`/patients/${note.patient.id}/encounters/${note.id}`}
                  title={note.patient.name}
                  badge={<span className="text-xs text-slate-600">{formatVisitDate(note.visitDate, note.timeZone)}</span>}
                >
                  {note.chiefComplaint ?? VISIT_TYPE_LABELS[note.visitType]} · {note.provider}
                </Row>
              ))}
            </Queue>
          )}
        </ClinicalCard>
      )}

      {priorAuths && documents && (
        <ClinicalCard title="Prior Authorizations & Unreviewed Docs">
          <Queue
            title="Prior authorizations"
            total={priorAuths.total}
            shown={priorAuths.requests.length}
            empty="No open or expiring authorizations."
          >
            {priorAuths.requests.map((auth) => (
              <Row
                key={auth.id}
                href={`/patients/${auth.patient.id}/documents`}
                title={auth.patient.name}
                badge={
                  auth.status === "APPROVED" && auth.expirationDate ? (
                    <Badge className="bg-orange-100 text-orange-900">Expires {formatDate(auth.expirationDate)}</Badge>
                  ) : (
                    <Badge className={AUTH_STATUS_CLASS[auth.status]}>{AUTH_STATUS_LABELS[auth.status]}</Badge>
                  )
                }
              >
                {auth.serviceDescription} · {auth.payerNameSnapshot}
              </Row>
            ))}
          </Queue>
          <Queue
            title="Documents to review"
            total={documents.total}
            shown={documents.documents.length}
            empty="No documents waiting for review."
          >
            {documents.documents.map((document) => (
              <Row
                key={document.id}
                href={`/patients/${document.patient.id}/documents`}
                title={document.patient.name}
                badge={<Badge className={CATEGORY_CLASS[document.category]}>{CATEGORY_LABELS[document.category]}</Badge>}
              >
                {document.title} · {formatDate(document.documentDate)}
              </Row>
            ))}
          </Queue>
        </ClinicalCard>
      )}

      {billing && (
        <ClinicalCard
          title="Revenue Cycle: Ready to Bill & Denied Claims"
          action={<HeaderLink href="/billing">Open billing</HeaderLink>}
        >
          <Queue
            title="Ready to bill"
            total={billing.ready.total}
            shown={billing.ready.visits.length}
            empty="Every signed visit has a claim."
          >
            {billing.ready.visits.map((visit) => (
              <Row
                key={visit.encounterId}
                href="/billing"
                title={visit.patient.name}
                badge={<span className="text-xs text-slate-600">{formatVisitDate(visit.visitDate, visit.timeZone)}</span>}
              >
                {visit.provider} · {visit.payer}
              </Row>
            ))}
          </Queue>
          <Queue
            title="Denied claims"
            total={billing.denied.total}
            shown={billing.denied.claims.length}
            empty="No denied claims."
          >
            {billing.denied.claims.map((claim) => (
              <Row
                key={claim.id}
                href={`/billing/${claim.id}`}
                title={claim.patient}
                badge={<span className="text-xs font-medium text-slate-900">{formatCents(claim.balanceDueCents)}</span>}
              >
                <span className="font-mono">{claim.claimNumber}</span> · {claim.payerNameSnapshot} · {claim.denialReason}
              </Row>
            ))}
          </Queue>
        </ClinicalCard>
      )}
    </div>
  );
}
