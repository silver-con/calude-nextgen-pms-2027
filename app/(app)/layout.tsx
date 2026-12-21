import { Suspense } from "react";
import { CurrentDevRoleBanner } from "@/src/components/current-dev-role-banner";
import { Sidebar } from "@/src/components/sidebar";
import { getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 print:block print:min-h-0 print:bg-white">
      <div className="contents print:hidden">
        <CurrentDevRoleBanner />
      </div>
      <div className="flex flex-1 flex-col md:flex-row print:block">
        <aside className="shrink-0 border-b border-slate-200 bg-white md:w-60 md:border-r md:border-b-0 print:hidden">
          <Suspense fallback={null}>
            <CurrentSidebar />
          </Suspense>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}

async function CurrentSidebar() {
  const session = await getCurrentSession();
  if (!session) return null;

  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  return (
    <Sidebar
      organizationName={session.organizationName}
      permissions={[...permissions]}
      isPlatformAdmin={session.isPlatformAdmin}
    />
  );
}
