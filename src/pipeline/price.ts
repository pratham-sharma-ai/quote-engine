import { fmt } from "@/engine/compute";
import type { Item, Line } from "./types";
import { norm } from "./words";

/** Turn the vendor's price into a price for one piece. Every sum is written down. */
export function pricePerPiece(line: Line, item: Item, rate: number | null, currency: string) {
  let price: number | null = line.price!;
  let problem = "";
  const steps = [fmt(price, line.currency)];

  if (line.per_qty > 1) {
    price = price / line.per_qty;
    steps.push(`÷ ${line.per_qty}`);
  }

  if (line.per_unit === "kg" && norm(item.unit) !== "kg") {
    if (item.weight_kg) {
      price = price * item.weight_kg;
      steps.push(`× ${item.weight_kg} kg`);
    } else {
      price = null;
      problem = `Priced per kg, but your list does not say what one ${item.unit} weighs.`;
    }
  } else if (line.per_unit === "other") {
    price = null;
    problem = `Priced “${line.per_words}”. We cannot turn that into a price per ${item.unit}.`;
  }

  if (rate == null) {
    price = null; // no exchange rate: ask, never guess
    steps.push(`× ${line.currency} rate`);
  } else if (rate !== 1 && price != null) {
    price = price * rate;
    steps.push(`× ${currency === "INR" ? "₹" : `${currency} `}${rate}`);
  }

  return { price, steps, problem };
}

/** Is this price strange next to a price we already know? */
export function oddPrice(price: number, known: number, what: string, currency: string) {
  const gap = Math.round((price / known - 1) * 100);
  if (Math.abs(gap) <= 15) return null;
  return `${Math.abs(gap)}% ${gap > 0 ? "above" : "below"} ${what} (${fmt(known, currency)}).`;
}
