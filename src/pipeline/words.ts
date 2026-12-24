// Plain text helpers. No AI.
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, hundred: 100, lakh: 1e5, lac: 1e5, lakhs: 1e5, lacs: 1e5, l: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, million: 1e6, mn: 1e6 };
const joinThousands = (s: string) => s.replace(/(\d),(?=(?:\d{2},)*\d{3}(?!\d))/g, "$1");
/** Lower case, punctuation gone, numbers kept whole: "Rs.1,742/-" becomes "rs 1742". */
export const norm = (s: string) => joinThousands(s.toLowerCase()).replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])\.?(\d)/g, "$1 $2").replace(/[^a-z0-9.]+/g, " ").replace(/(?<!\d)\.|\.(?!\d)/g, " ").replace(/(\d+\.\d*?)0+(?=\s|$)/g, "$1").replace(/\.(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
export const numbers = (s: string) => (norm(s).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
/** The number in the vendor's own words: "1.62 lakh" is 162000. */
export function toNumber(words: string): number | null {
  const m = joinThousands(words.toLowerCase()).match(/(\d+(?:\.\d+)?)\s*(k|thousand|hundred|lakhs?|lacs?|crores?|cr|million|mn|l)?\b/);
  return m ? +(Number(m[1]) * (m[2] ? SCALE[m[2]] : 1)).toFixed(4) : null;
}
const has = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `);
export const hasAll = (hay: string, words: string) => { const h = new Set(hay.split(" ")); return words.split(" ").every((w) => h.has(w)); };
/** Which line of the file holds these exact words? */
export function locate(lines: string[], quote: string): number | null {
  const q = norm(quote); if (!q) return null;
  const n = lines.map(norm);
  let i = n.findIndex((l) => has(l, q)); if (i >= 0) return i;
  for (i = 0; i < n.length; i++) for (let k = 1; k <= 3; k++) if (has(n.slice(i, i + k + 1).join(" "), q)) return i; // broken over lines
  i = n.findIndex((l) => hasAll(l, q)); // cells left out in the middle of a table row
  return i >= 0 ? i : null;
}
export const sameWords = (a: string, b: string) => { const A = new Set(norm(a).split(" ")), B = new Set(norm(b).split(" ")); let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.max(1, Math.min(A.size, B.size)); };
