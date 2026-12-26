import Link from "next/link";
import { redirect } from "next/navigation";
import { KeepFresh } from "@/components/keep-fresh";
import { SubmitButton } from "@/components/submit-button";
import { ConnectSupabaseNotice, CreateTableNotice, OwnerOnly } from "@/components/steps";
import type { Appointment } from "@/lib/calendar";
import { supabaseConnected } from "@/lib/config";
import { addDays, showDay, showTime, todayHere, validDate, weekday } from "@/lib/dates";
import { tableMissing } from "@/lib/errors";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { changeStatus, createAppointment } from "./actions";

const COLOR = { pending: "bg-amber-100 text-amber-900", confirmed: "bg-green-100 text-green-900", cancelled: "bg-stone-200 text-stone-700" };
const NAME = { pending: "To confirm", confirmed: "Confirmed", cancelled: "Cancelled" };

export default async function Calendar({ searchParams }: { searchParams: Promise<{ day?: string; error?: string }> }) {
  if (!supabaseConnected()) return <ConnectSupabaseNotice />;
  const profile = await currentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.missingTable) return <CreateTableNotice table="profiles" file="01_base.sql" />;
  if (!profile.isOwner) return <OwnerOnly />;

  const { day: asked, error } = await searchParams;
  const today = todayHere();
  const day = asked && validDate(asked) ? asked : today;
  const supabase = await createClient();
  const [{ data, error: listError }, { data: services }] = await Promise.all([
    supabase.from("appointments").select("*").gte("day", day < today ? day : today).order("day").order("starts_at"),
    supabase.from("services").select("id, name").order("price"),
  ]);
  if (tableMissing(listError)) return <CreateTableNotice table="appointments" file="01_base.sql" />;

  const appointments = (data ?? []) as Appointment[];
  const ofDay = appointments.filter((a) => a.day === day);
  const pending = appointments.filter((a) => a.status === "pending" && a.day >= today);
  const nextDays = Array.from({ length: 14 }, (_, i) => addDays(today, i));

  return (
    <div className="space-y-6">
      <KeepFresh />
      <div>
        <h1 className="text-2xl font-semibold">Calendar</h1>
        <p className="mt-1 text-stone-700">
          {pending.length === 0 ? "There are no appointments to confirm." : <><strong>{pending.length === 1 ? "1 appointment" : `${pending.length} appointments`}</strong> to confirm.{" "}
            {pending[0] && pending[0].day !== day && <Link className="text-primary underline" href={`/calendar?day=${pending[0].day}`}>See the first one</Link>}</>}
        </p>
      </div>
      {(error || listError) && <p className="error">{error ?? listError?.message}</p>}

      <nav aria-label="Days" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {nextDays.map((d) => {
          const count = appointments.filter((a) => a.day === d && a.status !== "cancelled").length;
          const current = d === day;
          return (
            <Link key={d} href={`/calendar?day=${d}`} aria-current={current ? "date" : undefined} aria-label={`${showDay(d)}, ${count} appointments`}
              className={`flex w-16 shrink-0 flex-col items-center rounded-xl border py-2 ${current ? "border-primary bg-primary text-white" : "border-stone-200 bg-white hover:bg-stone-100"}`}>
              <span className="text-sm first-letter:uppercase">{d === today ? "Today" : weekday(d).slice(0, 3)}</span>
              <span className="text-xl font-semibold tabular-nums">{Number(d.slice(8))}</span>
              <span className={`mt-1 h-1.5 rounded-full ${count ? "bg-accent" : "bg-transparent"}`} style={{ width: `${Math.min(count, 5) * 7}px` }} />
            </Link>
          );
        })}
      </nav>

      <section>
        <h2 className="text-lg font-semibold first-letter:uppercase">{showDay(day)}</h2>
        {ofDay.length === 0 && <p className="mt-3 text-stone-700">There are no appointments this day.</p>}
        <ul className="mt-3 space-y-3">
          {ofDay.map((a) => (
            <li key={a.id} className={`card flex flex-wrap items-start gap-x-5 gap-y-3 ${a.status === "cancelled" ? "opacity-70" : ""}`}>
              <p className="w-24 text-lg font-semibold tabular-nums">{showTime(a.starts_at)}<span className="block text-sm font-normal text-stone-600">{a.minutes} min</span></p>
              <div className="min-w-40 flex-1">
                <p className="break-words font-semibold">{a.name}</p>
                <p>{a.service}</p>
                {a.phone && <a className="text-primary underline" href={`tel:${a.phone}`}>{a.phone}</a>}
                <p className="mt-2 flex flex-wrap gap-2 text-sm">
                  <span className={`rounded-full px-2.5 py-0.5 ${COLOR[a.status]}`}>{NAME[a.status]}</span>
                  {a.by_claude && <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-stone-700">Booked by the assistant</span>}
                </p>
              </div>
              {a.status !== "cancelled" && (
                <div className="flex gap-2">
                  {a.status === "pending" && <Change appointment={a} status="confirmed" className="button">Confirm</Change>}
                  <Change appointment={a} status="cancelled" className="button-light">Cancel appointment</Change>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <details className="card" open={appointments.length === 0}>
        <summary className="cursor-pointer font-semibold">Add an appointment by hand</summary>
        {services?.length ? (
          <form action={createAppointment} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="service">Service</label>
              <select className="field" id="service" name="service" required>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            </div>
            <div><label className="label" htmlFor="day">Day</label><input className="field" id="day" name="day" type="date" required defaultValue={day} key={day} /></div>
            <div><label className="label" htmlFor="time">Time</label><input className="field" id="time" name="time" type="time" required step={300} /></div>
            <div><label className="label" htmlFor="name">Customer</label><input className="field" id="name" name="name" required maxLength={60} /></div>
            <div><label className="label" htmlFor="phone">Phone</label><input className="field" id="phone" name="phone" inputMode="tel" /></div>
            <div className="sm:col-span-2"><SubmitButton sending="Saving…">Save appointment</SubmitButton></div>
          </form>
        ) : (
          <p className="mt-3 text-stone-700">First add your <Link className="text-primary underline" href="/services">services</Link>.</p>
        )}
      </details>
    </div>
  );
}

// One form per button: each one carries the status it changes the appointment to.
function Change({ appointment, status, className, children }: { appointment: Appointment; status: "confirmed" | "cancelled"; className: string; children: string }) {
  return (
    <form action={changeStatus}>
      <input type="hidden" name="id" value={appointment.id} />
      <input type="hidden" name="day" value={appointment.day} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton className={className}>{children}</SubmitButton>
    </form>
  );
}
