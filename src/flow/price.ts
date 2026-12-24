// No AI.
import type { Row } from "./types";
/** Price for one of the buyer's units, in rupees, before tax. Plain arithmetic. */
export function toInr(r: Row, fx: Row[]): number | null {
  const cur = String(r.currency ?? "INR").toUpperCase(), rate = cur === "INR" ? 1 : Number(fx.find((f) => String(f.currency).toUpperCase() === cur)?.inr ?? NaN);
  if (r.price == null || r.in_one == null || !rate) return null;
  const x = (Number(r.price) * rate * Number(r.in_one)) / Number(r.per_qty || 1) / (1 + Number(r.tax_pct ?? 0) / 100) * (1 - Number(r.discount_pct ?? 0) / 100);
  return +x.toFixed(4);
}
