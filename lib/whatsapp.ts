import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// The WhatsApp door, with Meta's official API. The three keys live in Vercel and never reach the phone.
const TOKEN = (process.env.WHATSAPP_TOKEN ?? "").trim();
const NUMBER = (process.env.WHATSAPP_NUMBER_ID ?? "").trim();
const SECRET = (process.env.WHATSAPP_APP_SECRET ?? "").trim();
const API = `${process.env.WHATSAPP_API ?? "https://graph.facebook.com"}/v27.0`;

export const keys = () => ({ token: TOKEN.length > 20, number: /^\d{8,}$/.test(NUMBER), secret: /^[0-9a-f]{32}$/i.test(SECRET) });

const derive = (purpose: string) => createHmac("sha256", SECRET).update(purpose).digest("hex");
// The word Meta asks for to check that the door is yours.
export const verifyWord = () => (keys().secret ? derive("verify").slice(0, 24) : "");
// The key the door uses to get into the database, and its fingerprint.
export const appKey = () => (keys().secret ? derive("database") : "");
export const appFingerprint = () => createHash("sha256").update(appKey()).digest("hex");

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const wordMatches = (w: string | null) => Boolean(w) && keys().secret && same(createHash("sha256").update(w ?? "").digest("hex"), createHash("sha256").update(verifyWord()).digest("hex"));

// Meta signs every notice with your app's secret key. Without a correct signature, the notice is fake.
export function signatureMatches(body: string, signature: string | null): boolean {
  if (!keys().secret || !signature) return false;
  return same(signature, `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`);
}

export type Incoming = { contact: string; phone: string; name: string; text: string; channel: "whatsapp" | "practice"; metaId: string };
export type Update = { incoming: Incoming[]; statuses: { metaId: string; error: string }[] };

const OTHERS: Record<string, string> = { image: "a photo", audio: "an audio", video: "a video", document: "a document", sticker: "a sticker", location: "a location", contacts: "a contact" };

type Message = { id: string; from?: string; from_user_id?: string; type: string; text?: { body?: string } };
type Contact = { wa_id?: string; user_id?: string; profile?: { name?: string } };
type Status = { id: string; status: string; errors?: { code: number; title?: string }[] };
type Body = { entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; contacts?: Contact[]; messages?: Message[]; statuses?: Status[] } }[] }[] };

// Takes from Meta's notice the customers' messages and the deliveries that failed.
export function readUpdate(body: Body): Update {
  const update: Update = { incoming: [], statuses: [] };
  for (const { field, value } of body.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    if (field !== "messages" || value?.metadata?.phone_number_id !== NUMBER) continue;
    for (const m of value.messages ?? []) {
      const text = m.type === "text" ? m.text?.body?.trim() : OTHERS[m.type] && `[The customer sent ${OTHERS[m.type]}]`;
      // "from" is missing when the person hides their phone. The user id always arrives.
      const contact = m.from_user_id ?? m.from;
      if (!text || !contact) continue; // Reactions and other notices that get no answer.
      const who = value.contacts?.find((c) => c.user_id === contact || c.wa_id === m.from) ?? value.contacts?.[0];
      update.incoming.push({ contact, phone: m.from ?? "", name: who?.profile?.name ?? "", text, channel: "whatsapp", metaId: m.id });
    }
    for (const s of value.statuses ?? []) {
      if (s.status === "failed") update.statuses.push({ metaId: s.id, error: explain(s.errors?.[0]?.code, s.errors?.[0]?.title) });
    }
  }
  return update;
}

export type Delivery = { metaId: string } | { error: string };

// Sends a text. If the person hid their phone, their user id is used.
export async function sendText(to: { phone: string; contact: string }, text: string): Promise<Delivery> {
  const target = to.phone ? { to: to.phone } : { recipient: to.contact };
  const r = await ask({ recipient_type: "individual", ...target, type: "text", text: { preview_url: false, body: text } });
  const metaId = r.messages?.[0]?.id;
  return metaId ? { metaId } : { error: explain(r.error?.code, r.error?.message) };
}

// Marks the message as read and shows "typing…". If it fails, nothing happens.
export async function showTyping(metaId: string): Promise<void> {
  await ask({ status: "read", message_id: metaId, typing_indicator: { type: "text" } });
}

async function ask(data: object): Promise<{ messages?: { id: string }[]; error?: { code?: number; message?: string } }> {
  if (!keys().token || !keys().number) return { error: { message: "the WhatsApp keys are missing in Vercel" } };
  try {
    const r = await fetch(`${API}/${NUMBER}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ messaging_product: "whatsapp", ...data }),
      signal: AbortSignal.timeout(10_000),
    });
    return await r.json();
  } catch {
    return { error: { message: "Meta did not answer" } };
  }
}

// The Meta errors that show up most, with what to do.
const ERRORS: Record<number, string> = {
  0: "The WhatsApp token expired. Make a new one in Meta and change it in Vercel.",
  190: "The WhatsApp token expired. Make a new one in Meta and change it in Vercel.",
  10: "The token has no permission to send with this number.",
  100: "Meta does not know the number. Check WHATSAPP_NUMBER_ID.",
  131030: "That phone is not in your test list. Add it in Meta → API Setup → To.",
  131047: "More than 24 hours have passed since the customer's last message.",
  131026: "That phone cannot get the message.",
};
const explain = (code?: number, detail?: string) => (code !== undefined && ERRORS[code]) || `WhatsApp did not send it: ${detail ?? "error"}${code ? ` (${code})` : ""}.`;
