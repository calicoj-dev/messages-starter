"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Bubble = { id: number; sender: "customer" | "assistant" | "owner"; body: string; created_at: string };
type State = { messages: Bubble[]; typing: boolean; notice: string; attended_by: string };
const EMPTY: State = { messages: [], typing: false, notice: "", attended_by: "assistant" };

// A pretend phone. It writes through the same door WhatsApp would use and shows what comes back.
export function Phone({ business, locale, zone }: { business: string; locale: string; zone: string }) {
  const [name, setName] = useState("Camila Torres");
  const [phone, setPhone] = useState("573005550102");
  const [state, setState] = useState<State>(EMPTY);
  const [text, setText] = useState("");
  const [failure, setFailure] = useState("");
  const list = useRef<HTMLDivElement>(null);

  const read = useCallback(async () => {
    const r = await fetch(`/api/try?phone=${phone}`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setState(await r.json());
  }, [phone]);

  useEffect(() => {
    setState(EMPTY);
    read();
    const clock = setInterval(() => document.visibilityState === "visible" && read(), 1500);
    return () => clearInterval(clock);
  }, [read]);

  const count = state.messages.length;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [count, state.typing]);

  async function send() {
    const clean = text.trim();
    if (!clean) return;
    setText("");
    setFailure("");
    const r = await fetch("/api/try", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: clean, phone, name }) }).catch(() => null);
    if (!r?.ok) {
      setText(clean);
      setFailure((await r?.json().catch(() => null))?.error ?? "The connection dropped. Try again.");
    }
    read();
  }

  const time = (f: string) => new Date(f).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: zone });

  return (
    <div className="grid items-start gap-8 md:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        <p className="text-stone-700">Here you are the customer. Write as if you were on WhatsApp: the app gets the message the same way.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="name">Customer name</label><input id="name" className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="label" htmlFor="phone">Made-up phone</label><input id="phone" className="field" inputMode="tel" value={phone} maxLength={15} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} /></div>
        </div>
        <p className="text-stone-700">Change the phone and you are another customer, with another conversation.</p>
        {state.notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">Notice for the owner: {state.notice}</p>}
      </div>

      <section aria-label="Practice phone" className="flex h-[36rem] flex-col overflow-hidden rounded-[2rem] border-8 border-stone-800 bg-stone-100 shadow-xl">
        <div className="flex items-center gap-3 bg-primary px-4 py-3 text-white">
          <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white/20 font-bold">{business[0]}</span>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{business}</p>
            <p className="text-sm">{state.typing ? "typing…" : state.attended_by === "person" ? "a person is answering you" : "AI assistant"}</p>
          </div>
        </div>
        <div ref={list} role="log" aria-live="polite" className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
          {count === 0 && <p className="m-auto max-w-56 text-center text-stone-600">Write the first message. For example: “Hi, what are your prices?”</p>}
          {state.messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 shadow-sm ${m.sender === "customer" ? "self-end bg-primary text-white" : "self-start bg-white"}`}>
              <p className="whitespace-pre-line break-words">{m.body}</p>
              <p className={`mt-0.5 text-right text-xs ${m.sender === "customer" ? "text-white/85" : "text-stone-600"}`}>{time(m.created_at)}</p>
            </div>
          ))}
          {state.typing && <p className="flex items-center gap-1.5 self-start rounded-xl bg-white px-4 py-3.5 shadow-sm"><i className="dot" /><i className="dot [animation-delay:.15s]" /><i className="dot [animation-delay:.3s]" /></p>}
        </div>
        {failure && <p className="bg-red-50 px-3 py-2 text-red-800">{failure}</p>}
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-stone-300 bg-white p-2">
          <label htmlFor="message" className="sr-only">Message</label>
          <input id="message" className="field" value={text} maxLength={1000} autoComplete="off" placeholder="Message" onChange={(e) => setText(e.target.value)} />
          <button className="button" disabled={!text.trim()}>Send</button>
        </form>
      </section>
    </div>
  );
}
