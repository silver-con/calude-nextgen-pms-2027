import { Suspense } from "react";
import { DevRoleBanner } from "@/src/components/dev-role-banner";
import { Sidebar } from "@/src/components/sidebar";
import { getCurrentSession, getEffectivePermissions, isDevAuthBypassEnabled } from "@/src/lib/auth";
import { listStaff } from "@/src/lib/staff";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {isDevAuthBypassEnabled() && (
        <Suspense fallback={<div className="h-10 bg-slate-900" />}>
          <CurrentDevRoleBanner />
        </Suspense>
      )}
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="shrink-0 border-b border-slate-200 bg-white md:w-60 md:border-r md:border-b-0">
          <Suspense fallback={null}>
            <CurrentSidebar />
          </Suspense>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}

async function CurrentDevRoleBanner() {
  const session = await getCurrentSession();
  if (!session) return null;

  const staff = await listStaff(session.organizationId);
  return (
    <DevRoleBanner
      currentEmail={session.email}
      users={staff
        .filter((user) => user.isActive)
        .map((user) => ({
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          roleName: user.role.name,
        }))}
    />
  );
}

async function CurrentSidebar() {
  const session = await getCurrentSession();
  if (!session) return null;

  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  return <Sidebar organizationName={session.organizationName} permissions={[...permissions]} />;
}
