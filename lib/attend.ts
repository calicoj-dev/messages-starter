import "server-only";
import { instructions } from "@/lib/assistant";
import { converse, type Message } from "@/lib/claude";
import { functionsFor } from "@/lib/functions";
import type { Base } from "@/lib/supabase/server";
import { sendText, showTyping, type Delivery, type Incoming } from "@/lib/whatsapp";

// What happens when a message arrives. It is the same for WhatsApp and for the practice phone:
// the only difference is that in practice nothing is sent to Meta.

// The conversation being answered. The assistant's functions receive it.
export type Conversation = { id: string; base: Base; phone: string; name: string };

const WAIT_MS = Number(process.env.WAIT_MS ?? 2500); // Many people write in several messages in a row.
const ROUNDS = 3;
const LIMIT = "It already answered too many messages today. Answer this conversation yourself.";

// Saves the message. Returns null if Meta had already delivered it before.
export async function receive(base: Base, e: Incoming): Promise<{ conversation: string; message: number } | null> {
  const { data, error } = await base.rpc("receive_message", { p_contact: e.contact, p_phone: e.phone, p_name: e.name, p_text: e.text, p_channel: e.channel, p_meta_id: e.metaId });
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

// Answers the message, if it is still the assistant's turn.
export async function attend(base: Base, e: Incoming, arrival: { conversation: string; message: number }): Promise<void> {
  const id = arrival.conversation;
  let message: number | null = arrival.message;
  await new Promise((done) => setTimeout(done, WAIT_MS));

  for (let round = 0; round < ROUNDS && message !== null; round++) {
    const turn = await base.rpc("take_turn", { p_conversation: id, p_message: message });
    if (turn.error) return void (await release(base, id, message, turn.error.message === "LIMIT" ? LIMIT : "The assistant could not take its turn."));
    if (!turn.data) return;
    if (e.channel === "whatsapp") await showTyping(e.metaId);

    let notice: string | null = null;
    try {
      notice = await answer({ id, base, phone: e.phone, name: e.name }, e);
    } catch (failure) {
      console.error("attend", failure);
      notice = "The assistant could not answer.";
    }
    const other = await release(base, id, message, notice);
    message = notice ? null : other;
  }
}

async function release(base: Base, id: string, message: number, notice: string | null): Promise<number | null> {
  const { data } = await base.rpc("release_turn", { p_conversation: id, p_message: message, p_notice: notice });
  return data ?? null;
}

// Thinks of the answer, saves it and sends it. Returns a notice for the owner if something failed.
async function answer(chat: Conversation, e: Incoming): Promise<string | null> {
  const { data, error } = await chat.base.rpc("history", { p_conversation: chat.id });
  if (error) return "The assistant could not read the conversation.";
  const talk = (data as { sender: string; body: string }[]).map((m): Message => ({ from: m.sender === "customer" ? "customer" : "assistant", text: m.body }));
  const r = await converse(talk.slice(talk.findIndex((m) => m.from === "customer")), instructions(chat), functionsFor(chat));
  if ("error" in r) return `The assistant did not answer: ${r.error}`;

  const goodbye = r.steps.some((s) => s.function === "hand_to_person");
  const text = r.text.replaceAll("**", "*"); // In WhatsApp, bold uses a single asterisk.
  const saved = await chat.base.rpc("save_reply", { p_conversation: chat.id, p_text: text, p_steps: r.steps, p_goodbye: goodbye });
  if (saved.error) return "The assistant could not save its answer.";
  if (saved.data === null) return null; // The owner took the conversation while the assistant was thinking.
  return e.channel === "whatsapp" ? note(chat.base, saved.data, await sendText(e, text)) : null;
}

// Notes on the message whether it went out. Returns the error, if there was one.
export async function note(base: Base, message: number, delivery: Delivery): Promise<string | null> {
  const error = "error" in delivery ? delivery.error : null;
  await base.rpc("note_delivery", { p_message: message, p_meta_id: "metaId" in delivery ? delivery.metaId : null, p_error: error });
  return error;
}
