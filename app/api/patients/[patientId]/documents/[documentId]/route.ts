// The only way to read a patient file. Opening it records VIEW and downloading
// it (?download=1) records EXPORT, before any of the file is sent.
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import { contentDisposition } from "@/src/lib/document-storage";
import { getDocumentAccess, openDocument } from "@/src/lib/documents";
import { parseId } from "@/src/lib/lab-input";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const refuse = (status: number, message: string) =>
  new Response(message, { status, headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/patients/[patientId]/documents/[documentId]">,
) {
  const session = await getCurrentSession();
  if (!session) return refuse(401, "You are not signed in.");
  const access = getDocumentAccess(await getEffectivePermissions(session.userId, session.organizationId));
  if (!access.canView) return refuse(403, "You don't have permission to view patient documents.");

  const ids = await params;
  const patientId = parseId(ids.patientId);
  const documentId = parseId(ids.documentId);
  const download = request.nextUrl.searchParams.get("download") === "1";
  try {
    const document =
      patientId && documentId ? await openDocument(session, patientId, documentId, download ? "EXPORT" : "VIEW") : null;
    if (!document) return refuse(404, "Document not found.");
    const { file, size, fileName, mimeType } = document;
    // The stream closes the file when it ends or the browser disconnects.
    return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>, {
      headers: {
        ...PRIVATE,
        "Content-Type": mimeType,
        "Content-Length": String(size),
        "Content-Disposition": contentDisposition(download ? "attachment" : "inline", fileName, mimeType),
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    console.error("Opening a patient document failed:", error);
    return refuse(500, "Couldn't open the document. Please try again.");
  }
}

/** Without this, Next.js would answer HEAD with GET and record a view nobody made. */
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
