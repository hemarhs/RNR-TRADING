"use client";

import React from "react";
import { Download } from "lucide-react";
import DateParts from "@/app/components/DateParts";
import { PERIOD_OPTIONS, type PeriodKey } from "@/lib/period";

/**
 * The filter bar beside a page title: Period buttons, From / To dates and Export CSV.
 * One component for Advance Orders, Quotations, Order History and Analytics, so they always look the same.
 */
export default function PeriodFilterBar({
  period,
  from,
  to,
  onChange,
  onExport,
  part,
}: {
  period: PeriodKey;
  from: string;
  to: string;
  /** A period button clears the dates; typing a date switches to "custom". */
  onChange: (period: PeriodKey, from: string, to: string) => void;
  /** Export CSV button; left out where the page has its own export (Analytics). */
  onExport?: () => void;
  /** Only the Period buttons or only the dates, filling the width the page gives them (Analytics). */
  part?: "periods" | "dates";
}) {
  const periods = (
    <div className={`flex 2xl:flex-nowrap items-center bg-white border border-black/10 rounded-2xl p-1.5 gap-0.5 shadow-xs max-w-full max-sm:grid max-sm:w-full max-sm:grid-cols-3 ${part ? "w-full" : "flex-wrap"}`}>
      <span className="text-[9px] font-black text-black uppercase tracking-wider px-2 max-sm:text-center">Period:</span>
      {PERIOD_OPTIONS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={period === key}
          onClick={() => onChange(key, "", "")}
          className={`${part ? "flex-1 px-1.5" : "px-2.5"} py-1.5 max-sm:py-2 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
            period === key ? "bg-[#0D47A1] text-white shadow-sm" : "text-black hover:bg-black/5"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const dates = (
    <div className={`flex 2xl:flex-nowrap items-center bg-white border border-black/10 rounded-2xl py-2 gap-2 shadow-xs max-sm:w-full max-sm:justify-between max-sm:px-3.5 max-sm:py-2.5 ${part ? "w-full px-4" : "flex-wrap px-2.5"}`}>
      <label className={`flex items-center gap-1.5 ${part ? "sm:flex-1" : ""}`}>
        <span className="text-[9px] font-black uppercase tracking-wider text-black">From:</span>
        <DateParts value={from} onChange={(v) => onChange("custom", v, to)} />
      </label>
      <label className={`flex items-center gap-1.5 ${part ? "sm:flex-1" : ""}`}>
        <span className="text-[9px] font-black uppercase tracking-wider text-black">To:</span>
        <DateParts value={to} onChange={(v) => onChange("custom", from, v)} />
      </label>
    </div>
  );
  if (part) return part === "periods" ? periods : dates;

  return (
    <div className="flex flex-wrap 2xl:flex-nowrap items-center gap-2 w-full xl:w-auto xl:justify-end">
      {periods}
      {dates}

      {onExport && <button
        type="button"
        onClick={onExport}
        className="inline-flex max-sm:w-full max-sm:justify-center shrink-0 whitespace-nowrap items-center gap-2 rounded-xl border-2 border-[#0D47A1] bg-white px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-[#0D47A1] hover:bg-[#0D47A1]/10 transition-colors cursor-pointer"
      >
        <Download className="w-4 h-4" /> Export CSV
      </button>}
    </div>
  );
}
