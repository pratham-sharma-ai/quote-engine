// Display helpers (Indian number grouping).
export const inr = (n: number | null | undefined, dp = 0) =>
  n == null ? "—" : `₹${n.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const rate = (n: number | null | undefined) => (n == null ? "—" : `₹${n.toFixed(2)}`);
export const lakh = (n: number | null | undefined) => (n == null ? "—" : `₹${(n / 1e5).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`);
/** Money in a sentence: "₹4.00 crore", "₹23.79 lakh". */
export const money = (n: number) => (Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2)} crore` : `₹${(n / 1e5).toFixed(2)} lakh`);
export const crore = (n: number) => `₹${(n / 1e7).toFixed(2)} Cr`;
export const pct = (n: number | null | undefined, dp = 1, signed = false) =>
  n == null ? "—" : `${signed && n > 0 ? "+" : ""}${n.toFixed(dp)}%`;
export const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
export const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Item names without the pack note: "Milk Rusk 200g (20x200g Heavy MC)" becomes "Milk Rusk 200g". */
export const shortItem = (s: string) => s.replace(/\s*\(\d+\s*[x×][^)]*\)/i, "");
/** SQL column names as a reader would say them. */
export const columnLabel = (c: string) => {
  const words = c.replace(/_(inr|rs)$/i, " (₹)").replace(/_pct$/i, " (%)").replace(/_/g, " ").replace(/\blanded\b/gi, "delivered").replace(/\bq4\b/gi, "last quarter").replace(/\bqty\b/gi, "quantity").replace(/\bsku\b/gi, "item");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The price in the vendor's own unit and currency, e.g. "$312 / 1,000", "₹42 / kg". */
export function asQuoted(l: { raw_quoted_value: number | null; raw_uom: string }): string {
  if (l.raw_uom === "missing") return "Not quoted";
  if (l.raw_uom === "same_as_q4") return "Same as last yr";
  const unit: Record<string, string> = { per_box: "box", per_100_pcs: "100", per_bundle_25: "25", per_kg: "kg", usd_per_1000: "1,000" };
  return `${l.raw_uom === "usd_per_1000" ? "$" : "₹"}${l.raw_quoted_value} / ${unit[l.raw_uom] ?? l.raw_uom}`;
}
