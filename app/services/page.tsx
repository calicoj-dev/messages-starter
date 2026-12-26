import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { ConnectSupabaseNotice, CreateTableNotice, OwnerOnly } from "@/components/steps";
import { supabaseConnected } from "@/lib/config";
import { showMoney } from "@/lib/money";
import { tableMissing } from "@/lib/errors";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { createService, deleteService } from "./actions";

export default async function Services({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!supabaseConnected()) return <ConnectSupabaseNotice />;
  const profile = await currentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.missingTable) return <CreateTableNotice table="profiles" file="01_base.sql" />;
  if (!profile.isOwner) return <OwnerOnly />;
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: services, error: listError } = await supabase.from("services").select("id, name, price, minutes").order("price");
  if (tableMissing(listError)) return <CreateTableNotice table="services" file="01_base.sql" />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Services</h1>
      {(error || listError) && <p className="error">{error ?? listError?.message}</p>}
      <form action={createService} className="card grid gap-4 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="name">Service</label>
          <input className="field" id="name" name="name" required maxLength={60} />
        </div>
        <div>
          <label className="label" htmlFor="price">Price</label>
          <input className="field" id="price" name="price" required inputMode="decimal" placeholder="25,000" />
        </div>
        <div>
          <label className="label" htmlFor="minutes">Minutes</label>
          <input className="field" id="minutes" name="minutes" type="number" required min={15} max={480} step={5} defaultValue={30} />
        </div>
        <SubmitButton sending="Saving…">Add</SubmitButton>
      </form>
      {services?.length ? (
        <ul className="space-y-3">
          {services.map((s) => (
            <li key={s.id} className="card flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold">{s.name}</p>
                <p className="text-stone-700">{showMoney(s.price)} · {s.minutes} minutes</p>
              </div>
              <form action={deleteService}>
                <input type="hidden" name="id" value={s.id} />
                <SubmitButton className="button-light" sending="Deleting…">Delete</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-stone-700">There are no services yet. Add the first one.</p>
      )}
    </div>
  );
}
