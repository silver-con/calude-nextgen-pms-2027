// Payment provider webhook. There is no signed-in user: the signature is
// checked before anything in the message is read. No payment provider is
// connected yet, so only the development Simulate button calls this.
import { confirmLinkPayment, type WebhookOutcome } from "@/src/lib/front-desk-payments";
import { getWebhookSecret, parseWebhook, SIGNATURE_HEADER, verifyWebhook } from "@/src/lib/payment-webhook";

const MAX_BODY_BYTES = 16 * 1024;

const reply = (status: number, body: Record<string, string | boolean>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const REPLIES: Record<WebhookOutcome, [number, string]> = {
  paid: [200, "paid"],
  "already-paid": [200, "already paid"],
  "not-found": [404, "unknown payment"],
  "wrong-amount": [422, "amount does not match"],
  // Withdrawn, or already paid by a different payment: a person has to look at it.
  conflict: [409, "payment needs review"],
};

export async function POST(request: Request) {
  const secret = getWebhookSecret();
  if (!secret) {
    console.error("Payment webhook refused: PAYMENT_WEBHOOK_SECRET is not set (at least 32 characters).");
    return reply(503, { ok: false, result: "webhooks are not set up" });
  }
  const length = Number(request.headers.get("content-length") ?? NaN);
  if (!Number.isInteger(length)) return reply(411, { ok: false, result: "length required" });
  if (length > MAX_BODY_BYTES) return reply(413, { ok: false, result: "too large" });

  const body = await request.text();
  if (!verifyWebhook(body, request.headers.get(SIGNATURE_HEADER), secret)) {
    return reply(401, { ok: false, result: "invalid signature" });
  }
  const message = parseWebhook(body);
  if (!message) return reply(400, { ok: false, result: "invalid message" });
  if (message === "ignored") return reply(200, { ok: true, result: "ignored" });

  try {
    const outcome = await confirmLinkPayment(message);
    const [status, result] = REPLIES[outcome];
    if (outcome === "conflict" || outcome === "wrong-amount") console.warn(`Payment webhook needs review: ${result}.`);
    return reply(status, { ok: status === 200, result });
  } catch (error) {
    // The provider sends the message again after a 500.
    console.error("Payment webhook failed:", error);
    return reply(500, { ok: false, result: "try again" });
  }
}
