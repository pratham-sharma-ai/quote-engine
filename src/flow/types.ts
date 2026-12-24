export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Who = "Claude Opus" | "Claude Sonnet" | "Gemini" | "ChatGPT" | "Code" | "You";
/** One thing that really happened, kept for "How was this checked?" */
export interface Step { who: Who; say: string; state: "run" | "done" | "failed"; at: number; ms?: number; sql?: string; detail?: string[] }
export interface Doc { id: string; file: string; name: string; label: string; photo: boolean; text: string[]; state: "reading" | "done" | "failed"; error?: string; steps: Step[]; at: number; ms?: number; rows: number; agreed: number; fixed: number; open: Open[] }
/** Something the AIs could not settle. Each answer carries the exact SQL that code runs when you choose it. */
export interface Open { key: string; about: string; title: string; why: string; source?: string; picture?: string; vendor?: string; item_code?: string; options: { value: string; label: string; sql: string[] }[]; input?: string }
/** The SQL check for one RFx rule. */
export interface Check { rule_no: number; sql: string; agreed: string[]; cases: number; unclear?: string; meanings?: string[]; failed?: string; busy?: boolean }
export interface Settings { max_share: number; price_alert: number; money_cost: number }
export interface Option { value: string; label: string }
export interface Question { key: string; about: string; title: string; why: string; source?: string; file?: string; picture?: string; options: Option[]; input?: "number" | "text"; money: number; answer?: string; holds: boolean }
export type OfferState = "ok" | "hold" | "out" | "refused" | "missing";
export interface Offer { vendor: string; item_code: string; state: OfferState; price: number | null; why: string[]; max?: number; min?: number; lot?: string; lot_total?: number }
export interface VendorCost { vendor: string; goods: number; charges: number; discounts: number; credit: number; total: number; share: number; items: string[] }
export interface Plan { ok: boolean; why?: string; lowest_share?: number; cost: number; picks: { item_code: string; vendor: string; price: number; qty: number; value: number; lot?: string }[]; short: { item_code: string; qty: number }[]; vendors: VendorCost[]; none: { item_code: string; why: string }[]; solved: number }
export interface Tip { id: string; vendor: string; ask: string; saving: number; note: string; title?: string; message?: string }
export interface Result { at: number; hash: string; settings: Settings; plan: Plan; tips: Tip[]; tips_state: "run" | "done" | "failed"; ms: number }
export interface Qa { q: string; at: number; state: "run" | "done" | "failed"; sql?: string; columns?: string[]; rows?: Cell[][]; answer?: string }
export interface State { rfx: Doc | null; quotes: Doc[]; checks: Check[]; checking: number | null; answers: Record<string, string>; settings: Settings; result: Result | null; qa: Qa[] }
