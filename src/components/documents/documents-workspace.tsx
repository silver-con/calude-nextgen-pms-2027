"use client";

import type { DocumentAccess, DocumentItem, PriorAuthItem, PriorAuthOptions } from "@/src/lib/document-format";
import { DocumentVault } from "./document-vault";
import { PriorAuthList } from "./prior-auth-list";

/** Prior authorizations, then the document vault. Saves return fresh records, so nothing here reloads the page. */
export function DocumentsWorkspace({
  patientId,
  documents,
  priorAuths,
  access,
  options,
  today,
  timeZone,
}: {
  patientId: string;
  documents: DocumentItem[];
  priorAuths: PriorAuthItem[];
  access: DocumentAccess;
  /** Null for people who can't manage prior authorizations. */
  options: PriorAuthOptions | null;
  /** The clinic's date, YYYY-MM-DD. */
  today: string;
  timeZone: string;
}) {
  return (
    <div className="mt-5 space-y-6">
      <PriorAuthList patientId={patientId} initial={priorAuths} options={options} today={today} timeZone={timeZone} />
      <DocumentVault patientId={patientId} initial={documents} access={access} today={today} timeZone={timeZone} />
    </div>
  );
}
