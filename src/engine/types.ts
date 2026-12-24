// The engine knows nothing about any product, vendor or company. Everything below is filled in by
// what the buyer says, the files they upload, and what vendors send back.
import type { Copilot, PriceRead, QualityRead, SqlPlan, Written } from "./schemas";

export interface Item { id: string; name: string; spec: string; qty: number | null; unit: string; group: string | null; last_price: number | null; unit_weight_kg: number | null; source: string }
export interface Question { id: string; text: string; must_pass: boolean; points: number; good_answer: string }
export interface Term { text: string; source: string }
export interface Vendor { id: string; name: string; channel: "email" | "whatsapp" | "phone" | "other"; address: string; note: string; token: string }
export interface Rules { currency: string; fx: Record<string, number>; max_share_pct: number | null; min_score: number | null; price_gap_pct: number; notes: string[] }
export interface Rfx { title: string; scope: string; supply_from: string | null; supply_to: string | null; reply_by: string | null; items: Item[]; questions: Question[]; terms: Term[]; version: number }
export interface StoredFile { name: string; label: string; at: string }
export interface Busy { since: number; what: string }

export interface Reply {
  sent_at: string | null;
  files: StoredFile[];
  busy: Busy | null;
  error: string | null;
  read: { prices: PriceRead; quality: QualityRead; at: string; seconds: number; rfx_version: number } | null;
  follow_up: string | null;
}
export interface Decision { action: "accept" | "reject" | "set"; value?: number; at: string }
export interface Message { who: "buyer" | "ai"; text: string; options?: string[]; files?: string[]; at: string }
export interface Answer { id: string; question: string; plan: SqlPlan; columns: string[]; rows: (string | number | null)[][]; written: Written | null; decisions: number; seconds: number }

export interface RfxEvent {
  id: string; created_at: string; version: number;
  library: StoredFile[];
  chat: Message[]; chat_busy: Busy | null; chat_error: string | null;
  rfx: Rfx; vendors: Vendor[]; rules: Rules;
  replies: Record<string, Reply>;
  decisions: Record<string, Decision>;
  answers: Answer[]; ask_busy: (Busy & { question: string }) | null; ask_error: string | null;
  award: { at: string; total: number } | null;
}
export type { Copilot, PriceRead, QualityRead, SqlPlan, Written };
