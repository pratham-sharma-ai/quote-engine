"use client";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { QUESTION_RULES, QUESTIONNAIRE, SKU_BY_ID, SKUS, VENDOR_BY_ID, VENDORS } from "@/data/company-seed";
import { fileUrl, VENDOR_FILES } from "@/data/vendor-files";
import { exportComparison } from "@/lib/export";
import { BATCH_SAFE_FLAGS, FLAG_LABEL, ROOT_CAUSES } from "@/lib/kg";
import { asQuoted, lakh, money, pct, rate } from "@/lib/format";
import { buildMemo } from "@/lib/memo";
import { OPEN_STATUSES } from "@/lib/normalize";
import { useWorkspace } from "@/lib/store";
import type { NormalizedLine } from "@/lib/types";
import { AnalystChat } from "./AnalystChat";
import { MemoModal } from "./MemoModal";
import { Button, Drawer, cx } from "./ui";
import { NoQuotes } from "./Shell";
import { ProvenanceDrawer } from "./ProvenanceDrawer";

type Target = { sku_id: string; vendor_id: string };
type QTarget = { vendor_id: string; q_id: string };
type Panel = "why" | "check" | "others" | null;
const quiet = "text-sm text-slate-600 underline underline-offset-4 hover:text-slate-900";
const vendorName = (id: string) => VENDOR_BY_ID.get(id)?.short_name ?? id;
const isOpenLine = (l: NormalizedLine) => OPEN_STATUSES.includes(l.status);
const Dot = () => <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />;
const TOPIC: Record<string, string> = { Q1: "GST, PAN, pollution papers", Q2: "Food-safe ink certificate", Q3: "Lab test reports", Q4: "Monsoon-proof board", Q5: "Own die-cutter for trays", Q6: "On-time record", Q7: "Delivery in 48 hours", Q8: "Credit" };

export function Stage3Compare() {
  const { derived, approvals, analyst, extractions, award, approveAward } = useWorkspace();
  const [target, setTarget] = useState<Target | null>(null);
  const [qTarget, setQTarget] = useState<QTarget | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [memo, setMemo] = useState(false);
  const [quoted, setQuoted] = useState(false);
  const rec = derived.scenarios.find((s) => s.key === "capped_55_l1_qualified");
  const awarded = useMemo(() => new Map(rec?.allocations.map((a) => [a.sku_id, a.vendor_id]) ?? []), [rec]);
  if (!derived.extractedVendorIds.length || !rec) return <NoQuotes />;

  const open = derived.lines.filter(isOpenLine);
  const inAward = open.filter((l) => awarded.get(l.sku_id) === l.vendor_id);
  const others = open.filter((l) => awarded.get(l.sku_id) !== l.vendor_id);
  const qualityInAward = derived.qualityOpen.filter((q) => rec.vendor_shares[q.vendor_id]);
  const checks = inAward.length + qualityInAward.length;
  const cols = derived.summaries;
  const section = (label: string) => <tr><th colSpan={cols.length + 1} scope="colgroup" className="pb-1.5 pt-6 text-left text-sm font-semibold text-slate-900">{label}</th></tr>;

  return (
    <div className="flex h-[calc(100vh-110px)] min-h-[560px] flex-col">
      <header className="flex shrink-0 items-end justify-between gap-6 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Split the order across {Object.keys(rec.vendor_shares).length} vendors and save {money(rec.savings_vs_q4_inr)}</h1>
          <p className="mt-1 text-base text-slate-500">{money(rec.net_total_inr)} this quarter, {pct(rec.savings_vs_q4_pct, 1)} less than last quarter. <button onClick={() => setPanel("why")} className="underline underline-offset-4 hover:text-slate-900">Why?</button></p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {checks > 0 && <button onClick={() => setPanel("check")} className="flex h-11 items-center gap-2 rounded-lg bg-amber-50 px-4 text-base font-medium text-amber-900 hover:bg-amber-100"><Dot />{checks} to check</button>}
          <Button variant="primary" onClick={() => setMemo(true)}>{award ? "Award approved" : "Award"}</Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(340px,400px)] gap-6">
        <section aria-label="Comparison" className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-auto border-y border-slate-200">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_#1b1b1f]">
                <tr>
                  <th className="py-2.5 text-left font-normal text-slate-500">{quoted ? "As each vendor wrote it" : "₹ a box, delivered"}</th>
                  {cols.map((s) => <th key={s.vendor_id} className="w-[14.5%] px-2.5 text-right font-semibold text-slate-900">{vendorName(s.vendor_id)}</th>)}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100 font-medium"><td className="py-2">All 30 items</td>{cols.map((s) => <td key={s.vendor_id} className="tabular px-2.5 text-right">{lakh(s.full_basket_total_inr)}</td>)}</tr>
                <tr className="border-b border-slate-100 font-medium"><td className="py-2">Quality score</td>{cols.map((s) => <td key={s.vendor_id} className={cx("tabular px-2.5 text-right", !s.qualified && "text-red-700")}>{derived.ctx.vendors.get(s.vendor_id)!.quality_score}{!s.qualified && ", failed"}</td>)}</tr>

                {section("Prices")}
                {SKUS.map((s) => (
                  <tr key={s.sku_id} className="border-b border-slate-100">
                    <td className="py-1 pr-2 text-slate-700" title={s.product_name}>{s.product_name.split(" (")[0]}</td>
                    {cols.map(({ vendor_id, qualified }) => {
                      const l = derived.lines.find((x) => x.sku_id === s.sku_id && x.vendor_id === vendor_id);
                      if (!l) return <td key={vendor_id} />;
                      const pick = awarded.get(s.sku_id) === vendor_id;
                      const out = !qualified || l.status === "SPEC_DEVIATION" || l.status === "DISQUALIFIED";
                      const doubt = isOpenLine(l) && l.is_quoted && !out;
                      const why = out && l.is_quoted ? `, cannot win: ${!qualified ? "vendor failed the quality check" : l.status === "SPEC_DEVIATION" ? FLAG_LABEL.SPEC_DEVIATION.toLowerCase() : "ruled out by you"}` : "";
                      const label = `${s.product_name}, ${vendorName(vendor_id)}: ${l.is_quoted ? rate(l.effective_landed_inr) : "not quoted"}${pick ? ", our pick" : ""}${why}${doubt ? `, please check: ${l.flags.map((f) => FLAG_LABEL[f]).join(", ")}` : ""}`;
                      return (
                        <td key={vendor_id} className="p-px">
                          <button onClick={() => setTarget(l)} title={label} aria-label={label} className={cx("tabular flex w-full items-center justify-end gap-1.5 whitespace-nowrap rounded px-2.5 py-1.5 hover:bg-slate-100", pick && "bg-emerald-100 font-semibold text-emerald-950 hover:bg-emerald-200", out && "text-slate-400")}>
                            {doubt && <Dot />}{quoted ? <span className="text-[13px]">{asQuoted(l)}</span> : l.is_quoted ? rate(l.effective_landed_inr) : <span className="text-slate-400">Not quoted</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {section("Questionnaire answers")}
                {QUESTIONNAIRE.map((q) => (
                  <tr key={q.q_id} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 text-slate-700" title={q.question}>{TOPIC[q.q_id]}{q.is_knockout && <span className="block text-xs text-slate-400">Must pass</span>}</td>
                    {cols.map(({ vendor_id }) => {
                      const a = derived.quality[vendor_id]?.answers.find((x) => x.q_id === q.q_id);
                      const openQ = derived.qualityOpen.some((x) => x.vendor_id === vendor_id && x.q_id === q.q_id);
                      return <td key={vendor_id} className="p-px"><button onClick={() => setQTarget({ vendor_id, q_id: q.q_id })} className={cx("w-full rounded px-2.5 py-1.5 text-right text-[13px] leading-snug hover:bg-slate-100", a?.status === "not_met" ? "text-red-700" : "text-slate-700")}>{openQ && <><Dot />{" "}</>}{a?.answer ?? "Not read"}</button></td>;
                    })}
                  </tr>
                ))}

                {section("Attached documents")}
                <tr className="align-top"><td className="py-2 text-slate-700">Click to open</td>
                  {cols.map(({ vendor_id }) => {
                    const sent = VENDOR_FILES[vendor_id];
                    const files = [{ file: VENDOR_BY_ID.get(vendor_id)!.sample_file, label: "Quote" }, { file: sent.questionnaire, label: "Questionnaire" }, ...sent.docs.map((d) => ({ file: d.file, label: /ink/.test(d.file) ? "Ink certificate" : "Lab report" }))];
                    return <td key={vendor_id} className="px-2.5 py-2 text-right text-[13px]">{files.map((f) => { const concern = derived.quality[vendor_id]?.documents.find((d) => d.file === f.file)?.concern; return <a key={f.file} href={fileUrl(f.file)} title={concern ?? undefined} target="_blank" rel="noreferrer" className="block py-0.5 underline underline-offset-4">{concern && <><Dot />{" "}</>}{f.label}</a>; })}{!sent.docs.length && <span className="text-red-700">No certificates</span>}</td>;
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 pt-3 text-sm text-slate-500">
            <span className="flex items-center gap-4"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-200" />Our pick</span><span className="flex items-center gap-1.5"><Dot />Not sure</span><span className="text-slate-400">Grey cannot win</span></span>
            <span className="flex items-center gap-5"><button onClick={() => setQuoted((x) => !x)} className={quiet}>{quoted ? "Show comparable prices" : "Show as quoted"}</button>{others.length > 0 && <button onClick={() => setPanel("others")} className={quiet}>{others.length} other open points</button>}<button onClick={() => exportComparison(derived)} className={quiet}>Export to Excel</button></span>
          </footer>
        </section>
        <div className="min-h-0 border-l border-slate-200 pl-6"><AnalystChat /></div>
      </div>

      <Drawer open={panel === "why"} onClose={() => setPanel(null)} title="Why this split?"><Why /></Drawer>
      <Drawer open={panel === "check"} onClose={() => setPanel(null)} title={`${checks} to check`}>
        {qualityInAward.length ? <QualityDetail key={qualityInAward[0].q_id} t={qualityInAward[0]} /> : <CheckOneByOne lines={inAward} onDetails={setTarget} onDone={() => setPanel(null)} />}
      </Drawer>
      <Drawer open={panel === "others"} onClose={() => setPanel(null)} title="Open points on prices we did not pick" width="w-[720px]"><OtherPoints lines={others} onOpen={setTarget} /></Drawer>
      <Drawer open={!!qTarget} onClose={() => setQTarget(null)} title={qTarget ? VENDOR_BY_ID.get(qTarget.vendor_id)!.vendor_name : ""}>{qTarget && <QualityDetail t={qTarget} />}</Drawer>
      <ProvenanceDrawer target={target} onClose={() => setTarget(null)} />
      <MemoModal open={memo} onClose={() => setMemo(false)} build={() => buildMemo(derived, approvals, analyst, extractions)} blocked={checks} approvedAt={award?.at} onApprove={() => approveAward(rec.net_total_inr)} />
    </div>
  );
}

const STATUS_WORD = { met: "Meets our rule", partly: "Partly meets our rule", not_met: "Does not meet our rule", unsure: "We are not sure" } as const;

/** One questionnaire answer: what they said, what we checked it against, and the buyer's call if it is unsettled. */
function QualityDetail({ t }: { t: QTarget }) {
  const { derived, qualityDecisions, decideQuality } = useWorkspace();
  const q = QUESTIONNAIRE.find((x) => x.q_id === t.q_id)!;
  const a = derived.quality[t.vendor_id]?.answers.find((x) => x.q_id === t.q_id);
  const decision = qualityDecisions[`${t.vendor_id}:${t.q_id}`];
  if (!a) return <p>Not read yet.</p>;
  return (
    <div className="space-y-7 text-base text-slate-900">
      <div><h3 className="text-xl font-semibold leading-snug tracking-tight">{q.question}</h3><p className="mt-1 text-slate-500">{VENDOR_BY_ID.get(t.vendor_id)!.vendor_name}{q.is_knockout && " · must pass to win anything"}</p></div>
      <div><h4 className="text-sm text-slate-500">What we found</h4><p className="mt-1">“{a.source_excerpt}”</p><a href={fileUrl(a.source_file)} target="_blank" rel="noreferrer" className={cx("mt-1 inline-block", quiet)}>Open {a.source_file}</a></div>
      <div><h4 className="text-sm text-slate-500">Our rule</h4><p className="mt-1">{QUESTION_RULES[t.q_id]}</p></div>
      <div className={cx("rounded-xl px-5 py-4", a.status === "met" ? "bg-emerald-50" : a.status === "not_met" ? "bg-red-50" : "bg-amber-50")}><b>{STATUS_WORD[a.status]}.</b> {a.reason}</div>
      {decision ? <p className="text-slate-600">You {decision === "accept" ? "accepted" : "rejected"} this. <button onClick={() => decideQuality(t.vendor_id, t.q_id, decision === "accept" ? "reject" : "accept")} className="underline underline-offset-4">{decision === "accept" ? "Reject instead" : "Accept instead"}</button></p>
        : a.status === "unsure" && <div><div className="flex gap-3"><Button variant="primary" onClick={() => decideQuality(t.vendor_id, t.q_id, "accept")}>Accept</Button><Button onClick={() => decideQuality(t.vendor_id, t.q_id, "reject")}>Reject</Button></div><p className="mt-3 text-sm text-slate-500">Accept if the vendor has agreed to renew it in time. If you reject, {vendorName(t.vendor_id)} is out and the split is worked out again.</p></div>}
    </div>
  );
}

function Why() {
  const { derived } = useWorkspace();
  const rec = derived.scenarios.find((s) => s.key === "capped_55_l1_qualified")!;
  const names: Record<string, string> = { q4_baseline: "Last quarter", best_single_qualified: "Everything to one vendor", uncapped_l1_qualified: "Cheapest on every item, no limit", capped_55_l1_qualified: "Our pick" };
  const shares = VENDORS.filter((v) => rec.vendor_shares[v.vendor_id]).sort((a, b) => rec.vendor_shares[b.vendor_id] - rec.vendor_shares[a.vendor_id]);
  return (
    <div className="space-y-8 text-base text-slate-700">
      <ol className="list-decimal space-y-2 pl-5">
        <li>Only vendors that passed the quality check can win.</li>
        <li>Each item goes to the cheapest of them.</li>
        <li>No vendor gets more than 55% of the money, so we never depend on one.</li>
      </ol>
      <div className="space-y-3">
        {shares.map((v) => (
          <div key={v.vendor_id} className="grid grid-cols-[90px_1fr_48px] items-center gap-3 text-sm">
            <span>{v.short_name}</span>
            <span className="h-2.5 rounded-sm bg-slate-100"><span className="block h-full rounded-sm bg-emerald-600" style={{ width: `${rec.vendor_shares[v.vendor_id] * 100}%` }} /></span>
            <span className="tabular text-right">{(rec.vendor_shares[v.vendor_id] * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-slate-500"><th className="py-2 text-left font-normal">Other ways to do it</th><th className="text-right font-normal">Cost</th><th className="text-right font-normal">Saving</th></tr></thead>
        <tbody>
          {derived.scenarios.map((s) => (
            <tr key={s.key} className={cx("border-t border-slate-200", s.key === rec.key && "font-semibold text-slate-900")}>
              <td className="py-2.5">{names[s.key]}</td><td className="tabular text-right">{lakh(s.net_total_inr)}</td><td className="tabular text-right">{s.key === "q4_baseline" ? "—" : pct(s.savings_vs_q4_pct, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-slate-500">If a vendor skipped an item, or offered weaker board, its total uses the highest rival price for that item. A partial quote can&apos;t look cheap.{rec.rebate_inr > 0 && ` The cost already includes a ${lakh(rec.rebate_inr)} volume discount.`}</p>
    </div>
  );
}

const cause = (l: NormalizedLine) => ROOT_CAUSES.find((c) => l.flags.includes(c.flag)) ?? ROOT_CAUSES[ROOT_CAUSES.length - 1];
const written = (l: NormalizedLine) => (l.raw_quoted_value == null ? l.raw_uom.replaceAll("_", " ") : `${l.raw_currency === "USD" ? "$" : "₹"}${l.raw_quoted_value} ${l.raw_uom.replace(/^usd_/, "").replaceAll("_", " ")}`);

function CheckOneByOne({ lines, onDetails, onDone }: { lines: NormalizedLine[]; onDetails: (t: Target) => void; onDone: () => void }) {
  const { act } = useWorkspace();
  const [i, setI] = useState(0);
  if (!lines.length) return <div className="space-y-6"><p className="text-lg text-slate-900">All checked. Thank you.</p><Button variant="primary" onClick={onDone}>Back to the prices</Button></div>;
  const l = lines[i % lines.length];
  return (
    <div>
      <div className="text-sm text-slate-500">{lines.length} left</div>
      <h3 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{SKU_BY_ID.get(l.sku_id)?.product_name}</h3>
      <div className="text-base text-slate-500">{VENDOR_BY_ID.get(l.vendor_id)?.vendor_name}</div>
      <dl className="mt-8 space-y-6 text-base">
        <div><dt className="text-sm text-slate-500">They wrote</dt><dd className="mt-1 text-slate-900">“{l.source_excerpt}”</dd></div>
        <div><dt className="text-sm text-slate-500">We made it</dt><dd className="mt-1 text-slate-900"><b className="tabular">{rate(l.effective_landed_inr)}</b> a box, delivered</dd></div>
        <div><dt className="text-sm text-slate-500">Why we are asking</dt><dd className="mt-1 space-y-1 text-slate-900">{l.flags.map((f) => { const c = ROOT_CAUSES.find((x) => x.flag === f); return <p key={f}>{FLAG_LABEL[f]}. <span className="text-slate-500">{c?.why}</span></p>; })}</dd></div>
      </dl>
      <div className="mt-10 flex items-center gap-3">
        <Button variant="primary" onClick={() => act([l], "APPROVE", "Buyer checked this price against the vendor's words")}>Looks right</Button>
        <Button onClick={() => onDetails(l)}>Change it</Button>
        {lines.length > 1 && <Button variant="ghost" onClick={() => setI((i + 1) % lines.length)}>Skip</Button>}
      </div>
    </div>
  );
}

function OtherPoints({ lines, onOpen }: { lines: NormalizedLine[]; onOpen: (t: Target) => void }) {
  const { act } = useWorkspace();
  const [expanded, setExpanded] = useState<string | null>(null);
  const groups = ROOT_CAUSES.map((c) => ({ c, lines: lines.filter((l) => cause(l).flag === c.flag) })).filter((g) => g.lines.length);
  return (
    <div>
      <p className="mb-4 text-base text-slate-600">None of these prices are in the recommended split. If a vendor corrects one, the split can change.</p>
      {groups.map(({ c, lines }) => {
        const isOpen = expanded === c.flag;
        const safe = c.batchSafe && lines.every((l) => l.flags.every((f) => BATCH_SAFE_FLAGS.has(f)));
        return (
          <div key={c.flag} className="border-t border-slate-200 py-4">
            <div className="flex items-center gap-4">
              <button onClick={() => setExpanded(isOpen ? null : c.flag)} aria-expanded={isOpen} className="flex flex-1 items-center gap-3 text-left">
                {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                <span><span className="block text-base font-medium text-slate-900">{c.title} ({lines.length})</span><span className="block text-sm text-slate-500">{c.why}</span></span>
              </button>
              {safe && <Button size="sm" onClick={() => act(lines, "APPROVE", `Group approval: ${c.title}`)}>Approve all</Button>}
            </div>
            {isOpen && (
              <ul className="mt-3 pl-7">
                {lines.map((l) => (
                  <li key={`${l.vendor_id}${l.sku_id}`}>
                    <button onClick={() => onOpen(l)} className="grid w-full grid-cols-[1fr_80px_150px_80px] gap-3 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
                      <span className="text-slate-900">{SKU_BY_ID.get(l.sku_id)?.product_name}</span><span className="text-slate-500">{vendorName(l.vendor_id)}</span><span className="tabular text-right text-slate-500">{written(l)}</span><span className="tabular text-right">{rate(l.effective_landed_inr)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

