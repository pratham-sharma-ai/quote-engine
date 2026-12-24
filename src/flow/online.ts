// The online copy: a finished run anyone can open. The AI runs on a laptop, so reading files and typed questions are off there.
export const ONLINE = process.env.NEXT_PUBLIC_ONLINE === "1";
export const VIDEO = "https://www.loom.com/share/5b94cd0dcbe2496f83a7ca77dd0a2265";
/** What a visitor did, in order. Their browser keeps it and sends it along, so nothing is stored online. */
export interface Act { do: string; id?: string; key?: string; value?: string; text?: string; settings?: Record<string, number> }
