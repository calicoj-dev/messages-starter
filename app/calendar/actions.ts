"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

const dayOf = (f: FormData) => (validDate(String(f.get("day"))) ? String(f.get("day")) : "");
const goBack = (day: string, error?: string) => redirect(`/calendar?day=${day}${error ? `&error=${encodeURIComponent(error)}` : ""}`);

export async function createAppointment(form: FormData) {
  const day = dayOf(form);
  const time = String(form.get("time") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").replace(/\D/g, "");
  if (!day || !/^\d{2}:\d{2}$/.test(time)) goBack(day, "Choose the day and the time.");
  if (name.length < 2 || name.length > 60) goBack(day, "Write the customer's name.");
  if (phone.length > 15) goBack(day, "Check the phone: it has too many digits.");
  const supabase = await createClient();
  const { data: s } = await supabase.from("services").select("name, price, minutes").eq("id", String(form.get("service"))).maybeSingle();
  if (!s) return goBack(day, "Choose a service.");
  const { error } = await supabase.from("appointments").insert({ service: s.name, price: s.price, minutes: s.minutes, day, starts_at: time, name, phone, status: "confirmed" });
  if (error) goBack(day, error.code === "23P01" ? "That time overlaps another appointment." : error.message);
  revalidatePath("/calendar");
  goBack(day);
}

export async function changeStatus(form: FormData) {
  const day = dayOf(form);
  const status = String(form.get("status"));
  if (status !== "confirmed" && status !== "cancelled") goBack(day, "The appointment did not change. Try again.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("appointments").update({ status }).eq("id", String(form.get("id"))).neq("status", "cancelled").select("id");
  if (error || !data?.length) goBack(day, error?.message ?? "That appointment was already cancelled.");
  revalidatePath("/calendar");
  goBack(day);
}
