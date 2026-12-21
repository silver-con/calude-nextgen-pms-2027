"use client";

import { useState } from "react";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import {
  CATEGORY_LABELS,
  type DocumentItem,
  FILE_ACCEPT,
  FILE_TOO_LARGE,
  MAX_FILE_BYTES,
} from "@/src/lib/document-format";
import { InlineForm, Input, Select } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { NotesField } from "./notes-field";

async function upload(patientId: string, form: FormData, file: File | null): Promise<ActionResult<DocumentItem>> {
  const problem = !file ? "Choose a file." : file.size > MAX_FILE_BYTES ? FILE_TOO_LARGE : null;
  if (!file || problem) return { ok: false, errors: { form: "Please fix the highlighted fields.", file: problem ?? "" } };
  form.set("file", file);
  const response = await fetch(`/api/patients/${patientId}/documents`, { method: "POST", body: form });
  return (await response.json()) as ActionResult<DocumentItem>;
}

/** Uploads a file, or edits an uploaded document's details. The file itself never changes. */
export function DocumentForm({
  patientId,
  document,
  today,
  action,
  onSaved,
  onCancel,
}: {
  patientId: string;
  today: string;
  onSaved: (document: DocumentItem) => void;
  onCancel: () => void;
} & (
  | { document: null; action?: undefined }
  | { document: DocumentItem; action: (form: FormData) => Promise<ActionResult<DocumentItem>> }
)) {
  // Kept here because a file input is emptied when the form shows its errors.
  const [file, setFile] = useState<File | null>(null);
  const id = document ? `document-${document.id}` : "document-new";

  return (
    <InlineForm
      id={id}
      title={document ? `Edit ${document.title}` : "Upload document"}
      submitLabel={document ? "Save Changes" : "Upload"}
      action={action ?? ((form) => upload(patientId, form, file))}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(field) => (
        <div className="grid gap-3 sm:grid-cols-2">
          {!document && <FileField id={`${id}-file`} file={file} errors={field.errors} onChange={setFile} />}
          <Input
            {...field}
            name="title"
            label="Title"
            placeholder="Lumbar Spine MRI Report"
            defaultValue={document?.title}
            maxLength={200}
            required
          />
          <Select
            {...field}
            name="category"
            label="Category"
            placeholder="Choose…"
            options={CATEGORY_LABELS}
            defaultValue={document?.category}
            required
          />
          <Input
            {...field}
            name="documentDate"
            label="Date on the document"
            type="date"
            max={today}
            defaultValue={document?.documentDate ?? today}
            required
          />
          <NotesField {...field} label="Notes" defaultValue={document?.notes} />
        </div>
      )}
    </InlineForm>
  );
}

function FileField({
  id,
  file,
  errors,
  onChange,
}: {
  id: string;
  file: File | null;
  errors: ClinicalErrors;
  onChange: (file: File | null) => void;
}) {
  return (
    <div className="sm:col-span-2">
      <label htmlFor={id} className="text-xs font-medium text-slate-700">
        File (PDF, JPEG or PNG, up to 25 MB)<span className="text-red-600"> *</span>
      </label>
      <input
        id={id}
        type="file"
        accept={FILE_ACCEPT}
        aria-required
        aria-invalid={errors.file ? true : undefined}
        aria-describedby={`${id}-status`}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className={INPUT_CLASS}
      />
      <p id={`${id}-status`} className={`mt-1 text-xs ${errors.file ? "text-red-700" : "text-slate-500"}`}>
        {errors.file ?? (file ? `Selected: ${file.name}` : "")}
      </p>
    </div>
  );
}
