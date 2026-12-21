// Work a provider hands to a nurse from a draft note. Every query is limited to
// the session's organization. Every change re-checks permissions and is saved
// in one transaction with its AuditLog rows, together with the visit's move to
// or from Needs Procedure. Completed and cancelled tasks are final (database).
import "server-only";
import type { Appointment, Prisma } from "@/app/generated/prisma/client";
import { canSendToNurse } from "./appointment-format";
import { applyChange, isTelehealthVisit, lockAppointment } from "./appointments";
import type { Session } from "./auth";
import { audit, ClinicalInputError, withPatientLock } from "./clinical";
import { requireNoteAccess } from "./encounters";
import { canUseLocation, getLocationAccess } from "./location-access";
import { type DbClient, prisma } from "./prisma";
import { isOpenTask, type NoteTasks, OPEN_TASK } from "./task-format";
import type { TaskOrderInput } from "./task-input";

export const COMPLETE_TASKS = "tasks.complete";

const RESOURCE = "EncounterTask";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Task not found.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

/** The note's tasks, newest first. Records no audit entry: the page records the note's VIEW. */
export async function loadNoteTasks(
  organizationId: string,
  encounterId: string,
  db: DbClient = prisma,
): Promise<NoteTasks> {
  const name = { select: { firstName: true, lastName: true } };
  const [rows, visit] = await Promise.all([
    db.encounterTask.findMany({
      where: { organizationId, encounterId, deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        taskType: true,
        title: true,
        instructions: true,
        priority: true,
        status: true,
        completionNotes: true,
        completedAt: true,
        createdAt: true,
        orderedBy: name,
        completedBy: name,
      },
    }),
    db.appointment.findFirst({
      where: { organizationId, encounterId, deletedAt: null },
      select: { status: true, roomNumber: true, visitType: true, location: { select: { type: true } } },
    }),
  ]);
  return {
    tasks: rows.map(({ orderedBy, completedBy, completedAt, createdAt, ...task }) => ({
      ...task,
      orderedBy: personName(orderedBy),
      orderedAt: createdAt.toISOString(),
      completedBy: completedBy && personName(completedBy),
      completedAt: completedAt?.toISOString() ?? null,
    })),
    visit: visit && {
      status: visit.status,
      roomNumber: visit.roomNumber,
      canSend: canSendToNurse(visit.status, visit.visitType === "TELEHEALTH" || visit.location.type === "TELEHEALTH"),
    },
  };
}

/** Locks the note's appointment, if it has one. Refuses one at a location this user can't use. */
async function lockVisit(tx: Tx, session: Session, encounterId: string): Promise<Appointment | null> {
  const { organizationId } = session;
  const found = await tx.appointment.findFirst({
    where: { organizationId, encounterId, deletedAt: null },
    select: { id: true },
  });
  return found && lockAppointment(tx, session, found.id);
}

/** Once the last open task is closed, a visit waiting for the nurse moves on. */
async function leaveNurse(
  tx: Tx,
  session: Session,
  encounterId: string,
  visit: Appointment | null,
  status: "PROCEDURE_DONE" | "WITH_PROVIDER",
) {
  if (visit?.status !== "NEEDS_PROCEDURE") return false;
  const open = await tx.encounterTask.count({
    where: { organizationId: session.organizationId, encounterId, deletedAt: null, status: { in: OPEN_TASK } },
  });
  if (open > 0) return false;
  await applyChange(tx, session, visit, { status });
  return true;
}

export async function orderTask(session: Session, patientId: string, encounterId: string, input: TaskOrderInput) {
  const { organizationId, userId } = session;
  if (!UUID_PATTERN.test(encounterId)) throw new ClinicalInputError("Visit not found.");
  return withPatientLock(session, patientId, async (tx) => {
    await requireNoteAccess(tx, session, "edit");
    const note = await tx.encounter.findFirst({
      where: { organizationId, id: encounterId, patientId, deletedAt: null },
      select: { status: true },
    });
    if (!note) throw new ClinicalInputError("Visit not found.");
    if (note.status !== "DRAFT") throw new ClinicalInputError("This note is already signed, so tasks can't be ordered on it.");

    const { sendToNurse, ...fields } = input;
    const visit = sendToNurse ? await lockVisit(tx, session, encounterId) : null;
    if (sendToNurse && visit?.status !== "NEEDS_PROCEDURE") {
      if (!visit || !canSendToNurse(visit.status, await isTelehealthVisit(tx, organizationId, visit))) {
        throw new ClinicalInputError(
          "The patient is no longer in a room, so the visit can't be sent to the nurse. Untick that box to order the task anyway.",
        );
      }
    }
    const row = await tx.encounterTask.create({
      data: { organizationId, encounterId, patientId, orderedByUserId: userId, ...fields },
    });
    await audit(tx, session, "CREATE", RESOURCE, row.id, {
      before: null,
      after: { encounterId, patientId, orderedByUserId: userId, ...fields, status: row.status },
    });
    if (visit && visit.status !== "NEEDS_PROCEDURE") await applyChange(tx, session, visit, { status: "NEEDS_PROCEDURE" });
    return loadNoteTasks(organizationId, encounterId, tx);
  });
}

/** Refuses a task that was closed since the page loaded, saying how. */
async function requireOpen(tx: Tx, organizationId: string, where: Prisma.EncounterTaskWhereInput) {
  const task = await tx.encounterTask.findFirst({
    where: { ...where, organizationId, deletedAt: null },
    include: {
      completedBy: { select: { firstName: true, lastName: true } },
      encounter: { select: { locationId: true } },
    },
  });
  if (!task) throw new ClinicalInputError(NOT_FOUND);
  if (!isOpenTask(task)) {
    throw new ClinicalInputError(
      task.completedBy
        ? `${personName(task.completedBy)} already completed this task.`
        : "This task was already cancelled.",
    );
  }
  return task;
}

export async function cancelTask(session: Session, patientId: string, encounterId: string, taskId: string) {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(encounterId) || !UUID_PATTERN.test(taskId)) throw new ClinicalInputError(NOT_FOUND);
  return withPatientLock(session, patientId, async (tx) => {
    await requireNoteAccess(tx, session, "edit");
    const task = await requireOpen(tx, organizationId, { id: taskId, encounterId, patientId });
    const visit = await lockVisit(tx, session, encounterId);
    await tx.encounterTask.update({
      where: { organizationId_id: { organizationId, id: taskId } },
      data: { status: "CANCELLED" },
    });
    await audit(tx, session, "UPDATE", RESOURCE, taskId, {
      before: { status: task.status },
      after: { status: "CANCELLED" },
    });
    await leaveNurse(tx, session, encounterId, visit, "WITH_PROVIDER");
    return loadNoteTasks(organizationId, encounterId, tx);
  });
}

/** Completes a task with the nurse's notes. Returns what to tell the nurse. */
export async function completeTask(session: Session, taskId: string, completionNotes: string): Promise<string> {
  const { organizationId, userId } = session;
  const found = UUID_PATTERN.test(taskId)
    ? await prisma.encounterTask.findFirst({
        where: { organizationId, id: taskId, deletedAt: null },
        select: { patientId: true },
      })
    : null;
  if (!found) throw new ClinicalInputError(NOT_FOUND);

  return withPatientLock(
    session,
    found.patientId,
    async (tx) => {
      const task = await requireOpen(tx, organizationId, { id: taskId });
      // Checks the visit's location. A note without a visit has its own.
      const visit = await lockVisit(tx, session, task.encounterId);
      if (!visit && !canUseLocation(await getLocationAccess(userId, organizationId, tx), task.encounter.locationId)) {
        throw new ClinicalInputError("This task is at a location you don't have access to.");
      }
      const completedAt = new Date();
      await tx.encounterTask.update({
        where: { organizationId_id: { organizationId, id: taskId } },
        data: { status: "COMPLETED", completionNotes, completedAt, completedByUserId: userId },
      });
      await audit(tx, session, "UPDATE", RESOURCE, taskId, {
        before: { status: task.status, completionNotes: task.completionNotes, completedAt: null, completedByUserId: null },
        after: { status: "COMPLETED", completionNotes, completedAt: completedAt.toISOString(), completedByUserId: userId },
      });
      const moved = await leaveNurse(tx, session, task.encounterId, visit, "PROCEDURE_DONE");
      return `Completed "${task.title}".${moved ? " The provider can see the patient is back from the procedure." : ""}`;
    },
    [COMPLETE_TASKS],
  );
}
