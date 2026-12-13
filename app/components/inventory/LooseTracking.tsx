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
 * Section 4 of the loose product form. Explains how each loose sale is costed, works the rule through
 * with the numbers typed above, and (for a saved product) lists the sales already recorded for it.
 * The recording itself happens in the database when a bill is saved, so nothing here changes stock.
 */
export default function LooseTrackingSection({ loose }: { loose: LooseDraft }) {
  const unit = loose.unit;
  const measure = measureFor(unit);
  const lu = unitLabel(unit);

  // Worked example from the form's own numbers: the smallest priced quantity (or 1 unit) sold once.
  const example = useMemo(() => {
    const stockBase = loose.id ? Number(loose.stockBase) || 0 : toBase(parseNonNegative(loose.opening) ?? 0, unit);
    const cost = parseNonNegative(loose.cost) ?? 0;
    const priced = Object.entries(loose.fixedPrices)
      .map(([q, p]) => ({ qty: Number(q), price: parseNonNegative(p) }))
      .filter((t) => t.qty > 0 && t.price !== null && t.price > 0)
      .sort((a, b) => a.qty - b.qty);
    const sold = priced[0]?.qty ?? toBase(1, unit);
    const price = priced[0]?.price ?? null;
    const costDeducted = r2((sold / toBase(1, unit)) * cost);
    return {
      stockBase,
      cost,
      sold,
      price,
      costDeducted,
      left: Math.max(0, stockBase - sold),
      profit: price !== null ? r2(price - costDeducted) : null,
      ready: stockBase > 0 && cost > 0 && sold <= stockBase,
    };
  }, [loose.id, loose.stockBase, loose.opening, loose.cost, loose.fixedPrices, unit]);

  // Sales already recorded for a saved loose item.
  const [history, setHistory] = useState<{ rows: LooseTrackingRow[]; error: string | null; forId: string } | null>(null);
  useEffect(() => {
    if (!loose.id) return;
    const id = loose.id;
    let cancelled = false;
    (async () => {
      let next: { rows: LooseTrackingRow[]; error: string | null; forId: string };
      try {
        const res = await fetchLooseTracking({ stockItemId: id });
        next = { rows: res.rows, error: res.error || null, forId: id };
      } catch {
        next = { rows: [], error: "Could not load this product's sales.", forId: id };
      }
      if (!cancelled) setHistory(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [loose.id]);

  const rows = useMemo(() => (history && history.forId === loose.id ? history.rows : []), [history, loose.id]);
  const totals = useMemo(() => {
    let sold = 0, revenue = 0, cost = 0, profit = 0;
    for (const r of rows) {
      if (r.reversed_at) continue;
      sold += Number(r.qty_base) || 0;
      revenue += Number(r.revenue) || 0;
      cost += Number(r.cost_amount) || 0;
      profit += Number(r.gross_profit) || 0;
    }
    return { sold, revenue: r2(revenue), cost: r2(cost), profit: r2(profit) };
  }, [rows]);

  return (
    <div className="space-y-3">
      <ul className="space-y-1.5 rounded-xl border border-black/5 bg-[#F7FAFF] px-3.5 py-3 text-[11px] font-semibold leading-snug text-black">
        <li>• When a bill with this product is completed, the quantity sold comes off the stock automatically.</li>
        <li>• Cost of the sale = quantity sold × the cost price per {lu} above. Gross profit = selling price − that cost.</li>
        <li>• Each sale is saved with the cost price used at that time, so changing the cost later doesn&apos;t change past sales.</li>
        <li>• Cancelling a bill puts its stock back. Nothing has to be entered by hand.</li>
      </ul>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#64B5F6]/40 bg-[#EAF3FF] px-3.5 py-3">
        <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-[#0D47A1]" />
        {example.ready ? (
          <p className="text-[11px] font-semibold leading-snug text-[#0A3780]">
            With your numbers: stock {formatBaseQty(example.stockBase, measure)}, cost {money(example.cost)} / {lu}. Selling{" "}
            <b>{formatBaseQty(example.sold, measure)}</b> deducts <b>{money(example.costDeducted)}</b> cost and leaves{" "}
            <b>{formatBaseQty(example.left, measure)}</b>
            {example.profit !== null && example.price !== null ? (
              <>
                . At {money(example.price)} the gross profit is <b>{money(example.profit)}</b>.
              </>
            ) : (
              "."
            )}
          </p>
        ) : (
          <p className="text-[11px] font-semibold leading-snug text-[#0A3780]">
            Example: opening stock 10 kg, cost ₹50 / kg. Selling 2 kg deducts ₹100 cost and leaves 8 kg. If the 2 kg sells for
            ₹125, the gross profit is ₹25. Enter the {loose.id ? "cost price" : "opening quantity and cost price"} to see it with your numbers.
          </p>
        )}
      </div>

      {loose.id && (
        <div className="rounded-xl border border-black/10 bg-white">
          <div className="flex items-center gap-2 border-b border-black/10 px-3.5 py-2.5">
            <History className="h-3.5 w-3.5 text-[#0D47A1]" />
            <p className="text-[10px] font-black uppercase tracking-wider text-black">Sales recorded for this product</p>
          </div>
          {history === null || history.forId !== loose.id ? (
            <p className="px-3.5 py-3 text-[11px] font-semibold text-black/65">Loading…</p>
          ) : history.error ? (
            <p className="px-3.5 py-3 text-[11px] font-semibold text-amber-800">{history.error}</p>
          ) : rows.length === 0 ? (
            <p className="px-3.5 py-3 text-[11px] font-semibold text-black/65">No sales yet. They appear here once it is billed.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 px-3.5 py-3 sm:grid-cols-4">
                {[
                  ["Sold", formatBaseQty(Math.max(0, totals.sold), measure)],
                  ["Revenue", money(totals.revenue)],
                  ["Cost Deducted", money(totals.cost)],
                  ["Gross Profit", money(totals.profit)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-[#F7FAFF] px-2.5 py-2">
                    <p className="text-[9px] font-black uppercase tracking-wider text-black/70">{k}</p>
                    <p className="text-xs font-black text-black">{v}</p>
                  </div>
                ))}
              </div>
              <div className="max-h-56 overflow-auto border-t border-black/5">
                <table className="w-full min-w-[560px] text-left text-[11px]">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-black/10 text-[9px] font-black uppercase tracking-wider text-black">
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Revenue</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Profit</th>
                      <th className="px-3 py-2 text-right">Stock Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 50).map((r) => (
                      <tr key={r.id} className={`border-b border-black/5 last:border-0 ${r.reversed_at ? "text-black/50" : "text-black"}`}>
                        <td className="whitespace-nowrap px-3 py-1.5">{fmtDateTime(r.created_at)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 font-semibold">
                          {r.invoice_no || "—"}
                          {r.kind === "RETURN" && <span className="ml-1 rounded bg-blue-50 px-1 text-[9px] font-black uppercase text-blue-700">Return</span>}
                          {r.reversed_at && <span className="ml-1 rounded bg-slate-100 px-1 text-[9px] font-black uppercase text-slate-700">Cancelled</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right font-bold">{r.kind === "RETURN" ? "−" : ""}{rowQty(r)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">{money(r.revenue)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">{money(r.cost_amount)}</td>
                        <td className={`whitespace-nowrap px-3 py-1.5 text-right font-black ${r.reversed_at ? "" : r.gross_profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{money(r.gross_profit)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right">{r.stock_after === null ? "—" : formatBaseQty(Number(r.stock_after) || 0, measure)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > 50 && <p className="px-3.5 py-2 text-[10px] font-semibold text-black/65">Showing the latest 50 of {rows.length}.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
