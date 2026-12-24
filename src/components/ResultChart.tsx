"use client";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import { columnLabel, shortItem } from "@/lib/format";
import type { AnalystSql } from "@/lib/ai/schemas";

// Validated default categorical slots 1–2 (light surface). Text stays in text inks.
const SERIES = ["#257de0", "#f47230"];
const fmt = (n: number) => (Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : Math.abs(n) >= 1000 ? n.toLocaleString("en-IN", { maximumFractionDigits: 0 }) : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));

export function ResultChart(props: { chart: AnalystSql["chart"]; columns: string[]; rows: (string | number | null)[][] }) {
  // Measure our own width: auto-sizing wrappers read 0 inside freshly mounted grid columns.
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} className="w-full min-w-0">{width > 0 && <ChartBody {...props} width={width} />}</div>;
}

function ChartBody({ chart, columns, rows, width }: { chart: AnalystSql["chart"]; columns: string[]; rows: (string | number | null)[][]; width: number }) {
  if (!chart || rows.length < 2 || rows.length > 40) return null;
  const li = columns.indexOf(chart.label_col);
  const vis = chart.value_cols.map((c) => columns.indexOf(c)).filter((i) => i >= 0).slice(0, 2);
  if (li < 0 || !vis.length) return null;
  const data = rows.map((r) => Object.fromEntries([["label", shortItem(String(r[li] ?? ""))], ...vis.map((i) => [columns[i], typeof r[i] === "number" ? r[i] : Number(r[i]) || 0])]));
  if (data.every((d) => vis.every((i) => !d[columns[i]]))) return null;
  const height = Math.max(160, data.length * (vis.length > 1 ? 30 : 22) + 60);
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-700">{chart.title}</div>
      <BarChart width={width} height={height} data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barGap={2}>
            <CartesianGrid horizontal={false} stroke="#e2e8f0" />
            <XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 11, fill: "#334155" }} axisLine={false} tickLine={false} interval={0} />
            <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v, name) => [fmt(Number(v)), columnLabel(String(name))]} contentStyle={{ fontSize: 12, borderRadius: 6, border: "1px solid #e2e8f0" }} />
            {vis.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} formatter={(c) => <span className="text-slate-700">{columnLabel(String(c))}</span>} />}
            {vis.map((i, k) => <Bar key={columns[i]} dataKey={columns[i]} fill={SERIES[k]} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false} />)}
      </BarChart>
    </div>
  );
}
