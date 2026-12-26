import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { attend, receive } from "@/lib/attend";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { Incoming } from "@/lib/whatsapp";

// The door of the practice phone. It does the same as the WhatsApp one, but it opens only for the owner.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO = Response.json({ error: "Sign in with the owner's account." }, { status: 403 });
const contactOf = (phone: string) => `practice-${phone}`;

export async function GET(request: Request) {
  if (!(await currentProfile())?.isOwner) return NO.clone();
  const base = await createClient();
  const { data: chat } = await base.from("conversations").select("id, notice, attended_by, busy_until").eq("contact", contactOf(new URL(request.url).searchParams.get("phone") ?? "")).maybeSingle();
  if (!chat) return Response.json({ messages: [], typing: false, notice: "", attended_by: "assistant" });
  const { data } = await base.from("messages").select("id, sender, body, created_at").eq("conversation", chat.id).order("id", { ascending: false }).limit(50);
  return Response.json({ messages: (data ?? []).reverse(), typing: Boolean(chat.busy_until && new Date(chat.busy_until) > new Date()), notice: chat.notice, attended_by: chat.attended_by });
}

export async function POST(request: Request) {
  if (!(await currentProfile())?.isOwner) return NO.clone();
  const d = await request.json().catch(() => ({}));
  const text = String(d.text ?? "").trim().slice(0, 1000);
  const phone = String(d.phone ?? "").replace(/\D/g, "");
  const name = String(d.name ?? "").trim().slice(0, 60);
  if (!text || phone.length < 7 || phone.length > 15) return Response.json({ error: "Write a message." }, { status: 400 });

  const base = await createClient();
  const e: Incoming = { contact: contactOf(phone), phone, name, text, channel: "practice", metaId: `practice-${randomUUID()}` };
  try {
    const arrival = await receive(base, e);
    if (arrival) after(() => attend(base, e, arrival));
  } catch (failure) {
    console.error("try", failure);
    return Response.json({ error: "The message could not be saved." }, { status: 500 });
  }
  return Response.json({ ok: true });
}
