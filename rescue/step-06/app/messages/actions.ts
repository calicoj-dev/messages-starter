"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { note } from "@/lib/attend";
import { createClient } from "@/lib/supabase/server";
import { sendText } from "@/lib/whatsapp";

const back = (chat: string, error?: string) => redirect(`/messages?chat=${encodeURIComponent(chat)}${error ? `&error=${encodeURIComponent(error)}` : ""}`);

// The owner answers by hand. From then on a person attends and the assistant stays quiet.
export async function replyByHand(form: FormData) {
  const chat = String(form.get("chat") ?? "");
  const text = String(form.get("text") ?? "").trim().slice(0, 2000);
  if (!text) back(chat, "Write a message.");
  const supabase = await createClient();
  const { data: c } = await supabase.from("conversations").select("contact, phone, channel").eq("id", chat).maybeSingle();
  if (!c) return back(chat, "That conversation does not exist.");
  const { data: message, error } = await supabase.rpc("reply_by_hand", { p_conversation: chat, p_text: text });
  if (error) back(chat, error.message === "WINDOW" ? "More than 24 hours have passed since their last message. WhatsApp does not let you write to them until they write again." : error.message);
  const { data: change, error: failure } = await supabase.from("conversations").update({ attended_by: "person" }).eq("id", chat).select("id");
  if (failure || !change?.length) back(chat, failure?.message ?? "The conversation could not be taken.");
  if (c.channel === "whatsapp") await note(supabase, message, await sendText(c, text));
  revalidatePath("/messages");
  back(chat);
}

export async function changeWhoAttends(form: FormData) {
  const chat = String(form.get("chat") ?? "");
  const attendedBy = String(form.get("attended_by"));
  if (attendedBy !== "assistant" && attendedBy !== "person") back(chat, "Nothing changed. Try again.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("conversations").update({ attended_by: attendedBy, notice: "" }).eq("id", chat).select("id");
  if (error || !data?.length) back(chat, error?.message ?? "That conversation does not exist.");
  revalidatePath("/messages");
  back(chat);
}
