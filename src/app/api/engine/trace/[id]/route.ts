import { NextResponse } from "next/server";
import { getTrace, source } from "@/pipeline/trace";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  // The last two pieces of code run again every time you answer a question, so they are not part of the saved run.
  return NextResponse.json({ steps: getTrace((await params).id), price: source("src/pipeline/price.ts", "pricePerPiece"), odd: source("src/pipeline/price.ts", "oddPrice") });
}
