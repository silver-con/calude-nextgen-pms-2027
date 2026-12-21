"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Screen only: the way back, and the browser's print dialog (which also saves PDFs). */
export function PrintToolbar({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  const router = useRouter();
  const opened = useRef(false);
  // Next.js keeps a page it leaves and shows it again on Back. Reload it then,
  // so the handout is current and this opening gets its own EXPORT entry too.
  // The timer keeps React's development double run from counting as a return.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (opened.current) router.refresh();
      opened.current = true;
    });
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div className="mx-auto mb-4 flex max-w-[8.5in] flex-wrap items-center justify-between gap-3 print:hidden">
      {/* No prefetch: opening a note or claim is an audited VIEW. */}
      <Link href={backHref} prefetch={false} className="text-sm font-medium text-teal-700 hover:underline">
        ‹ {backLabel}
      </Link>
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
      >
        Print / Save PDF
      </button>
    </div>
  );
}
