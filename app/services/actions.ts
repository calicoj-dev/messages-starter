"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

const goBack = (error: string) => redirect(`/services?error=${encodeURIComponent(error)}`);

export async function createService(form: FormData) {
  const name = String(form.get("name") ?? "").trim();
  const price = readMoney(String(form.get("price") ?? ""));
  const minutes = Number(form.get("minutes"));
  if (name.length < 2 || name.length > 60) goBack("Write the name of the service.");
  if (price === null) goBack("Write a price greater than zero, for example 25,000.");
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 480) goBack("The length goes from 15 to 480 minutes.");
  const supabase = await createClient();
  const { error } = await supabase.from("services").insert({ name, price, minutes });
  if (error) goBack(error.code === "23505" ? "You already have a service with that name." : error.code === "42501" ? "Only the owner can change the services." : error.message);
  revalidatePath("/", "layout");
  redirect("/services");
}

export async function deleteService(form: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("services").delete().eq("id", String(form.get("id"))).select("id");
  if (error || !data?.length) goBack(error?.message ?? "Not deleted: that service no longer exists or you are not the owner.");
  revalidatePath("/", "layout");
  redirect("/services");
}
