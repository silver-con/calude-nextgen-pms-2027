// AES-256-GCM encryption for PHI fields such as Patient.ssnLast4Encrypted.
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";

const KEY_ENV = "PHI_ENCRYPTION_KEY";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

let cachedKey: Buffer | null = null;

function decodeKey(value: string): Buffer {
  const key = Buffer.from(value.trim(), "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error(`${KEY_ENV} must be ${KEY_BYTES} bytes encoded as base64 (openssl rand -base64 32).`);
  }
  return key;
}

/** Reads PHI_ENCRYPTION_KEY from a .env file without loading the rest of it. */
function readKeyFromEnvFile(envPath: string): string | undefined {
  if (!existsSync(envPath)) return undefined;
  const line = readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(`${KEY_ENV}=`));
  return line?.slice(KEY_ENV.length + 1).replace(/^["']|["']$/g, "") || undefined;
}

/**
 * Development only: creates a key and saves it to .env (ignored by git), so
 * that data encrypted now can still be read after a restart.
 */
function createDevelopmentKey(): string {
  const envPath = path.join(process.cwd(), ".env");
  // Another process may have written one since this process started.
  const existing = readKeyFromEnvFile(envPath);
  if (existing) return existing;

  const value = randomBytes(KEY_BYTES).toString("base64");
  const current = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  const prefix = current === "" || current.endsWith("\n") ? "" : "\n";
  appendFileSync(
    envPath,
    `${prefix}# Local development key for PHI encryption. Losing it makes encrypted values unreadable.\n${KEY_ENV}="${value}"\n`,
  );
  console.warn(`${KEY_ENV} was not set. Created a local development key and saved it to .env.`);
  return value;
}

function getKey(): Buffer {
  if (cachedKey) return cachedKey;

  let value = process.env[KEY_ENV];
  if (!value) {
    if (process.env.NODE_ENV !== "development") {
      throw new Error(`${KEY_ENV} is not set. PHI cannot be encrypted or decrypted without it.`);
    }
    value = createDevelopmentKey();
    process.env[KEY_ENV] = value;
  }
  cachedKey = decodeKey(value);
  return cachedKey;
}

/**
 * Encrypts a value. `context` (for example "Patient.ssnLast4:<organizationId>")
 * is authenticated but not stored, so a value copied to another organization
 * or field fails to decrypt. Output: v1:<iv>:<tag>:<ciphertext>, base64url.
 */
export function encryptPhi(plaintext: string, context: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(":");
}

/** Decrypts a value from encryptPhi. Throws if it was altered or the context differs. */
export function decryptPhi(encrypted: string, context: string): string {
  const [version, iv, tag, ciphertext] = encrypted.split(":");
  if (version !== VERSION || !iv || !tag || ciphertext === undefined) {
    throw new Error("Unrecognized encrypted value.");
  }
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64url"), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
