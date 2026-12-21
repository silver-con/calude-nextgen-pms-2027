// Document upload. A route instead of a Server Action, because actions accept
// only 1 MB by default. Everything is checked here and again when saving.
import type { NextRequest } from "next/server";
import { ForbiddenError, getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { FILE_TOO_LARGE, type DocumentItem, MAX_FILE_BYTES } from "@/src/lib/document-format";
import { parseDocumentForm } from "@/src/lib/document-input";
import { cleanFileName, detectFileType } from "@/src/lib/document-storage";
import { createDocument, getDocumentAccess } from "@/src/lib/documents";
import { parseId } from "@/src/lib/lab-input";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone } from "@/src/lib/patients";

/** Room for the other fields and the multipart wrapping. */
const MAX_BODY_BYTES = MAX_FILE_BYTES + 64 * 1024;
const NO_EDIT = "You don't have permission to upload documents.";

function reply(status: number, result: ActionResult<DocumentItem>) {
  return Response.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
const fail = (status: number, errors: ClinicalErrors) => reply(status, { ok: false, errors });

/** Server Actions check this themselves; a route has to do it to block cross-site posts. */
function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}

export async function POST(request: NextRequest, { params }: RouteContext<"/api/patients/[patientId]/documents">) {
  const session = await getCurrentSession();
  if (!session) return fail(401, { form: "You are not signed in." });
  if (!isSameOrigin(request)) return fail(403, { form: "This upload didn't come from the app." });
  const access = getDocumentAccess(await getEffectivePermissions(session.userId, session.organizationId));
  if (!access.canEdit) return fail(403, { form: NO_EDIT });
  const patientId = parseId((await params).patientId);
  if (!patientId) return fail(404, { form: "Patient not found." });

  // Checked before the body is read, so an oversized upload never fills memory.
  const length = Number(request.headers.get("content-length") ?? NaN);
  if (!Number.isInteger(length)) return fail(411, { form: "The upload has no size. Please try again." });
  if (length > MAX_BODY_BYTES) return fail(413, { form: FILE_TOO_LARGE, file: FILE_TOO_LARGE });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, { form: "The upload was interrupted. Please try again." });
  }

  try {
    const today = todayIn(await getOrganizationTimezone(session.organizationId));
    const parsed = parseDocumentForm(form, today);
    const errors: ClinicalErrors = parsed.ok ? {} : { ...parsed.errors };
    const file = form.get("file");
    let bytes = new Uint8Array();
    if (!(file instanceof File) || file.size === 0) errors.file = "Choose a file that isn't empty.";
    else if (file.size > MAX_FILE_BYTES) errors.file = FILE_TOO_LARGE;
    else bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectFileType(bytes);
    if (!type) errors.file ??= "This file is not a PDF, JPEG or PNG.";
    if (!parsed.ok || !type || !(file instanceof File) || errors.file) {
      return fail(400, { form: "Please fix the highlighted fields.", ...errors });
    }

    const data = await createDocument(session, patientId, parsed.input, { bytes, type, fileName: cleanFileName(file.name) });
    return reply(201, { ok: true, data, notice: `${data.title} uploaded.` });
  } catch (error) {
    if (error instanceof ClinicalInputError) return fail(400, { form: error.message });
    if (error instanceof ForbiddenError) return fail(403, { form: NO_EDIT });
    console.error("Saving a document upload failed:", error);
    return fail(500, { form: "Couldn't save the document. Please try again." });
  }
}
