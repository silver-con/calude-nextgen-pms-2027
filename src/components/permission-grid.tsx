"use client";

import { useOptimistic, useState, useTransition } from "react";
import { savePermission } from "@/app/(app)/admin/staff/actions";
import type { StaffPermission } from "@/src/lib/staff";

type Category = { name: string; permissions: StaffPermission[] };

export function PermissionGrid({ userId, categories }: { userId: string; categories: Category[] }) {
  return (
    <div className="space-y-4">
      {categories.map(({ name, permissions }) => (
        <fieldset key={name} className="rounded-lg border border-slate-200 bg-white">
          <legend className="sr-only">{name}</legend>
          <p aria-hidden className="border-b border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-900">
            {name}
          </p>
          <div className="divide-y divide-slate-100">
            {permissions.map((permission) => (
              <PermissionRow key={permission.id} userId={userId} permission={permission} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function PermissionRow({ userId, permission }: { userId: string; permission: StaffPermission }) {
  const { id, key, label, inherited, locked } = permission;
  const [effect, setEffect] = useOptimistic(permission.effect);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const allowed = effect === null ? inherited : effect === "GRANT";

  function save(nextAllowed: boolean) {
    setError(null);
    startTransition(async () => {
      setEffect(nextAllowed === inherited ? null : nextAllowed ? "GRANT" : "REVOKE");
      try {
        const result = await savePermission({ userId, permissionId: id, allowed: nextAllowed });
        if (!result.ok) setError(result.error);
      } catch {
        setError("Couldn't save this change. Please try again.");
      }
    });
  }

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <label className={`flex min-w-0 items-start gap-3 ${locked ? "" : "cursor-pointer"}`}>
          <input
            type="checkbox"
            checked={allowed}
            disabled={locked}
            onChange={(event) => save(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-teal-700"
          />
          <span>
            <span className="block text-sm text-slate-900">{label}</span>
            <span className="block text-xs text-slate-500">{key}</span>
          </span>
        </label>
        <div className="flex items-center gap-2 text-xs">
          <span role="status" className="text-slate-500">
            {isPending ? "Saving…" : ""}
          </span>
          {locked && <span className="text-slate-500">You can&apos;t remove your own access</span>}
          <StateLabel effect={effect} inherited={inherited} />
          {effect !== null && !locked && (
            <button
              type="button"
              onClick={() => save(inherited)}
              aria-label={`Reset "${label}" to role default`}
              className="rounded px-1.5 py-0.5 font-medium text-teal-700 underline-offset-2 hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-1 pl-7 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function StateLabel({ effect, inherited }: Pick<StaffPermission, "effect" | "inherited">) {
  if (effect === "GRANT") {
    return <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800">Granted</span>;
  }
  if (effect === "REVOKE") {
    return <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-800">Revoked</span>;
  }
  return <span className="text-slate-500">{inherited ? "From role" : "Not in role"}</span>;
}
