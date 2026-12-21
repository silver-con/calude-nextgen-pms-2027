import { openTasksText, type TaskItem } from "@/src/lib/task-format";

/** Why "Sign & Close Note" is off, with a way to the tasks that hold it. */
export function SignLockBanner({ tasks, onShow }: { tasks: TaskItem[]; onShow: () => void }) {
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
    >
      <p>
        <span aria-hidden>🔒 </span>
        <strong>Can&apos;t sign yet.</strong> {openTasksText(tasks)}
      </p>
      {/* A button, not a link: links ask about unsaved changes first. */}
      <button type="button" onClick={onShow} className="text-xs font-semibold underline hover:no-underline">
        Show nurse tasks
      </button>
    </div>
  );
}
