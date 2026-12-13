"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calculator, History } from "lucide-react";
import { fetchLooseTracking, type LooseTrackingRow } from "@/app/pos/actions";
import { formatBaseQty, measureOf, normalizeUnit, parseNonNegative, toBase, unitLabel, type Unit } from "@/lib/inventory";
import type { LooseDraft } from "@/app/components/inventory/SellingOptionsEditor";

const money = (n: number) => {
  const v = Number(n) || 0;
  return `${v < 0 ? "−" : ""}₹${Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Weight / volume of a loose item's unit (never a count). */
const measureFor = (unit: Unit) => (measureOf(unit) === "VOLUME" ? "VOLUME" : "WEIGHT");

/** "200 g", or "2 × 200 g" for a fixed-price line sold twice. Returns show the quantity that came back. */
const rowQty = (r: LooseTrackingRow) => {
  const m = measureFor(normalizeUnit(r.unit) || "kg");
  if (r.kind === "SALE" && r.tier_qty_base && r.tier_qty_base > 0 && r.units_sold && r.units_sold !== 1) {
    return `${r.units_sold} × ${formatBaseQty(r.tier_qty_base, m)}`;
  }
  return formatBaseQty(Math.abs(Number(r.qty_base) || 0), m);
};

/**
 * Section 4 of the loose product form: live figures for this loose item from its real sales records
 * (opening stock, sold, remaining, cost deducted, revenue, gross profit), then each sale.
 * Sales are recorded by the database when a bill is saved, so nothing here changes stock.
 * A new product shows its opening quantity and zeros until it is billed.
 */
export default function LooseTrackingSection({ loose }: { loose: LooseDraft }) {
  const unit = loose.unit;
  const measure = measureFor(unit);
  const lu = unitLabel(unit);

  // Sales already recorded for a saved loose item.
  const [history, setHistory] = useState<{ rows: LooseTrackingRow[]; opening: number | null; error: string | null; forId: string } | null>(null);
  useEffect(() => {
    if (!loose.id) return;
    const id = loose.id;
    let cancelled = false;
    (async () => {
      let next: { rows: LooseTrackingRow[]; opening: number | null; error: string | null; forId: string };
      try {
        const res = await fetchLooseTracking({ stockItemId: id });
        next = { rows: res.rows, opening: res.opening ?? null, error: res.error || null, forId: id };
      } catch {
        next = { rows: [], opening: null, error: "Could not load this product's sales.", forId: id };
      }
      if (!cancelled) setHistory(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [loose.id]);

  const loaded = !loose.id || (history !== null && history.forId === loose.id);
  const rows = useMemo(() => (loose.id && history && history.forId === loose.id ? history.rows : []), [history, loose.id]);

  const figures = useMemo(() => {
    let sold = 0, revenue = 0, cost = 0, profit = 0, sales = 0;
    for (const r of rows) {
      if (r.reversed_at) continue; // cancelled bills gave their stock back
      sold += Number(r.qty_base) || 0; // returns are negative
      revenue += Number(r.revenue) || 0;
      cost += Number(r.cost_amount) || 0;
      profit += Number(r.gross_profit) || 0;
      if (r.kind === "SALE") sales += 1;
    }
    const newOpening = toBase(parseNonNegative(loose.opening) ?? 0, unit);
    const opening = loose.id ? (history && history.forId === loose.id ? history.opening : null) : newOpening;
    const remaining = loose.id ? Number(loose.stockBase) || 0 : newOpening;
    return { opening, sold: Math.max(0, sold), remaining, revenue: r2(revenue), cost: r2(cost), profit: r2(profit), sales };
  }, [rows, history, loose.id, loose.opening, loose.stockBase, unit]);

  const qty = (b: number | null) => (b === null ? "—" : Math.abs(b) < 1e-9 ? `0 ${lu}` : formatBaseQty(b, measure));
  const cards: { label: string; value: string; tone?: string }[] = [
    { label: "Opening Stock", value: qty(figures.opening) },
    { label: "Total Sold", value: qty(figures.sold) },
    { label: "Remaining Stock", value: qty(figures.remaining), tone: "text-[#0D47A1]" },
    { label: "Cost Deducted", value: money(figures.cost) },
    { label: "Revenue", value: money(figures.revenue) },
    { label: "Gross Profit", value: money(figures.profit), tone: figures.profit < 0 ? "text-rose-700" : figures.profit > 0 ? "text-emerald-700" : undefined },
  ];
  // Deliveries, recounts or damage also move stock, so say so when opening − sold isn't what's left.
  const otherChanges =
    Boolean(loose.id) && figures.opening !== null && Math.abs(figures.opening - figures.sold - figures.remaining) > 0.5;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-[#64B5F6]/30 bg-[#F7FAFF] px-3 py-2.5">
            <p className="text-[9px] font-black uppercase tracking-wider text-black/70">{c.label}</p>
            <p className={`mt-0.5 text-base font-black ${c.tone || "text-black"}`}>{loaded ? c.value : "…"}</p>
          </div>
        ))}
      </div>
      {otherChanges && (
        <p className="text-[10px] font-semibold text-black/65">
          Remaining stock also includes other stock changes (supplier deliveries, recounts, damage). See Stock Movements for those.
        </p>
      )}

      <div className="rounded-xl border border-black/10 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-black/10 px-3.5 py-2.5">
          <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-black">
            <History className="h-3.5 w-3.5 text-[#0D47A1]" /> Sales{loaded && rows.length ? ` (${figures.sales})` : ""}
          </p>
        </div>
        {!loose.id ? (
          <p className="px-3.5 py-3 text-[11px] font-semibold text-black/65">No sales yet. Each bill of this product will appear here.</p>
        ) : !loaded ? (
          <p className="px-3.5 py-3 text-[11px] font-semibold text-black/65">Loading…</p>
        ) : history?.error ? (
          <p className="px-3.5 py-3 text-[11px] font-semibold text-amber-800">{history.error}</p>
        ) : rows.length === 0 ? (
          <p className="px-3.5 py-3 text-[11px] font-semibold text-black/65">No sales yet. Each bill of this product will appear here.</p>
        ) : (
          <>
            <div className="max-h-64 overflow-auto">
              <table className="w-full min-w-[640px] text-left text-[11px]">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-black/10 text-[9px] font-black uppercase tracking-wider text-black">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Invoice</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Cost</th>
                    <th className="px-3 py-2 text-right">Profit</th>
                    <th className="px-3 py-2 text-right">Stock Left</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 100).map((r) => (
                    <tr key={r.id} className={`border-b border-black/5 last:border-0 ${r.reversed_at ? "text-black/50" : "text-black"}`}>
                      <td className="whitespace-nowrap px-3 py-1.5">{fmtDateTime(r.created_at)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 font-semibold">
                        {r.invoice_no || "—"}
                        {r.kind === "RETURN" && <span className="ml-1 rounded bg-blue-50 px-1 text-[9px] font-black uppercase text-blue-700">Return</span>}
                        {r.reversed_at && <span className="ml-1 rounded bg-slate-100 px-1 text-[9px] font-black uppercase text-slate-700">Cancelled</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right font-bold">{r.kind === "RETURN" ? "−" : ""}{rowQty(r)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold">{money(r.revenue)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{money(r.cost_amount)}</td>
                      <td className={`whitespace-nowrap px-3 py-1.5 text-right font-black ${r.reversed_at ? "" : r.gross_profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{money(r.gross_profit)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{r.stock_after === null ? "—" : formatBaseQty(Number(r.stock_after) || 0, measure)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 100 && <p className="px-3.5 py-2 text-[10px] font-semibold text-black/65">Showing the latest 100 of {rows.length}.</p>}
          </>
        )}
      </div>

      <p className="flex items-start gap-1.5 text-[10px] font-semibold text-black/65">
        <Calculator className="mt-px h-3 w-3 shrink-0" />
        Filled in automatically from billing: cost = quantity sold × cost price per {lu}, profit = price − cost. Cancelled bills put their stock back.
      </p>
    </div>
  );
}
