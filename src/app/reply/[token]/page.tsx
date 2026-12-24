import { notFound } from "next/navigation";
import { byToken } from "@/engine/store";
import { ReplyBox } from "./ReplyBox";
export const dynamic = "force-dynamic";
export const metadata = { title: "Request for quote" };

/** What a vendor sees. No login, no form to learn, and nothing internal: no past prices, limits or other vendors. */
export default async function Reply({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, hit = byToken(token);
  if (!hit) notFound();
  const { rfx } = hit.ev, sites = rfx.items.some((i) => i.group);
  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10 text-[15px] leading-relaxed">
      <p className="text-slate-500">Request for quote, for {hit.vendor.name}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{rfx.title}</h1>
      <p className="mt-2 text-slate-600">{rfx.scope}</p>
      {rfx.reply_by && <p className="mt-2 font-medium">Please reply by {new Date(`${rfx.reply_by}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>}
      <div className="my-7 rounded-xl bg-slate-50 p-5">
        <h2 className="text-lg font-semibold">Reply any way you like</h2>
        <p className="mb-4 text-slate-600">Type your prices, or add your Excel, PDF, Word file or a photo of your rate card. Add certificates too.</p>
        <ReplyBox token={token} />
        <a className="mt-3 inline-block text-slate-600 underline underline-offset-4" href={`/api/rfx/${hit.ev.id}/excel?token=${token}`}>Download the list as Excel</a>
      </div>
      <h2 className="mb-2 text-lg font-semibold">{rfx.items.length} items</h2>
      <table className="w-full"><tbody>{rfx.items.map((i) => <tr key={i.id} className="border-t border-slate-200 align-top"><td className="py-2.5 pr-4"><span className="font-medium">{i.name}</span><span className="block text-sm text-slate-500">{i.spec}</span></td>{sites && <td className="whitespace-nowrap py-2.5 pr-4 text-slate-500">{i.group}</td>}<td className="whitespace-nowrap py-2.5 text-right tabular-nums">{i.qty?.toLocaleString("en-IN") ?? "Tell us"} {i.unit}</td></tr>)}</tbody></table>
      {rfx.questions.length > 0 && <><h2 className="mb-2 mt-8 text-lg font-semibold">Questions</h2><ol className="list-decimal space-y-1.5 pl-5">{rfx.questions.map((q) => <li key={q.id}>{q.text}{q.must_pass && <span className="text-slate-500"> (required)</span>}</li>)}</ol></>}
      {rfx.terms.length > 0 && <><h2 className="mb-2 mt-8 text-lg font-semibold">Terms</h2><ul className="list-disc space-y-1.5 pl-5">{rfx.terms.map((t, i) => <li key={i}>{t.text}</li>)}</ul></>}
    </main>
  );
}
