import { HOURS } from "@/lib/config";
import { timeHere, todayHere, weekday } from "@/lib/dates";

export type Service = { id: string; name: string; price: number; minutes: number };
export type Appointment = {
  id: string; code: string; service: string; price: number; day: string; starts_at: string; minutes: number;
  name: string; phone: string; status: "pending" | "confirmed" | "cancelled"; by_claude: boolean;
};

const EVERY = 30; // A time is offered every 30 minutes.
const toMinutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// The times when a whole service fits: open, not overlapping another appointment and not in the past.
export function freeTimes(day: string, minutes: number, busy: { starts_at: string; minutes: number }[]): string[] {
  const hours = HOURS[weekday(day)];
  if (!hours || day < todayHere()) return [];
  const [opens, closes] = hours.map(toMinutes) as [number, number];
  const from = day === todayHere() ? toMinutes(timeHere()) + 1 : 0;
  const free: string[] = [];
  for (let m = opens; m + minutes <= closes; m += EVERY) {
    const overlaps = busy.some((b) => m < toMinutes(b.starts_at) + b.minutes && m + minutes > toMinutes(b.starts_at));
    if (m >= from && !overlaps) free.push(toTime(m));
  }
  return free;
}
