import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KeepFresh } from "@/components/keep-fresh";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { ConnectSupabaseNotice, CreateTableNotice, OwnerOnly } from "@/components/steps";
import { supabaseConnected } from "@/lib/config";
import { tableMissing } from "@/lib/errors";
import { showMoment } from "@/lib/dates";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { appFingerprint, keys, verifyWord } from "@/lib/whatsapp";
import { connect } from "./actions";

const VARIABLES = [
  { name: "WHATSAPP_TOKEN", ready: "token", where: "Meta → API Setup → Generate access token" },
  { name: "WHATSAPP_NUMBER_ID", ready: "number", where: "Meta → API Setup → Phone number ID" },
  { name: "WHATSAPP_APP_SECRET", ready: "secret", where: "Meta → App settings → Basic → App secret" },
] as const;

// The page where the real WhatsApp is connected. It says what is missing and never shows the keys.
export default async function Connection({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!supabaseConnected()) return <ConnectSupabaseNotice />;
  const profile = await currentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.missingTable) return <CreateTableNotice table="profiles" file="01_base.sql" />;
  if (!profile.isOwner) return <OwnerOnly />;

  const { error } = await searchParams;
  const supabase = await createClient();
  const [{ data: key }, { data: last, error: failure }] = await Promise.all([
    supabase.from("app_key").select("fingerprint").maybeSingle(),
    supabase.from("conversations").select("last_customer_at").eq("channel", "whatsapp").order("last_customer_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (tableMissing(failure)) return <CreateTableNotice table="messages" file="02_messages.sql" />;

  const have = keys();
  const complete = have.token && have.number && have.secret;
  const connected = have.secret && key?.fingerprint === appFingerprint();
  // Vercel's main link. A preview link does not work: Meta cannot get in.
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (await headers()).get("host");
  const arrival = last?.last_customer_at as string | undefined;

  return (
    <div className="space-y-6">
      <KeepFresh />
      <div>
        <h1 className="text-2xl font-semibold">Connect WhatsApp</h1>
        <p className="mt-1 text-stone-700">Until then, the app works fully with the <Link className="text-primary underline" href="/try">practice phone</Link>.</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <Part title="1. The three Meta keys" ready={complete}>
        <ul className="space-y-3">
          {VARIABLES.map((v) => (
            <li key={v.name}>
              <p><code className="font-semibold">{v.name}</code>: {have[v.ready] ? <span className="text-green-800">ready</span> : <span className="text-amber-900">missing or copied wrong</span>}</p>
              <p className="text-stone-600">{v.where}</p>
            </li>
          ))}
        </ul>
        <p>They go only in Vercel → <strong>Settings</strong> → <strong>Environment Variables</strong>, with type <strong>Secret</strong>. Then press <strong>Redeploy</strong>.</p>
      </Part>

      <Part title="2. Open the database to the door" ready={connected}>
        <p>When a WhatsApp message arrives, nobody has signed in. This button gives permission to your app, and only to it.</p>
        {!connected && <form action={connect}><SubmitButton className="button" sending="Connecting…">Connect</SubmitButton></form>}
      </Part>

      <Part title="3. Tell Meta where to knock" ready={Boolean(arrival)}>
        {connected ? (
          <>
            <p>In Meta open <strong>Configuration</strong>, paste these two items and press <strong>Verify and save</strong>. Then turn on <strong>messages</strong> in the list.</p>
            <Item name="Callback URL" value={`https://${domain}/api/whatsapp`} />
            <Item name="Verify token" value={verifyWord()} />
          </>
        ) : (
          <p>The address and the word that Meta asks for will show here. First finish parts 1 and 2.</p>
        )}
        <p>{arrival ? <>Last real message: {showMoment(arrival)} <Link className="text-primary underline" href="/messages">See the messages</Link></> : "No real message has arrived yet."}</p>
      </Part>
    </div>
  );
}

function Part({ title, ready, children }: { title: string; ready: boolean; children: React.ReactNode }) {
  return (
    <section className="card space-y-3">
      <h2 className="flex flex-wrap items-center justify-between gap-2 text-lg font-semibold">{title}
        <span className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${ready ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"}`}>{ready ? "Ready" : "Missing"}</span>
      </h2>
      {children}
    </section>
  );
}

function Item({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-stone-100 p-3">
      <div className="min-w-0"><p className="text-sm text-stone-600">{name}</p><p className="break-all font-mono">{value}</p></div>
      <CopyButton text={value} />
    </div>
  );
}
