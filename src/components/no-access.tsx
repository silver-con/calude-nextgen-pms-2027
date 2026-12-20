export function NoAccess({ permission }: { permission: string }) {
  return (
    <div className="max-w-lg rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="font-semibold text-slate-900">No access</h2>
      <p className="mt-1 text-sm text-slate-600">
        Your account doesn&apos;t have the{" "}
        <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{permission}</code> permission needed to view
        this page. Ask a clinic admin if you need it.
      </p>
    </div>
  );
}
