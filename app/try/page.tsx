import { redirect } from "next/navigation";
import { Phone } from "@/components/phone";
import { ConnectSupabaseNotice, CreateTableNotice, OwnerOnly } from "@/components/steps";
import { BUSINESS, LOCALE, supabaseConnected, TIME_ZONE } from "@/lib/config";
import { tableMissing } from "@/lib/errors";
import { currentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export default async function Try() {
  if (!supabaseConnected()) return <ConnectSupabaseNotice />;
  const profile = await currentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.missingTable) return <CreateTableNotice table="profiles" file="01_base.sql" />;
  if (!profile.isOwner) return <OwnerOnly />;
  const { error } = await (await createClient()).from("messages").select("id").limit(1);
  if (tableMissing(error)) return <CreateTableNotice table="messages" file="02_messages.sql" />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Practice phone</h1>
      <Phone business={BUSINESS.name} locale={LOCALE} zone={TIME_ZONE} />
    </div>
  );
}
