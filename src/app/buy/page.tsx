"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Composer, Problem, form, link, post } from "@/engine/ui";

const SAMPLE = ["carton-list.xlsx", "vendor-list.xlsx", "buying-policy.txt"];
export default function Start() {
  const router = useRouter(), [past, setPast] = useState<{ id: string; title: string; items: number; at: string }[]>([]), [error, setError] = useState("");
  useEffect(() => { fetch("/api/rfx").then((r) => r.json()).then(setPast).catch(() => {}); }, []);
  const start = async (text: string, files: File[]) => { router.push(`/rfx/${(await post("/api/rfx", form(text, files))).id}`); };
  async function sample() {
    try {
      const files = await Promise.all(SAMPLE.map(async (n) => new File([await (await fetch(`/sample-company/${n}`)).blob()], n)));
      await start("I need cartons for both Howrah plants, April to June 2027. Rusk boxes got crushed in the rains last year.", files);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <main className="mx-auto max-w-2xl px-6 pb-20 pt-[16vh]">
      <h1 className="text-3xl font-semibold tracking-tight">What do you need to buy?</h1>
      <p className="mb-7 mt-2 text-lg text-slate-500">Say it in your own words. Add your item list, vendor list or policy if you have them.</p>
      <Composer label="What do you need to buy?" rows={3} placeholder="40 laptops for our designers, delivered to Pune by 15 February…" onSend={start} />
      {error && <div className="mt-3"><Problem>{error}</Problem></div>}
      <button onClick={sample} className={`mt-5 text-slate-500 ${link}`}>Or try a sample company buying cartons</button>
      {past.length > 0 && <section className="mt-14"><h2 className="mb-1 text-sm text-slate-500">Earlier</h2><ul className="divide-y divide-slate-200 border-y border-slate-200">{past.slice(0, 5).map((p) => <li key={p.id}><Link href={`/rfx/${p.id}`} className="flex justify-between gap-6 py-3 hover:bg-slate-50"><span className="truncate">{p.title}</span><span className="shrink-0 text-slate-500">{p.items} item{p.items === 1 ? "" : "s"}</span></Link></li>)}</ul></section>}
    </main>
  );
}
