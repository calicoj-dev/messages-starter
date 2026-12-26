import Link from "next/link";
import { ConnectSupabaseNotice, CreateTableNotice } from "@/components/steps";
import { BUSINESS, HOURS, supabaseConnected } from "@/lib/config";
import { showMoney } from "@/lib/money";
import { tableMissing } from "@/lib/errors";
import { showTime } from "@/lib/dates";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

// Home page. Everyone sees it, without an account.
export default async function Home() {
  return (
    <div className="space-y-8">
      <section>
        <p className="text-stone-600">{BUSINESS.city}</p>
        <h1 className="mt-1 text-4xl font-bold tracking-tight text-primary">{BUSINESS.name}</h1>
        <p className="mt-2 max-w-xl text-lg text-stone-700">{BUSINESS.tagline}</p>
        {BUSINESS.whatsapp && <a className="button mt-4" href={`https://wa.me/${BUSINESS.whatsapp}`}>Write on WhatsApp</a>}
      </section>
      {supabaseConnected() ? <Attention /> : <ConnectSupabaseNotice />}
      <p className="text-center text-sm text-stone-600">Practice app. Use made-up names and phone numbers.</p>
    </div>
  );
}

async function Attention() {
  const [supabase, profile] = await Promise.all([createClient(), currentProfile()]);
  const { data: services, error } = await supabase.from("services").select("id, name, price, minutes").order("price");
  if (tableMissing(error)) return <CreateTableNotice table="services" file="01_base.sql" />;
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      <section>
        <h2 className="text-xl font-semibold">Services</h2>
        <ul className="mt-3 divide-y divide-stone-200">
          {services?.map((s) => (
            <li key={s.id} className="flex justify-between gap-4 py-3">
              <span>{s.name}<span className="block text-sm text-stone-600">{s.minutes} minutes</span></span>
              <span className="font-semibold tabular-nums">{showMoney(s.price)}</span>
            </li>
          ))}
        </ul>
        {!services?.length && <p className="mt-3 text-stone-700">You will see the services here very soon.</p>}
        {!services?.length && !profile && <Link href="/sign-up" className="button mt-4">Create my owner account</Link>}
      </section>
      <section>
        <h2 className="text-xl font-semibold">Opening hours</h2>
        <dl className="mt-3 divide-y divide-stone-200">
          {Object.entries(HOURS).map(([d, h]) => (
            <div key={d} className="flex justify-between gap-4 py-2">
              <dt className="first-letter:uppercase">{d}</dt>
              <dd className={h ? "tabular-nums" : "text-stone-600"}>{h ? `${showTime(h[0])} to ${showTime(h[1])}` : "Closed"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
