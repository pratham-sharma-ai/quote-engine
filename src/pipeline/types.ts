export type Flag = { kind: "proof" | "reading" | "match" | "spec" | "price" | "twice" | "before" | "unit" | "rate"; text: string };
export interface Item { code: string; name: string; unit: string; qty: number | null; last_price: number | null; weight_kg: number | null; facts: { name: string; value: string }[] }
/** Step 1. What the vendor wrote, before anyone thinks about our items. */
export interface Line {
  id: string; quote: string; label: string; code: string; covers: "one" | "group"; says: "price" | "same_as_before" | "will_not_quote";
  price_words: string; price: number | null; currency: string; per_qty: number; per_unit: "piece" | "kg" | "other"; per_words: string;
  specs: { name: string; value: string }[]; doubt: string; crossed_out: string;
  proof?: Proof; match?: Match;
  box?: number[]; // where the price is in the photo: left, top, right, bottom, each 0 to 1000
  first?: string; second?: string; third?: string; could_be?: string[]; // each AI look at a photo, kept apart
}
export interface Charge { id: string; label: string; quote: string; kind: "per_piece" | "per_kg" | "once_per_item" | "once_total" | "percent"; amount: number | null; currency: string; applies_to: string; codes: string[] | null; typed?: number }
/** Step 2. */
export interface Proof { ok: boolean; text: string; at: number | null }
/** Step 3. */
export interface Match { by: "code" | "ai" | "you" | "learned"; codes: string[]; why: string; sure: boolean; maybe: string[] }
export interface Step { state: "wait" | "run" | "done"; at?: number; ms?: number }
export type StepName = "read" | "prove" | "match";
export interface Run {
  id: string; file: string; label: string; vendor: string; photo: boolean; text: string[]; // text = the file's lines, as the engine sees them
  steps: Record<StepName, Step>; error: string | null; lines: Line[]; charges: Charge[]; notes: string[]; payment?: { days: number | null; quote: string };
  fixes: Record<string, { ok?: boolean; price?: number }>; // by item code
}
export interface State { currency: string; list_name: string; list_busy: number | null; list_error: string | null; items: Item[]; fx: Record<string, number>; learned: { vendor: string; words: string; codes: string[] }[]; runs: Run[] }
/** Step 4 is never stored. It is worked out again every time. */
export interface Priced { line_id: string; code: string; price: number | null; steps: string[]; plus: string[]; flags: Flag[]; settled: boolean }
export interface Ask { kind: "charge" | "rate"; id: string; text: string; unit: string }
export interface Calc { rows: Priced[]; missing: string[]; declined: string[]; unplaced: string[]; asks: Ask[] }
export type View = Omit<State, "learned"> & { learned: number; calc: Record<string, Calc> };

/** What really ran, saved as it happens. */
export interface CodeRef { file: string; fn: string; line: number; source: string; abs: string }
export interface TraceStep {
  key: string; who: "AI" | "Code"; title: string; state: "run" | "done" | "failed"; at: number; ms?: number;
  ai?: { model: string; system: string; prompt: string; tools: string[]; raw: string; tokensIn?: number; tokensOut?: number; usd?: number };
  code?: CodeRef[]; out?: unknown; error?: string;
}
