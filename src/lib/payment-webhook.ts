// Signs and checks payment webhook messages. The endpoint has no signed-in
// user, so the signature is the only proof that a message is genuine.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-payment-signature";
const TOLERANCE_SECONDS = 5 * 60;
const MIN_SECRET_LENGTH = 32;

/** Null when it is missing or too short to be safe. */
export function getWebhookSecret(): string | null {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

const digest = (body: string, timestamp: number, secret: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest();

const nowInSeconds = () => Math.floor(Date.now() / 1000);

/** The header value for a message: "t=<unix seconds>,v1=<hex HMAC-SHA256>". */
export const signWebhook = (body: string, secret: string, timestamp = nowInSeconds()) =>
  `t=${timestamp},v1=${digest(body, timestamp, secret).toString("hex")}`;

/** False when the message was altered, signed with another secret, or is over five minutes old. */
export function verifyWebhook(body: string, header: string | null, secret: string): boolean {
  const match = header?.match(/^t=(\d{1,12}),v1=([0-9a-f]{64})$/);
  if (!match) return false;
  const timestamp = Number(match[1]);
  if (Math.abs(nowInSeconds() - timestamp) > TOLERANCE_SECONDS) return false;
  return timingSafeEqual(Buffer.from(match[2], "hex"), digest(body, timestamp, secret));
}

export type PaymentSucceeded = { token: string; amountCents: number; reference: string };

/** "ignored" is a well-formed message this app has no use for. */
export function parseWebhook(body: string): PaymentSucceeded | "ignored" | null {
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof event !== "object" || event === null) return null;
  const { type, data } = event as { type?: unknown; data?: unknown };
  if (typeof type !== "string") return null;
  if (type !== "payment.succeeded") return "ignored";
  if (typeof data !== "object" || data === null) return null;
  const { token, amountCents, currency, reference } = data as Record<string, unknown>;
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  if (typeof amountCents !== "number" || !Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
  if (currency !== "usd") return null;
  if (typeof reference !== "string" || !reference.trim() || reference.length > 255) return null;
  return { token, amountCents, reference: reference.trim() };
}
