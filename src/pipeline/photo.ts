// The code between the AI calls for a photo. Each function here is shown on screen exactly as written.
import path from "node:path";
import sharp from "sharp";
import type { Item, Line, Match } from "./types";
import { numbers, sameWords, toNumber } from "./words";

/** Does the file have text we can search, or is it only a picture? */
export async function lookAtFile(file: string, text: string[]) {
  const isPicture = /\.(jpe?g|png|webp)$/i.test(file);
  const isPdf = /\.pdf$/i.test(file);

  // A scanned PDF has almost no text inside, so it is treated like a photo.
  const photo = isPicture || (isPdf && text.join("").length < 40);

  const size = isPicture ? await sharp(file).metadata() : null;
  return { photo, text, width: size?.width, height: size?.height };
}

const asWritten = (l: { price_words: string; per_qty: number }) =>
  `${l.price_words || "no price"}${l.per_qty > 1 ? ` per ${l.per_qty}` : ""}`;

/** Two AI models read the same photo. Do they agree on this line? */
export function compareReads(line: Line, second: Omit<Line, "id">[]) {
  // Find the same line in the second answer by its words.
  const other = second
    .map((x) => ({ x, alike: sameWords(x.label, line.label) }))
    .sort((a, b) => b.alike - a.alike)[0];

  line.first = asWritten(line);
  if (!other || other.alike < 0.6) {
    line.proof = { ok: false, text: "Only one AI saw this line.", at: null };
    return;
  }

  const b = other.x;
  line.second = asWritten(b);

  const same =
    b.price === line.price &&
    b.per_qty === line.per_qty &&
    b.per_unit === line.per_unit &&
    b.currency === line.currency;
  const doubt = line.doubt || b.doubt; // agreeing is not enough if one of them was unsure
  line.doubt = "";

  if (!same) line.proof = { ok: false, text: "The two answers differ.", at: null };
  else if (doubt) line.proof = { ok: false, text: `Not clear: ${doubt}`, at: null };
  else line.proof = { ok: true, text: "Two readers agree", at: null };
}

/** Cut the unclear price out of the photo and make it four times bigger. */
export async function cutOut(folder: string, file: string, line: Line) {
  const photo = sharp(path.join(folder, file));
  const { width: W = 0, height: H = 0 } = await photo.metadata();

  // The AI gave the place as 0 to 1000. Turn that into pixels and add some room.
  const [x1, y1, x2, y2] = line.box!.map((v, i) => (v / 1000) * (i % 2 ? H : W));
  const roomX = (x2 - x1) * 0.35;
  const roomY = (y2 - y1) * 0.35;
  const left = Math.max(0, Math.round(x1 - roomX));
  const top = Math.max(0, Math.round(y1 - roomY));
  const width = Math.max(8, Math.min(W - left, Math.round(x2 - x1 + 2 * roomX)));
  const height = Math.max(8, Math.min(H - top, Math.round(y2 - y1 + 2 * roomY)));

  const name = `${path.parse(file).name}-cut-${line.id}.png`;
  await photo.extract({ left, top, width, height }).resize({ width: width * 4 }).toFile(path.join(folder, name));
  return name;
}

/** The rule for trusting an unclear price. Anything less than full agreement goes to a person. */
export function decide(line: Line, look?: { price_words: string; sure: boolean; could_be: string[] }) {
  line.third = look?.price_words;
  const third = look ? toNumber(look.price_words) : null;

  if (look?.sure && line.first === line.second && third === line.price) {
    line.proof = { ok: true, text: "Three looks agree", at: null };
    return;
  }

  const seen = [line.first, line.second, look?.price_words, ...(look?.could_be ?? [])];
  const prices = seen.map((s) => toNumber(s ?? "")).filter((n): n is number => n != null);
  line.could_be = [...new Set(prices)].sort((a, b) => a - b).map((n) => n.toFixed(2));
  line.proof = { ok: false, text: `Still not clear. It could be ${line.could_be.join(" or ")}.`, at: null };
}

/** Every number in the vendor's name for the item must also be true of our item. */
export function checkNumbers(line: Line, match: Match, items: Item[]): Match {
  if (line.covers === "group" || match.codes.length !== 1) return match;

  const item = items.find((i) => i.code === match.codes[0])!;
  const facts = item.facts.map((f) => `${f.name} ${f.value}`).join(" ");
  const ours = new Set(numbers(`${item.name} ${facts}`));

  const wrong = numbers(line.label).filter((n) => !ours.has(n));
  if (!wrong.length) return match;
  return { ...match, sure: false, why: `They wrote ${wrong.join(", ")}. Your item does not say that.` };
}
