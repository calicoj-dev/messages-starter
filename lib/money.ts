import { LOCALE } from "@/lib/config";

// A plain "$" and commas: $561,100.
export function showMoney(n: number): string {
  return "$" + new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
}

// Reads what the person types: "$ 85,500", "85500", "85.500" or "85,500.50".
export function readMoney(text: string): number | null {
  const t = text.replace(/[^\d.,]/g, "");
  if (!t || text.includes("-")) return null;
  // The last separator marks decimals only when 1 or 2 digits follow it.
  const parts = /^(.*)[.,](\d{1,2})$/.exec(t);
  const n = parts ? Number(`${(parts[1] ?? "").replace(/[.,]/g, "") || "0"}.${parts[2]}`) : Number(t.replace(/[.,]/g, ""));
  return Number.isFinite(n) && n > 0 && n < 1_000_000_000_000 ? n : null;
}
