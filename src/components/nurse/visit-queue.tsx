"use client";

import Link from "next/link";
import { useState } from "react";
import { formatTime, isRoomingStep, nextStep, previousStatus, ROOMED, STATUS_LABELS, waitingSince } from "@/src/lib/appointment-format";
import { formatIsoDate } from "@/src/lib/clinical-format";
import type { NurseAccess, NurseVisit } from "@/src/lib/task-format";
import { Badge, ClinicalCard, EmptyState, Notice, SmallButton } from "../clinical/ui";
import { RoomSelector } from "../schedule/room-selector";
import { StatusPill } from "../schedule/status-pill";
import { TelehealthBadge } from "../schedule/telehealth-badge";
import { WaitTimer } from "../schedule/wait-timer";
import { PatientLink } from "./patient-link";

type Props = {
  access: NurseAccess;
  loadedAt: string;
  busy: boolean;
  error: { id: string; text: string } | null;
  showLocation: boolean;
  onMove: (visit: NurseVisit, change: "advance" | "undo", roomId?: string) => void;
  onChangeRoom: (visit: NurseVisit, roomId: string) => void;
};

export function VisitQueue({
  title,
  subtitle,
  empty,
  visits,
  intake = false,
  error,
  ...props
}: Props & { title: string; subtitle: string; empty: string; visits: NurseVisit[]; intake?: boolean }) {
  return (
    <ClinicalCard title={`${title} (${visits.length})`} subtitle={subtitle}>
      {visits.length === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <ul className="-my-3 divide-y divide-slate-100">
          {visits.map((visit) => (
            <VisitRow
              key={visit.id}
              visit={visit}
              intake={intake}
              error={error?.id === visit.id ? error.text : null}
              {...props}
            />
          ))}
        </ul>
      )}
    </ClinicalCard>
  );
}

function VisitRow({
  visit,
  intake,
  access,
  loadedAt,
  busy,
  error,
  showLocation,
  onMove,
  onChangeRoom,
}: Omit<Props, "error"> & { visit: NurseVisit; intake: boolean; error: string | null }) {
  const { status, isTelehealth, patient, timeZone } = visit;
  // Tied to the version on screen: any saved change closes the room list.
  const [panel, setPanel] = useState<{ kind: "advance" | "room"; version: string } | null>(null);
  const open = panel?.version === visit.updatedAt ? panel.kind : null;
  const show = (kind: "advance" | "room") => setPanel({ kind, version: visit.updatedAt });

  const since = waitingSince(visit);
  const next = nextStep(status, isTelehealth);
  const previous = previousStatus(status, visit.checkedInAt !== null, isTelehealth);
  const canMoveTo = (to: NurseVisit["status"]) => access.canManage || (access.canRoom && isRoomingStep(status, to));
  const rooming = next?.to === "IN_ROOM";
  const needsVitals = !isTelehealth && status === "IN_ROOM" && !visit.hasVitals;
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="flex flex-wrap items-center gap-x-2">
          <PatientLink patient={patient} canOpen={access.canOpenChart} />
          <span className="text-xs text-slate-500">
            <span className="font-mono">{patient.mrn}</span> · {patient.age}
          </span>
        </p>
        <span className="flex flex-wrap items-center gap-1.5">
          {visit.otherDay && <Badge className="bg-amber-100 text-amber-900">From {formatIsoDate(visit.otherDay)}</Badge>}
          {isTelehealth && <TelehealthBadge />}
          {since && <WaitTimer since={since} checkedInAt={visit.checkedInAt} loadedAt={loadedAt} />}
          <StatusPill status={status} />
        </span>
      </div>
      <p className="mt-1 text-slate-800">{visit.reasonForVisit}</p>
      <p className="mt-1 text-xs text-slate-600">
        {!isTelehealth && <span className="font-semibold text-slate-900">{visit.roomNumber ?? "No room yet"} · </span>}
        {formatTime(visit.startTime, timeZone)} with {visit.provider}
        {visit.checkedInAt && ` · Checked in ${formatTime(visit.checkedInAt, timeZone)}`}
        {showLocation && ` · ${visit.location.name}`}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {next && canMoveTo(next.to) && (
          <button
            type="button"
            disabled={busy || needsVitals}
            onClick={() => (rooming ? show("advance") : onMove(visit, "advance"))}
            className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {next.label}
          </button>
        )}
        {intake && access.canOpenChart && (
          <Link
            href={`/patients/${patient.id}/clinical`}
            prefetch={false}
            className="rounded border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
          >
            Vitals / Allergies / Meds
          </Link>
        )}
        {intake && !isTelehealth && (
          <span className={`text-xs font-medium ${needsVitals ? "text-amber-800" : "text-green-800"}`}>
            {needsVitals ? "Vitals needed" : "✓ Vitals recorded"}
          </span>
        )}
        {access.canRoom && !isTelehealth && ROOMED.includes(status) && (
          <SmallButton disabled={busy} onClick={() => show("room")}>
            Change Room
          </SmallButton>
        )}
        {/* Undoing a check-in belongs to the front desk, on the Schedule. */}
        {previous && status !== "CHECKED_IN" && canMoveTo(previous) && (
          <SmallButton disabled={busy} onClick={() => onMove(visit, "undo")}>
            Undo to {STATUS_LABELS[previous]}
          </SmallButton>
        )}
      </div>
      {open && (
        <RoomSelector
          appointment={visit}
          submitLabel={open === "advance" ? "Move to Room" : "Change Room"}
          busy={busy}
          onChoose={(roomId) => (open === "room" ? onChangeRoom(visit, roomId) : onMove(visit, "advance", roomId))}
          onClose={() => setPanel(null)}
        />
      )}
      {error && (
        <div className="mt-2 -mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </li>
  );
}
