"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Download, IndianRupee, RefreshCw, Scale, Search, TrendingUp, Wallet, X } from "lucide-react";
import DateParts from "@/app/components/DateParts";
import { fetchLooseTracking, type LooseTrackingRow } from "@/app/pos/actions";
import { formatBaseQty, measureOf, normalizeUnit, unitLabel, type Unit } from "@/lib/inventory";

type Range = "today" | "week" | "month" | "custom";

/** Product code shown in the Product ID column, keyed by the product's database id. */
export type TrackingProductRef = { id: string; name: string; code?: string };

// Dates are picked in the shop's own (browser) calendar; the server turns them into IST day bounds.
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const rangeDates = (range: Range, from: string, to: string): { from: string | null; to: string | null } => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "today") return { from: ymd(today), to: ymd(today) };
  if (range === "week") {
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return { from: ymd(monday), to: ymd(today) };
  }
  if (range === "month") return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(today) };
  return { from: from || null, to: to || null };
};

const money = (n: number) => {
  const v = Number(n) || 0;
  return `${v < 0 ? "−" : ""}₹${Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });

const unitOf = (r: LooseTrackingRow): Unit => normalizeUnit(r.unit) || "kg";
const measureFor = (r: LooseTrackingRow) => {
  const m = measureOf(unitOf(r));
  return m === "COUNT" ? "WEIGHT" : m;
};

/** "200 g", or "2 × 200 g" for a fixed-price line sold twice. Returns show the quantity that came back. */
const qtyText = (r: LooseTrackingRow) => {
  const base = Math.abs(Number(r.qty_base) || 0);
  if (r.kind === "SALE" && r.tier_qty_base && r.tier_qty_base > 0 && r.units_sold && r.units_sold !== 1) {
    return `${r.units_sold} × ${formatBaseQty(r.tier_qty_base, measureFor(r))}`;
  }
  return formatBaseQty(base, measureFor(r));
};

/** "₹15.00 / 200 g" for fixed prices, "₹70.00 / kg" for weighed ones. */
const priceText = (r: LooseTrackingRow) => {
  if (r.unit_price === null || r.unit_price === undefined) return "—";
  if (r.tier_qty_base && r.tier_qty_base > 0) return `${money(r.unit_price)} / ${formatBaseQty(r.tier_qty_base, measureFor(r))}`;
  return `${money(r.unit_price)} / ${unitLabel(unitOf(r))}`;
};

const stockText = (r: LooseTrackingRow) => (r.stock_after === null ? "—" : formatBaseQty(Number(r.stock_after) || 0, measureFor(r)));

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function LooseTracking({ products = [] }: { products?: TrackingProductRef[] }) {
  const [rows, setRows] = useState<LooseTrackingRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<Range>("today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [productFilter, setProductFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<LooseTrackingRow | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");

  const dates = useMemo(() => rangeDates(range, from, to), [range, from, to]);
  const waitingForDates = range === "custom" && (!from || !to);
  const loadKey = `${dates.from}|${dates.to}|${refreshCount}`;
  const loading = !waitingForDates && loadedKey !== loadKey;

  // Loads the rows for the chosen dates (and again when Refresh is pressed).
  useEffect(() => {
    if (waitingForDates) return;
    let cancelled = false;
    (async () => {
      let next: { rows: LooseTrackingRow[]; error: string | null };
      try {
        const res = await fetchLooseTracking(dates);
        next = { rows: res.rows, error: res.error || null };
      } catch {
        next = { rows: [], error: "Could not load loose sales. Check the connection and try again." };
      }
      if (cancelled) return;
      setRows(next.rows);
      setError(next.error);
      setLoadedKey(loadKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [dates, loadKey, waitingForDates]);

  const codeOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of products) if (p.code) m.set(p.id, p.code);
    return m;
  }, [products]);

  // Products that have loose sales in this range, for the product filter.
  const productOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) if (r.product_id) m.set(r.product_id, r.product_name || "Product");
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (productFilter !== "ALL" && r.product_id !== productFilter) return false;
      if (!q) return true;
      return (
        (r.product_name || "").toLowerCase().includes(q) ||
        (r.invoice_no || "").toLowerCase().includes(q) ||
        (codeOf.get(r.product_id || "") || "").toLowerCase().includes(q)
      );
    });
  }, [rows, productFilter, search, codeOf]);

  // Cancelled bills are listed but left out of the totals; returns count against them.
  const totals = useMemo(() => {
    let revenue = 0, cost = 0, profit = 0, sales = 0;
    for (const r of visible) {
      if (r.reversed_at) continue;
      revenue += Number(r.revenue) || 0;
      cost += Number(r.cost_amount) || 0;
      profit += Number(r.gross_profit) || 0;
      if (r.kind === "SALE") sales += 1;
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { revenue: r2(revenue), cost: r2(cost), profit: r2(profit), sales };
  }, [visible]);

  const exportCsv = () => {
    const header = ["Date & Time", "Product Name", "Product ID", "Invoice No", "Type", "Qty Sold", "Unit", "Selling Price", "Cost Deducted", "Revenue", "Gross Profit", "Remaining Stock", "Status"];
    const body = visible.map((r) => [
      fmtDateTime(r.created_at),
      r.product_name,
      codeOf.get(r.product_id || "") || "",
      r.invoice_no,
      r.kind === "RETURN" ? "Return" : "Sale",
      qtyText(r),
      unitLabel(unitOf(r)),
      priceText(r),
      r.cost_amount,
      r.revenue,
      r.gross_profit,
      stockText(r),
      r.reversed_at ? "Bill cancelled" : "",
    ]);
    const csv = [header, ...body].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `loose-sales-${dates.from || "all"}-to-${dates.to || "today"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cards = [
    { label: "Loose Sales", value: String(totals.sales), Icon: Scale },
    { label: "Revenue", value: money(totals.revenue), Icon: IndianRupee },
    { label: "Cost Deducted", value: money(totals.cost), Icon: Wallet },
    { label: "Gross Profit", value: money(totals.profit), Icon: TrendingUp },
  ];

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div>
        <h2 className="text-[28px] font-black tracking-tight text-black">Loose Product Tracking</h2>
        <p className="mt-1 text-xs font-semibold text-black/70">
          Every loose sale from billing: how much was sold, its cost from the product&apos;s cost price, the profit, and the stock left.
        </p>
      </div>

      {/* FILTERS */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
          {([["today", "Today"], ["week", "This Week"], ["month", "This Month"]] as [Range, string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setRange(k)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${range === k ? "bg-[#0D47A1] text-white shadow-sm" : "text-black hover:bg-white"}`}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => setRange("custom")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${range === "custom" ? "bg-[#0D47A1] text-white shadow-sm" : "text-black hover:bg-white"}`}
          >
            <Calendar size={13} /> Custom Range
          </button>
          {range === "custom" && (
            <span className="flex items-center gap-1.5 px-1">
              <DateParts value={from} onChange={(v: string) => setFrom(v)} />
              <span className="text-xs text-gray-500">to</span>
              <DateParts value={to} onChange={(v: string) => setTo(v)} />
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by product"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#64B5F6] cursor-pointer"
          >
            <option value="ALL">All Products</option>
            {productOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <button
            onClick={() => setRefreshCount((n) => n + 1)}
            disabled={loading}
            title="Refresh"
            className="rounded-lg border border-gray-200 bg-white p-2 text-black hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
          <button
            onClick={exportCsv}
            disabled={visible.length === 0}
            className="flex items-center gap-1.5 rounded-lg bg-[#0D47A1] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:brightness-95 disabled:opacity-50 cursor-pointer"
          >
            <Download size={14} /> CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">{error}</div>
      )}

      {/* TOTALS */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-4 shadow-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#64B5F6]/30 bg-[#EAF3FF] text-[#0D47A1]">
              <c.Icon size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-800">{c.label}</p>
              <p className="truncate text-lg font-black text-black">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* TABLE */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-gray-50/60 px-4 py-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-black">Loose Sales ({visible.length})</h3>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product or invoice no..."
              className="w-64 max-w-full rounded-lg border border-gray-200 bg-white py-2 pl-8 pr-3 text-xs font-semibold outline-none focus:border-[#64B5F6]"
            />
          </div>
        </div>

        <div className="max-h-[36rem] overflow-auto">
          <table className="w-full min-w-[1100px] text-left text-xs">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-gray-200 text-[10px] font-bold uppercase tracking-wider text-black">
                <th className="px-3 py-3">Date / Time</th>
                <th className="px-3 py-3">Product Name</th>
                <th className="px-3 py-3">Product ID</th>
                <th className="px-3 py-3">Invoice No</th>
                <th className="px-3 py-3 text-right">Qty Sold</th>
                <th className="px-3 py-3">Unit</th>
                <th className="px-3 py-3 text-right">Selling Price</th>
                <th className="px-3 py-3 text-right">Cost Deducted</th>
                <th className="px-3 py-3 text-right">Revenue</th>
                <th className="px-3 py-3 text-right">Gross Profit</th>
                <th className="px-3 py-3 text-right">Remaining Stock</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setDetail(r)}
                  className={`border-b border-gray-100 last:border-0 hover:bg-[#EAF3FF]/50 cursor-pointer ${r.reversed_at ? "text-gray-500" : "text-black"}`}
                  title="View details"
                >
                  <td className="whitespace-nowrap px-3 py-3 font-medium">{fmtDateTime(r.created_at)}</td>
                  <td className="px-3 py-3 font-bold">
                    {r.product_name || "—"}
                    {r.kind === "RETURN" && <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-black uppercase text-blue-700">Return</span>}
                    {r.reversed_at && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-700">Bill cancelled</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px]">{codeOf.get(r.product_id || "") || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold">{r.invoice_no || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-bold">{r.kind === "RETURN" ? "−" : ""}{qtyText(r)}</td>
                  <td className="px-3 py-3">{unitLabel(unitOf(r))}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">{priceText(r)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">{money(r.cost_amount)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-bold">{money(r.revenue)}</td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-black ${r.reversed_at ? "" : r.gross_profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{money(r.gross_profit)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold">{stockText(r)}</td>
                </tr>
              ))}
              {!loading && visible.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-12 text-center text-xs font-semibold text-black/65">
                    {waitingForDates ? "Pick a start and end date." : loading ? "Loading…" : "No loose sales in this period."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detail && <TrackingDetail row={detail} code={codeOf.get(detail.product_id || "")} onClose={() => setDetail(null)} />}
    </div>
  );
}

function TrackingDetail({ row, code, onClose }: { row: LooseTrackingRow; code?: string; onClose: () => void }) {
  const u = unitOf(row);
  const fields: [string, string][] = [
    ["Date / Time", fmtDateTime(row.created_at)],
    ["Product", row.product_name || "—"],
    ["Product ID", code || "—"],
    ["Invoice No", row.invoice_no || "—"],
    ["Type", row.kind === "RETURN" ? "Customer return" : "Sale"],
    ["Pricing", row.pricing_mode === "FIXED" ? "Fixed quantity price" : "Price per " + unitLabel(u)],
    ["Quantity", (row.kind === "RETURN" ? "−" : "") + qtyText(row)],
    ["Selling Price", priceText(row)],
    ["Cost Price (at time of sale)", `${money(row.cost_per_unit)} / ${unitLabel(u)}`],
    ["Cost Deducted", money(row.cost_amount)],
    ["Revenue", money(row.revenue)],
    ["Gross Profit", money(row.gross_profit)],
    ["Stock Left After", stockText(row)],
    ["Billed By", row.actor || "—"],
  ];
  if (row.reversed_at) {
    fields.push(["Cancelled", `${fmtDateTime(row.reversed_at)}${row.reversed_by ? ` by ${row.reversed_by}` : ""}`]);
    if (row.reverse_reason) fields.push(["Reason", row.reverse_reason]);
  }
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Loose sale details">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h3 className="text-sm font-black uppercase tracking-wider text-black">Loose Sale Details</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-black hover:bg-gray-100 cursor-pointer">
            <X size={16} />
          </button>
        </div>
        {row.reversed_at && (
          <p className="mx-5 mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700">
            This bill was cancelled, so its stock was put back and it is left out of the totals.
          </p>
        )}
        <dl className="divide-y divide-gray-100 px-5 py-2">
          {fields.map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-4 py-2">
              <dt className="text-[11px] font-bold uppercase tracking-wider text-black/70">{k}</dt>
              <dd className="text-right text-xs font-bold text-black">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
