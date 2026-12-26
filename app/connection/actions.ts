"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { appFingerprint, keys } from "@/lib/whatsapp";

// Saves the key's fingerprint in the database, so the WhatsApp door can get in.
export async function connect() {
  if (!keys().secret) redirect("/connection?error=" + encodeURIComponent("WHATSAPP_APP_SECRET is missing in Vercel."));
  const supabase = await createClient();
  const { error } = await supabase.rpc("connect_app", { p_fingerprint: appFingerprint() });
  redirect("/connection" + (error ? "?error=" + encodeURIComponent(error.message === "PERMISSION" ? "Only the owner can connect." : error.message) : ""));
}
