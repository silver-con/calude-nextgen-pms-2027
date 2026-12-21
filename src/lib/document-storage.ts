// Patient files on disk, under storage/uploads/ (outside public/ and ignored by
// Git). Only the audited routes in app/api/ may read them.
import "server-only";
import { randomUUID } from "node:crypto";
import { type FileHandle, mkdir, open, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const EXTENSIONS = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" } as const;
export type FileType = keyof typeof EXTENSIONS;

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const STORAGE_KEY = new RegExp(`^${UUID}/${UUID}/${UUID}\\.(?:pdf|jpg|png)$`);

/** The type from the file's first bytes. The name and browser type can be wrong or faked. */
export function detectFileType(bytes: Uint8Array): FileType | null {
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}

export function newStorageKey(organizationId: string, patientId: string, type: FileType): string {
  return `${organizationId}/${patientId}/${randomUUID()}.${EXTENSIONS[type]}`.toLowerCase();
}

function filePath(storageKey: string): string {
  if (!STORAGE_KEY.test(storageKey)) throw new Error("Invalid storage key");
  return path.join(/* turbopackIgnore: true */ process.cwd(), "storage", "uploads", storageKey);
}

/** Never overwrites: a stored file does not change. */
export async function writeStoredFile(storageKey: string, bytes: Uint8Array): Promise<void> {
  const target = filePath(storageKey);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  try {
    await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") await deleteStoredFile(storageKey);
    throw error;
  }
}

/** Only for a file whose upload was never saved. */
export async function deleteStoredFile(storageKey: string): Promise<void> {
  await unlink(filePath(storageKey)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") console.error("Removing an unsaved upload failed:", error.code);
  });
}

/** Opens a file for reading, or null if it is missing. The caller must close it. */
export async function openStoredFile(storageKey: string): Promise<FileHandle | null> {
  try {
    return await open(filePath(storageKey), "r");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** A safe Content-Disposition value. The name's extension always matches the type. */
export function contentDisposition(kind: "inline" | "attachment", fileName: string, mimeType: string): string {
  const extension = EXTENSIONS[mimeType as FileType] ?? "bin";
  const matches = extension === "jpg" ? /\.jpe?g$/i : new RegExp(`\\.${extension}$`, "i");
  const name = matches.test(fileName) ? fileName : `${fileName}.${extension}`;
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\%]/g, "_");
  const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The uploaded name for display: no folders or control characters, at most 255 characters. */
export function cleanFileName(name: string): string {
  const base = name.toWellFormed().split(/[/\\]/).at(-1) ?? "";
  // Control and text-direction characters can disguise a name.
  const clean = base.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  if (clean.length <= 255) return clean || "document";
  const extension = /\.[A-Za-z0-9]{1,5}$/.exec(clean)?.[0] ?? "";
  return (clean.slice(0, 255 - extension.length) + extension).toWellFormed();
}
