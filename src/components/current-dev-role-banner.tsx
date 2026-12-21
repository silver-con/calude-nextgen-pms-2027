import { Suspense } from "react";
import { getSessionState, isDevAuthBypassEnabled } from "@/src/lib/auth";
import { listDevUserGroups } from "@/src/lib/dev-users";
import { DevRoleBanner } from "./dev-role-banner";

/** The development role switcher. Renders nothing outside local development. */
export function CurrentDevRoleBanner() {
  if (!isDevAuthBypassEnabled()) return null;
  return (
    <Suspense fallback={<div className="h-10 bg-slate-900" />}>
      <Banner />
    </Suspense>
  );
}

// Uses the session state, not the session, so it still works when the current clinic is suspended.
async function Banner() {
  const [state, groups] = await Promise.all([getSessionState(), listDevUserGroups()]);
  if (state.status === "none") return null;
  return <DevRoleBanner currentEmail={state.status === "active" ? state.session.email : state.email} groups={groups} />;
}
