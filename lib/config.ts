// Your business details. They are the first thing you will change.
export const BUSINESS = {
  name: "My Business",
  city: "Cali",
  tagline: "Write to us at any hour and leave with your appointment.",
  whatsapp: "", // The business number, digits only and with the 57. Empty: the button is not shown.
};

// Who answers the messages. It is an artificial intelligence and it always says so.
export const ASSISTANT = "Sunny";

// What time you open and close each day. null = closed.
export const HOURS: Record<string, [string, string] | null> = {
  monday: ["09:00", "18:00"],
  tuesday: ["09:00", "18:00"],
  wednesday: ["09:00", "18:00"],
  thursday: ["09:00", "18:00"],
  friday: ["09:00", "18:00"],
  saturday: ["09:00", "14:00"],
  sunday: null,
};

export const APP_NAME = BUSINESS.name;
export const TIME_ZONE = "America/Bogota";
export const LOCALE = "en-US";
export const CURRENCY = "COP";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export function supabaseConnected(): boolean {
  return SUPABASE_URL.startsWith("https://") && SUPABASE_KEY.length > 20;
}
