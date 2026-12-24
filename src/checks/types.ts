export type Who = "Claude" | "Gemini" | "ChatGPT" | "Code" | "You";
export type Cell = string | number | null;
export interface Expect { subject: string; result: "pass" | "fail" | "not_stated" }
export interface Test {
  id: string; by: Who; name: string; why: string; rows: { table: string; cells: { column: string; value: Cell }[] }[]; expect: Expect[];
  got?: Expect[]; ok?: boolean; error?: string; // from the last time code ran it
  settled?: string; // how a disagreement about this test ended
  options?: { by: Who; expect: Expect[] }[]; against?: string; // set when only the buyer can say who is right
}
export interface Event { id: string; who: Who; role: "maker" | "critic" | "judge" | "referee" | "buyer"; model?: string; at: number; ms?: number; state: "run" | "done" | "failed"; say: string; points?: string[]; good?: boolean; sent?: string; raw?: string }
export interface Rule { id: string; quote: string; plain: string; about: "item" | "charge" | "vendor"; tables: string[]; status: "working" | "ask" | "ready" | "locked" | "failed"; sql: string; reason: string; round: number; events: Event[]; tests: Test[]; decided: string[]; assumed?: string; invented?: string[] }
export interface Row { subject: string; result: string; asked: Cell; offered: Cell }
export interface Told { key: string; text: string; ok: boolean; sent: string; note: string }
export interface Checks { rfx: string; reading: number | null; error: string | null; skipped: { quote: string; why: string }[]; rules: Rule[]; told: Record<string, Told> }
