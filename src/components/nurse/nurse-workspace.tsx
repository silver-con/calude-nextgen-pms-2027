"use client";

import { useRef, useState, useTransition } from "react";
import {
  changeVisitRoomAction,
  completeTaskAction,
  moveVisitAction,
  refreshNurseStationAction,
} from "@/app/(app)/nurse/actions";
import { formatLongDate, formatTime } from "@/src/lib/appointment-format";
import type { ActionResult } from "@/src/lib/clinical-format";
import type { NurseAccess, NurseStation, NurseVisit } from "@/src/lib/task-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { useAutoRefresh } from "../use-auto-refresh";
import { RoomBoard } from "../schedule/room-board";
import { ProcedureQueue } from "./procedure-queue";
import { StandbyStrip } from "./standby-strip";
import { VisitQueue } from "./visit-queue";

/** The live queues. Saves and timed updates replace them in place, so neither records another VIEW. */
export function NurseWorkspace({ initial, access }: { initial: NurseStation; access: NurseAccess }) {
  const [station, setStation] = useState(initial);
  const [locationId, setLocationId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const [saving, startSaving] = useTransition();
  const [refreshing, startRefreshing] = useTransition();
  // Counts saves, so an update that was asked for before a save can't undo it on screen.
  const saves = useRef(0);

  function refresh() {
    const asked = saves.current;
    startRefreshing(async () => {
      const result = await refreshNurseStationAction().catch(() => null);
      setOffline(!result?.ok);
      if (result?.ok && saves.current === asked) setStation(result.data);
    });
  }
  useAutoRefresh(() => {
    if (!saving && !refreshing) refresh();
  });

  function saved(data: NurseStation, text?: string) {
    saves.current += 1;
    setStation(data);
    setOffline(false);
    setNotice(text ?? null);
    setError(null);
  }

  /** Runs a one-click change and shows its error on the visit. */
  function save({ id }: NurseVisit, action: () => Promise<ActionResult<NurseStation>>) {
    startSaving(async () => {
      try {
        const result = await action();
        if (result.ok) saved(result.data, result.notice);
        else setError({ id, text: result.errors.form });
      } catch {
        setError({ id, text: "Couldn't reach the server. Check your connection and try again." });
      }
    });
  }

  const here = (id: string) => !locationId || id === locationId;
  const visits = station.visits?.filter(({ location }) => here(location.id)) ?? null;
  const board = station.board?.filter(({ location }) => here(location.id)) ?? null;
  const queue = {
    loadedAt: station.loadedAt,
    access,
    busy: saving,
    error,
    showLocation: station.locations.length > 1 && !locationId,
    onMove: (visit: NurseVisit, change: "advance" | "undo", roomId?: string) =>
      save(visit, () => moveVisitAction(visit.id, visit.updatedAt, change, roomId)),
    onChangeRoom: (visit: NurseVisit, roomId: string) =>
      save(visit, () => changeVisitRoomAction(visit.id, visit.updatedAt, roomId)),
  };

  return (
    <>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Nurse Station</h1>
          <p className="text-sm text-slate-600">
            {formatLongDate(new Intl.DateTimeFormat("en-CA", { timeZone: station.timeZone }).format(new Date(station.loadedAt)))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {station.locations.length > 1 && (
            <label className="text-xs font-medium text-slate-700">
              <span className="sr-only">Location</span>
              <select
                value={locationId}
                onChange={(event) => setLocationId(event.target.value)}
                className={`${INPUT_CLASS} mt-0!`}
              >
                <option value="">All my locations</option>
                {station.locations.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className={`text-xs ${offline ? "font-semibold text-red-700" : "text-slate-500"}`}>
            {offline ? "Not updating. Last update " : "Updated "}
            {formatTime(station.loadedAt, station.timeZone)}
          </p>
          <button
            type="button"
            onClick={refresh}
            disabled={saving || refreshing}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Refresh
          </button>
        </div>
      </header>

      {notice && <Notice tone="info">{notice}</Notice>}
      {board && <RoomBoard rooms={board} loadedAt={station.loadedAt} />}
      {visits && <StandbyStrip visits={visits} />}
      <ProcedureQueue
        tasks={station.tasks.filter((task) => here(task.locationId))}
        now={station.loadedAt}
        access={access}
        onComplete={completeTaskAction}
        onSaved={saved}
      />
      {visits ? (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          <VisitQueue
            title="Ready for Intake"
            subtitle="Checked in by the front desk, waiting for a nurse"
            empty="Nobody is waiting for intake."
            visits={visits.filter(({ status }) => status === "CHECKED_IN")}
            {...queue}
          />
          <VisitQueue
            title="Intake in Progress"
            subtitle="In a room: record vitals, then mark ready for the doctor"
            empty="No intake is in progress."
            visits={visits.filter(({ status }) => status === "IN_ROOM")}
            intake
            {...queue}
          />
          <VisitQueue
            title="With Provider / Ready to Close"
            subtitle="Waiting for the provider, being seen, or back from a procedure"
            empty="Nobody is with a provider."
            visits={visits.filter(({ status }) =>
              ["READY_FOR_PROVIDER", "WITH_PROVIDER", "PROCEDURE_DONE"].includes(status),
            )}
            {...queue}
          />
        </div>
      ) : (
        <p className="mt-5 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          Today&apos;s visits need the <code className="rounded bg-slate-100 px-1">schedule.view</code> permission.
        </p>
      )}
    </>
  );
}
