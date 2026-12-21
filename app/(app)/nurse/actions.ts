"use server";

// Nurse Station saves and timed updates. Permissions are checked here and again
// inside each transaction. Actions return fresh queues instead of re-rendering
// the page, so none of them records an extra VIEW.
import { asUuid } from "@/src/lib/appointment-input";
import { changeRoom, changeStatus } from "@/src/lib/appointments";
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { completeTask } from "@/src/lib/encounter-tasks";
import { canOpenNurseStation, getNurseAccess, loadNurseStation } from "@/src/lib/nurse-station";
import type { NurseAccess, NurseStation } from "@/src/lib/task-format";
import { parseCompletion } from "@/src/lib/task-input";

type Result = ActionResult<NurseStation>;

/** Runs `save` (which returns the notice to show), then loads the queues again. */
async function withStation(
  allowed: (access: NurseAccess) => boolean,
  save?: (session: Session) => Promise<string | undefined | { errors: ClinicalErrors }>,
): Promise<Result> {
  const fail = (form: string): Result => ({ ok: false, errors: { form } });
  const refusal = "You don't have permission to do this.";
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!canOpenNurseStation(permissions) || !allowed(getNurseAccess(permissions))) return fail(refusal);

  try {
    const saved = await save?.(session);
    if (typeof saved === "object") return { ok: false, errors: saved.errors };
    return { ok: true, data: await loadNurseStation(session), notice: saved };
  } catch (error) {
    if (error instanceof ClinicalInputError) return { ok: false, errors: { form: error.message, [error.field]: error.message } };
    if (error instanceof ForbiddenError) return fail(refusal);
    console.error("Nurse Station action failed:", error);
    return fail("Couldn't save the change. Please try again.");
  }
}

export async function refreshNurseStationAction(): Promise<Result> {
  return withStation(() => true);
}

export async function completeTaskAction(taskId: string, formData: FormData): Promise<Result> {
  return withStation(
    ({ canComplete }) => canComplete,
    async (session) => {
      const parsed = parseCompletion(formData);
      return parsed.ok ? completeTask(session, String(taskId), parsed.input) : { errors: parsed.errors };
    },
  );
}

/** One step forward or back. changeStatus checks which permission this step needs. */
export async function moveVisitAction(
  id: string,
  expectedUpdatedAt: string,
  change: "advance" | "undo",
  roomId: string | null = null,
): Promise<Result> {
  return withStation(
    ({ canRoom }) => canRoom,
    async (session) => {
      if (change !== "advance" && change !== "undo") return { errors: { form: "Unknown status change." } };
      await changeStatus(session, String(id), expectedUpdatedAt, change, null, asUuid(roomId));
      return undefined;
    },
  );
}

export async function changeVisitRoomAction(id: string, expectedUpdatedAt: string, roomId: string): Promise<Result> {
  return withStation(
    ({ canRoom }) => canRoom,
    async (session) => {
      await changeRoom(session, String(id), expectedUpdatedAt, asUuid(roomId));
      return "Room changed.";
    },
  );
}
