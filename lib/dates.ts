import { LOCALE, TIME_ZONE } from "@/lib/config";

const inUTC = (f: string) => {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
};
const show = (f: string, shape: Intl.DateTimeFormatOptions) => inUTC(f).toLocaleDateString(LOCALE, { ...shape, timeZone: "UTC" });

// "2026-12-28" -> "Monday, December 28". A date without a time is never converted to another time zone.
export const showDay = (f: string) => show(f, { weekday: "long", day: "numeric", month: "long" });

// "2026-12-28" -> "monday", in lowercase like the days in HOURS.
export const weekday = (f: string) => show(f, { weekday: "long" }).toLowerCase();

// "14:30:00" -> "2:30 PM"
export function showTime(h: string): string {
  const [hh = 0, mm = 0] = h.split(":").map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`.replaceAll(" ", "\u00a0"); // No line breaks.
}

// Is it a real date, written YYYY-MM-DD?
export function validDate(f: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = inUTC(f);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export function addDays(f: string, days: number): string {
  const d = inUTC(f);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The date and time right now in the business's time zone: "2026-12-28" and "14:05".
export const todayHere = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
export const timeHere = () => new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date());

// A moment with a time: "2:05 PM" if it was today, "Dec 26" if it was before.
export function showMoment(f: string): string {
  const d = new Date(f);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d) === todayHere();
  return today ? showTime(new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(d)) : d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: TIME_ZONE });
}
