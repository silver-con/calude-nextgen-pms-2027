import Form from "next/form";
import Link from "next/link";
import type { AuditLogFilters as Filters } from "@/src/lib/audit-logs";

const SELECT_CLASS =
  "mt-1 block rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700";

export function AuditLogFilters({
  filters,
  actions,
  staff,
}: {
  filters: Filters;
  actions: string[];
  staff: { id: string; name: string }[];
}) {
  return (
    <Form
      // Remount when the filters change, so the dropdowns always match the URL.
      key={`${filters.action}-${filters.staffId}`}
      action="/admin/audit-logs"
      className="mb-4 flex flex-wrap items-end gap-3"
    >
      <label className="text-xs font-medium text-slate-600">
        Action
        <select name="action" defaultValue={filters.action ?? ""} className={SELECT_CLASS}>
          <option value="">All actions</option>
          {actions.map((action) => (
            <option key={action} value={action}>
              {action}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">
        Staff member
        <select name="staff" defaultValue={filters.staffId ?? ""} className={SELECT_CLASS}>
          <option value="">All staff</option>
          {staff.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
      >
        Apply
      </button>
      {(filters.action || filters.staffId) && (
        <Link href="/admin/audit-logs" className="py-1.5 text-sm font-medium text-teal-700 hover:underline">
          Clear
        </Link>
      )}
    </Form>
  );
}
