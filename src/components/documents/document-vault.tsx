"use client";

import { useLayoutEffect, useState } from "react";
import {
  removeDocumentAction,
  reviewDocumentAction,
  updateDocumentAction,
} from "@/app/(app)/patients/[patientId]/documents/actions";
import { DocumentCategory } from "@/app/generated/prisma/enums";
import { formatDateTime, formatIsoDate } from "@/src/lib/clinical-format";
import {
  CATEGORY_CLASS,
  CATEGORY_LABELS,
  type DocumentAccess,
  type DocumentItem,
  fileTypeLabel,
  formatFileSize,
} from "@/src/lib/document-format";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { AddButton, Badge, ClinicalCard, EmptyState, Notice, SmallButton, useClinicalChange } from "../clinical/ui";
import { DocumentForm } from "./document-form";
import { useFormSlot } from "./use-form-slot";

const NEW = "new";
type Filter = DocumentCategory | "ALL";

const byDate = (a: DocumentItem, b: DocumentItem) =>
  b.documentDate.localeCompare(a.documentDate) || b.createdAt.localeCompare(a.createdAt);

export function DocumentVault({
  patientId,
  initial,
  access,
  today,
  timeZone,
}: {
  patientId: string;
  initial: DocumentItem[];
  access: DocumentAccess;
  today: string;
  timeZone: string;
}) {
  const [documents, setDocuments] = useState(initial);
  const [filter, setFilter] = useState<Filter>("ALL");
  const { open, show, close, markDirty } = useFormSlot();
  const shown = documents.filter(({ category }) => filter === "ALL" || category === filter);

  function store(saved: DocumentItem) {
    setDocuments((current) => [saved, ...current.filter(({ id }) => id !== saved.id)].sort(byDate));
  }
  function onSaved(saved: DocumentItem) {
    store(saved);
    // Keep the saved document in sight.
    setFilter((current) => (current === "ALL" || current === saved.category ? current : "ALL"));
    close();
  }

  return (
    <ClinicalCard
      title={`Patient Document Vault (${documents.length})`}
      subtitle="Every file opened or downloaded is recorded in the audit log."
      action={access.canEdit && open !== NEW && <AddButton onClick={() => show(NEW)}>Upload Document</AddButton>}
    >
      <div onChange={markDirty}>
        {open === NEW && (
          <DocumentForm patientId={patientId} document={null} today={today} onSaved={onSaved} onCancel={() => show(null)} />
        )}
        <div role="group" aria-label="Filter by category" className="mb-3 flex flex-wrap gap-1.5">
          {(["ALL", ...Object.values(DocumentCategory)] as Filter[]).map((value) => {
            const count = value === "ALL" ? documents.length : documents.filter(({ category }) => category === value).length;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                  filter === value
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {value === "ALL" ? "All" : CATEGORY_LABELS[value]} ({count})
              </button>
            );
          })}
        </div>
        {shown.length === 0 && (
          <EmptyState>{documents.length === 0 ? "No documents yet." : "No documents in this category."}</EmptyState>
        )}
        <ul className="space-y-3">
          {shown.map((document) => (
            <DocumentCard
              key={document.id}
              patientId={patientId}
              document={document}
              access={access}
              today={today}
              timeZone={timeZone}
              editing={open === document.id}
              onShow={show}
              onStore={store}
              onSaved={onSaved}
              onRemoved={() => setDocuments((current) => current.filter(({ id }) => id !== document.id))}
            />
          ))}
        </ul>
      </div>
    </ClinicalCard>
  );
}

function DocumentCard({
  patientId,
  document,
  access,
  today,
  timeZone,
  editing,
  onShow,
  onStore,
  onSaved,
  onRemoved,
}: {
  patientId: string;
  document: DocumentItem;
  access: DocumentAccess;
  today: string;
  timeZone: string;
  editing: boolean;
  onShow: (key: string | null) => void;
  onStore: (document: DocumentItem) => void;
  onSaved: (document: DocumentItem) => void;
  onRemoved: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const review = useClinicalChange(onStore);
  const removal = useClinicalChange<null>(onRemoved);
  const pending = review.pending || removal.pending;
  const message = review.message ?? removal.message;
  // The page can be hidden and kept, so the dialog must not come back with it.
  useLayoutEffect(() => () => setRemoving(false), []);

  const ref = { patientId, id: document.id, updatedAt: document.updatedAt };
  const fileUrl = `/api/patients/${patientId}/documents/${document.id}`;
  const linkClass = "rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-teal-800 hover:bg-slate-50";

  if (editing) {
    return (
      <li>
        <DocumentForm
          key={document.updatedAt}
          patientId={patientId}
          document={document}
          today={today}
          action={(form) => updateDocumentAction(ref, form)}
          onSaved={onSaved}
          onCancel={() => onShow(null)}
        />
      </li>
    );
  }
  return (
    <li className="rounded-md border border-slate-200 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-semibold break-words text-slate-900">{document.title}</h3>
        <Badge className={CATEGORY_CLASS[document.category]}>{CATEGORY_LABELS[document.category]}</Badge>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {formatIsoDate(document.documentDate)} · {fileTypeLabel(document.mimeType)}, {formatFileSize(document.fileSizeBytes)} ·
        Uploaded by {document.uploadedBy}, {formatDateTime(document.createdAt, timeZone)}
      </p>
      {document.notes && <p className="mt-1 text-xs whitespace-pre-line text-slate-600">{document.notes}</p>}
      {message && (
        <div className="mt-2">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {document.reviewedAt ? (
          <Badge className="bg-emerald-50 text-emerald-800">
            Reviewed by {document.reviewedBy}, {formatDateTime(document.reviewedAt, timeZone)}
          </Badge>
        ) : (
          <Badge className="bg-amber-100 text-amber-900">Needs Review</Badge>
        )}
        {access.canReview && !document.reviewedAt && (
          <SmallButton disabled={pending} onClick={() => review.run(() => reviewDocumentAction(ref))}>
            Mark Reviewed
          </SmallButton>
        )}
        <span className="grow" />
        {/* Plain links, so nothing is fetched (and audited) before a click. */}
        <a href={fileUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
          View<span className="sr-only"> {document.title} (opens in a new tab)</span>
        </a>
        <a href={`${fileUrl}?download=1`} target="_blank" rel="noopener noreferrer" download className={linkClass}>
          Download<span className="sr-only"> {document.title}</span>
        </a>
        {access.canEdit && (
          <>
            <SmallButton disabled={pending} onClick={() => onShow(document.id)}>
              Edit
            </SmallButton>
            <SmallButton disabled={pending} tone="danger" onClick={() => setRemoving(true)}>
              Remove
            </SmallButton>
          </>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title={`Remove ${document.title}?`}
          reasonLabel="Reason"
          confirmLabel="Remove Document"
          onClose={() => setRemoving(false)}
          onConfirm={(reason) => {
            setRemoving(false);
            removal.run(() => removeDocumentAction(ref, reason));
          }}
        >
          <p>
            Use this for a document filed on the wrong chart or uploaded by mistake. It disappears from this chart and
            can&apos;t be opened. The file is kept, and the reason goes in the audit log.
          </p>
        </ConfirmDialog>
      )}
    </li>
  );
}
