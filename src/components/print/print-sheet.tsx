import Link from "next/link";
import type { Letterhead } from "./letterhead";

/** One handout: a white sheet on screen, plain paper when printed. */
export function PrintSheet({
  letterhead,
  title,
  details,
  showTaxId = false,
  banner,
  footer,
  children,
}: {
  letterhead: Letterhead;
  title: string;
  /** Shown under the title, e.g. the visit date. */
  details: [label: string, value: string][];
  showTaxId?: boolean;
  /** A warning across the top, e.g. "VOID". */
  banner?: string;
  footer: string;
  children: React.ReactNode;
}) {
  const { organization, facility, address, phone, npi, taxId } = letterhead;
  return (
    <article className="mx-auto max-w-[8.5in] rounded-lg border border-slate-200 bg-white p-6 text-sm text-black sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:text-[10pt] print:leading-snug">
      {banner && (
        <p className="mb-4 border-2 border-black py-1.5 text-center text-base font-bold tracking-widest">{banner}</p>
      )}
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 border-b-2 border-black pb-4 print:pb-2">
        <div>
          <p className="text-lg font-bold">{organization}</p>
          <p className="font-medium">{facility}</p>
          {address.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {phone && <p>Phone {phone}</p>}
          <p>{[showTaxId && taxId && `Tax ID (EIN) ${taxId}`, npi && `NPI ${npi}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="sm:text-right">
          <h1 className="text-lg font-bold">{title}</h1>
          <dl>
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="inline text-slate-700">{label}: </dt>
                <dd className="inline font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>
      {children}
      <footer className="mt-6 break-inside-avoid border-t border-slate-400 pt-3 print:mt-3 print:pt-2 text-xs text-slate-700">
        <p>{footer}</p>
        {phone && <p className="mt-1">Questions? Call {phone}.</p>}
      </footer>
    </article>
  );
}

export function PrintSection({
  title,
  note,
  children,
}: {
  title: string;
  /** Small text beside the title. */
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-5 print:mt-3">
      <h2 className="break-after-avoid border-b border-slate-400 pb-1 font-bold">
        {title}
        {note && <span className="ml-2 text-xs font-normal text-slate-700">{note}</span>}
      </h2>
      <div className="mt-2 print:mt-1">{children}</div>
    </section>
  );
}

/** Labeled values side by side. */
export function PrintFacts({ facts }: { facts: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 print:gap-y-1">
      {facts.map(([label, value]) => (
        <div key={label} className="break-inside-avoid">
          <dt className="text-xs text-slate-700">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A column whose heading starts with ">" is a right-aligned number. */
export function PrintTable({ headings, rows }: { headings: string[]; rows: { key: string; cells: React.ReactNode[] }[] }) {
  const align = headings.map((heading) => (heading.startsWith(">") ? "text-right tabular-nums whitespace-nowrap" : "text-left"));
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full">
        <thead className="border-b border-slate-400 text-xs">
          <tr>
            {headings.map((heading, index) => (
              <th key={heading} scope="col" className={`py-1 pr-3 font-semibold last:pr-0 ${align[index]}`}>
                {heading.replace(">", "")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {rows.map(({ key, cells }) => (
            <tr key={key} className="align-top">
              {cells.map((cell, index) => (
                <td key={headings[index]} className={`py-1.5 pr-3 last:pr-0 print:py-0.5 ${align[index]}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Shown instead of a handout that is missing, not printable, or not this clinic's. */
export function PrintNotFound({ title, text, href, label }: { title: string; text: string; href: string; label: string }) {
  return (
    <div className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="font-semibold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{text}</p>
      <Link href={href} prefetch={false} className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
        ‹ {label}
      </Link>
    </div>
  );
}
