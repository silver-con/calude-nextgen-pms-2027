"use client";

import { useOptimistic, useState, useTransition } from "react";
import { switchDevUser } from "@/src/lib/dev-actions";

type DevUser = { email: string; name: string; roleName: string };

export function DevRoleBanner({ currentEmail, users }: { currentEmail: string; users: DevUser[] }) {
  const [email, setEmail] = useOptimistic(currentEmail);
  const [isPending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function switchTo(nextEmail: string) {
    setFailed(false);
    startTransition(async () => {
      setEmail(nextEmail);
      try {
        await switchDevUser(nextEmail);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div className="flex h-10 items-center gap-2 bg-slate-900 px-4 text-xs text-slate-300">
      <span className="rounded bg-amber-400 px-1.5 py-0.5 font-semibold text-slate-900">DEV</span>
      <label htmlFor="dev-user" className="hidden sm:inline">
        Logged in as
      </label>
      <select
        id="dev-user"
        aria-label="Logged in as"
        value={email}
        disabled={isPending}
        onChange={(event) => switchTo(event.target.value)}
        className="min-w-0 rounded border border-slate-600 bg-slate-800 px-2 py-1 font-medium text-white focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        {users.map((user) => (
          <option key={user.email} value={user.email}>
            {user.name} - {user.roleName}
          </option>
        ))}
      </select>
      <span role="status">{isPending ? "Switching…" : failed ? "Couldn't switch user." : ""}</span>
    </div>
  );
}
