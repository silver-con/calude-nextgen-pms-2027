// Checks nurse task input before it reaches the database, so staff see a clear
// message instead of a database error.
import { EncounterTaskType, TaskPriority } from "@/app/generated/prisma/enums";
import { line } from "./appointment-input";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";

export type TaskOrderInput = {
  taskType: EncounterTaskType;
  title: string;
  priority: TaskPriority;
  instructions: string | null;
  /** Also move the visit to Needs Procedure. */
  sendToNurse: boolean;
};

export const MAX_TASK_TITLE = 200;
export const MAX_TASK_TEXT = 1000;

/** Line breaks are kept. */
const paragraphs = (value: unknown) =>
  typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() || null : null;
const oneOf = <T extends string>(values: Record<string, T>, value: unknown) =>
  Object.values(values).find((item) => item === value) ?? null;

export function parseTaskOrder(formData: FormData): Parsed<TaskOrderInput> {
  const errors: ClinicalErrors = {};
  const taskType = oneOf(EncounterTaskType, formData.get("taskType"));
  if (!taskType) errors.taskType = "Choose a task type.";
  const priority = oneOf(TaskPriority, formData.get("priority"));
  if (!priority) errors.priority = "Choose a priority.";
  const title = line(formData.get("title"));
  if (!title) errors.title = "Title is required.";
  else if (title.length > MAX_TASK_TITLE) errors.title = `Title must be ${MAX_TASK_TITLE} characters or fewer.`;
  const instructions = paragraphs(formData.get("instructions"));
  if (instructions && instructions.length > MAX_TASK_TEXT) {
    errors.instructions = `Instructions must be ${MAX_TASK_TEXT} characters or fewer.`;
  }
  if (!taskType || !priority || !title || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { taskType, title, priority, instructions, sendToNurse: formData.get("sendToNurse") === "on" } };
}

export function parseCompletion(formData: FormData): Parsed<string> {
  const notes = paragraphs(formData.get("completionNotes"));
  if (!notes) return { ok: false, errors: { completionNotes: "Completion notes are required." } };
  if (notes.length > MAX_TASK_TEXT) {
    return { ok: false, errors: { completionNotes: `Completion notes must be ${MAX_TASK_TEXT} characters or fewer.` } };
  }
  return { ok: true, input: notes };
}
