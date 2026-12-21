import { formatCents } from "@/src/lib/billing-format";

export type Tile = { label: string; cents: number; detail?: string; strong?: boolean };

/** Money tiles in one row. Used for the clinic totals and for one claim. */
export function KpiStrip({ label, tiles }: { label: string; tiles: Tile[] }) {
  return (
    <dl
      aria-label={label}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 lg:grid-cols-5"
    >
      {tiles.map(({ label: name, cents, detail, strong }) => (
        <div key={name} className="bg-white px-4 py-3 last:max-lg:col-span-2">
          <dt className="text-xs font-medium text-slate-500">{name}</dt>
          <dd className={`mt-1 text-lg font-semibold tabular-nums ${strong ? "text-teal-800" : "text-slate-900"}`}>
            {formatCents(cents)}
          </dd>
          {detail && <dd className="mt-0.5 text-xs text-slate-500">{detail}</dd>}
        </div>
      ))}
    </dl>
  );
}
