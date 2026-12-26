import Link from "next/link";
import { redirect } from "next/navigation";
import { KeepFresh } from "@/components/keep-fresh";
import { SubmitButton } from "@/components/submit-button";
import { ConnectSupabaseNotice, CreateTableNotice, OwnerOnly } from "@/components/steps";
import type { Step } from "@/lib/claude";
import { ASSISTANT, supabaseConnected } from "@/lib/config";
import { tableMissing } from "@/lib/errors";
import { showMoment } from "@/lib/dates";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { changeWhoAttends, replyByHand } from "./actions";

type Chat = { id: string; phone: string; name: string; channel: string; attended_by: "assistant" | "person"; notice: string; last_text: string; last_from: string; last_at: string; last_customer_at: string | null };
type Message = { id: number; sender: "customer" | "assistant" | "owner"; body: string; steps: Step[]; error: string; created_at: string };

const DAY = 24 * 60 * 60 * 1000;
const waitsForYou = (c: Chat) => Boolean(c.notice) || (c.attended_by === "person" && c.last_from === "customer");

export default async function Messages({ searchParams }: { searchParams: Promise<{ chat?: string; error?: string }> }) {
  if (!supabaseConnected()) return <ConnectSupabaseNotice />;
  const profile = await currentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.missingTable) return <CreateTableNotice table="profiles" file="01_base.sql" />;
  if (!profile.isOwner) return <OwnerOnly />;

  const { chat: asked, error } = await searchParams;
  const supabase = await createClient();
  const { data, error: failure } = await supabase.from("conversations").select("*").order("last_at", { ascending: false }).limit(50);
  if (tableMissing(failure)) return <CreateTableNotice table="messages" file="02_messages.sql" />;

  const chats = (data ?? []) as Chat[];
  const open = chats.find((c) => c.id === asked);
  const waiting = chats.filter(waitsForYou).length;

  return (
    <div className="space-y-6">
      <KeepFresh />
      <div className={open ? "hidden md:block" : ""}>
        <h1 className="text-2xl font-semibold">Messages</h1>
        <p className="mt-1 text-stone-700">{waiting === 0 ? "Nobody is waiting for you." : waiting === 1 ? "1 conversation is waiting for you." : `${waiting} conversations are waiting for you.`}</p>
      </div>
      {(error || failure) && <p className="error" role="alert">{error ?? failure?.message}</p>}
      {chats.length === 0 && !failure && <p className="card">There are no messages yet. Write one from the <Link className="text-primary underline" href="/try">practice phone</Link>.</p>}

      {chats.length > 0 && (
        <div className="grid items-start gap-6 md:grid-cols-[17rem_1fr]">
          <ul className={`divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white ${open ? "hidden md:block" : ""}`}>
            {chats.map((c) => (
              <li key={c.id}>
                <Link href={`/messages?chat=${c.id}`} aria-current={c.id === open?.id ? "true" : undefined} className={`block px-4 py-3 hover:bg-stone-100 ${c.id === open?.id ? "bg-stone-100" : ""}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{c.name || c.phone || "Customer"}</span>
                    <span className="shrink-0 text-sm text-stone-600">{showMoment(c.last_at)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-stone-700">{c.last_from === "customer" ? "" : c.last_from === "owner" ? "You: " : `${ASSISTANT}: `}{c.last_text}</span>
                  {(waitsForYou(c) || c.channel === "practice") && (
                    <span className="mt-1.5 flex gap-2 text-sm">
                      {waitsForYou(c) && <span className="rounded-full bg-accent px-2.5 py-0.5 font-medium text-stone-950">Waiting for you</span>}
                      {c.channel === "practice" && <span className="rounded-full bg-stone-200 px-2.5 py-0.5">Practice</span>}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {open ? <Open chat={open} /> : <p className="hidden pt-3 text-stone-600 md:block">Choose a conversation.</p>}
        </div>
      )}
    </div>
  );
}

async function Open({ chat }: { chat: Chat }) {
  const supabase = await createClient();
  const { data } = await supabase.from("messages").select("id, sender, body, steps, error, created_at").eq("conversation", chat.id).order("id", { ascending: false }).limit(50);
  const messages = ((data ?? []) as Message[]).reverse();
  const canWrite = chat.last_customer_at !== null && Date.now() - new Date(chat.last_customer_at).getTime() < DAY;
  const person = chat.attended_by === "person";
  return (
    <section aria-label={`Conversation with ${chat.name || chat.phone}`} className="min-w-0 space-y-4">
      <Link href="/messages" className="text-primary underline md:hidden">Back to the messages</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{chat.name || "Customer"}</h2>
          <p className="text-stone-700">{chat.phone || "Phone hidden"}. {person ? "You are answering." : `${ASSISTANT} is answering.`}</p>
        </div>
        <form action={changeWhoAttends}>
          <input type="hidden" name="chat" value={chat.id} />
          <input type="hidden" name="attended_by" value={person ? "assistant" : "person"} />
          <SubmitButton className="button-light">{person ? `Let ${ASSISTANT} answer` : "I'll answer"}</SubmitButton>
        </form>
      </div>
      {chat.notice && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{chat.notice}</p>}

      <ol className="flex flex-col gap-3">
        {messages.map((m) => (
          <li key={m.id} className={`flex max-w-[85%] flex-col gap-1.5 ${m.sender === "customer" ? "self-start" : "items-end self-end"}`}>
            {m.steps.map((s, i) => <WhatItDid key={i} step={s} />)}
            <p className={`whitespace-pre-line break-words rounded-2xl px-4 py-2.5 ${m.sender === "customer" ? "border border-stone-200 bg-white" : m.sender === "owner" ? "bg-primary text-white" : "bg-stone-200"}`}>{m.body}</p>
            <p className="text-sm text-stone-600">{m.sender === "customer" ? "" : m.sender === "owner" ? "You, " : `${ASSISTANT}, `}{showMoment(m.created_at)}</p>
            {m.error && <p className="error">It did not go out. {m.error}</p>}
          </li>
        ))}
      </ol>

      {canWrite ? (
        <form action={replyByHand} className="card space-y-3" key={messages.findLast((m) => m.sender === "owner")?.id ?? 0}>
          <input type="hidden" name="chat" value={chat.id} />
          <label className="label" htmlFor="text">Reply yourself</label>
          <textarea id="text" name="text" className="field" rows={2} maxLength={2000} required />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-stone-600">{person ? "The assistant is quiet." : "When you send, the assistant stays quiet."}</p>
            <SubmitButton className="button" sending="Sending…">Send</SubmitButton>
          </div>
        </form>
      ) : (
        <p className="card">More than 24 hours have passed since their last message. WhatsApp does not let you write to them until they write again.</p>
      )}
    </section>
  );
}

// A function the assistant used. Open it to see what it asked for and what the app answered.
function WhatItDid({ step }: { step: Step }) {
  const bad = "error" in step.answer;
  return (
    <details className="max-w-full rounded-lg border border-dashed border-stone-400 text-sm text-stone-700">
      <summary className="cursor-pointer px-3 py-1.5"><span aria-hidden className={bad ? "text-red-700" : "text-green-700"}>{bad ? "✕" : "✓"}</span> {step.said}</summary>
      <div className="space-y-2 border-t border-dashed border-stone-400 px-3 py-2">
        <p>Claude asked for the function <code className="font-semibold">{step.function}</code></p>
        <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(step.data, null, 1)}</pre>
        <p>The app answered</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(step.answer, null, 1)}</pre>
      </div>
    </details>
  );
}
