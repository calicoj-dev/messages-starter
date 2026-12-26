import { after } from "next/server";
import { attend, receive } from "@/lib/attend";
import { createAppClient } from "@/lib/supabase/server";
import { readUpdate, signatureMatches, wordMatches } from "@/lib/whatsapp";

// The WhatsApp door: Meta knocks here every time someone writes to the business.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Meta asks once whether the door is yours.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.get("hub.mode") !== "subscribe" || !wordMatches(q.get("hub.verify_token"))) return new Response("The word does not match.", { status: 403 });
  return new Response(q.get("hub.challenge") ?? "");
}

// Saves the messages, answers Meta right away and then attends calmly.
export async function POST(request: Request) {
  const body = await request.text();
  if (!signatureMatches(body, request.headers.get("x-hub-signature-256"))) return new Response("Wrong signature.", { status: 401 });

  const base = createAppClient();
  const { incoming, statuses } = readUpdate(JSON.parse(body));
  try {
    for (const s of statuses) await base.rpc("note_delivery", { p_message: null, p_meta_id: s.metaId, p_error: s.error });
    for (const e of incoming) {
      const arrival = await receive(base, e);
      if (arrival) after(() => attend(base, e, arrival));
    }
  } catch (failure) {
    // Meta tries again later when the answer is not 200.
    console.error("whatsapp", failure);
    return new Response("It could not be saved.", { status: 500 });
  }
  return new Response("ok");
}
