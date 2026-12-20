import type { Prisma } from "@/app/generated/prisma/client";

type Json = Prisma.JsonValue | undefined;
type JsonObject = { [key: string]: Json };

function asObject(value: Json): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : null;
}

function formatValue(value: Json): string {
  if (value === undefined) return "—";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

/** Whether a permission snapshot allows access. Null when it is not recorded. */
function isAllowed({ allowed, effect, inheritedFromRole }: JsonObject): boolean | null {
  if (typeof allowed === "boolean") return allowed;
  if (effect === "GRANT") return true;
  if (effect === "REVOKE") return false;
  return typeof inheritedFromRole === "boolean" ? inheritedFromRole : null;
}

function describeAccess(allowed: boolean | null) {
  return allowed === null ? "Unknown" : allowed ? "Allowed" : "Not allowed";
}

function getSummary(before: JsonObject | null, after: JsonObject | null, fields: string[], names: Map<string, string>) {
  if (before && after && typeof after.permission === "string") {
    const name = typeof after.userId === "string" ? names.get(after.userId) : undefined;
    return {
      title: name ? `${name} · ${after.permission}` : after.permission,
      detail: `${describeAccess(isAllowed(before))} → ${describeAccess(isAllowed(after))}`,
    };
  }
  return { title: `${fields.length} ${fields.length === 1 ? "field" : "fields"} changed`, detail: fields.join(", ") };
}

/** A one-line summary that opens to show every before and after value. */
export function AuditChanges({ changes, staffNames }: { changes: Json; staffNames: Map<string, string> }) {
  if (changes === null || changes === undefined) return <span className="text-slate-400">—</span>;

  const recorded = asObject(changes);
  const before = asObject(recorded?.before);
  const after = asObject(recorded?.after);
  // Not in the usual before/after form: show exactly what was recorded.
  if (!before && !after) {
    return (
      <details>
        <summary className="cursor-pointer text-slate-900">Recorded data</summary>
        <pre className="mt-2 rounded bg-slate-50 p-2 text-xs break-words whitespace-pre-wrap">
          {formatValue(changes)}
        </pre>
      </details>
    );
  }

  const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].map((name) => {
    const oldValue = formatValue(before?.[name]);
    const newValue = formatValue(after?.[name]);
    return { name, oldValue, newValue, changed: oldValue !== newValue };
  });
  const changed = fields.filter((field) => field.changed);
  const { title, detail } = getSummary(
    before,
    after,
    changed.map(({ name }) => name),
    staffNames,
  );

  return (
    <details>
      <summary className="cursor-pointer text-slate-900">
        {title}
        {detail && <span className="block pl-4 text-xs text-slate-500">{detail}</span>}
      </summary>
      <table className="mt-2 w-full rounded bg-slate-50 text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="px-2 py-1.5 font-medium">Field</th>
            <th className="px-2 py-1.5 font-medium">Before</th>
            <th className="px-2 py-1.5 font-medium">After</th>
          </tr>
        </thead>
        <tbody>
          {fields.map(({ name, oldValue, newValue, changed: isChanged }) => (
            <tr key={name} className={`align-top ${isChanged ? "text-slate-900" : "text-slate-500"}`}>
              <th scope="row" className={`px-2 py-1 ${isChanged ? "font-semibold" : "font-normal"}`}>
                {name}
              </th>
              <td className="px-2 py-1">
                <span className={`break-all whitespace-pre-wrap ${isChanged ? "rounded bg-red-100 px-1 text-red-800" : ""}`}>
                  {oldValue}
                </span>
              </td>
              <td className="px-2 py-1">
                <span
                  className={`break-all whitespace-pre-wrap ${isChanged ? "rounded bg-emerald-100 px-1 text-emerald-800" : ""}`}
                >
                  {newValue}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
