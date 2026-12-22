"use client";

import { Download, Printer } from "lucide-react";

/** Print / Save as PDF for the shared quotation page (the browser's print dialog offers "Save as PDF"). */
export default function QuotationPageActions({ quotationNo }: { quotationNo: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wider text-black">
        Quotation <span className="tabular-nums text-[#0A3780]">{quotationNo}</span>
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0D47A1] px-3 text-[11px] font-black uppercase tracking-wider text-white hover:bg-[#0A3780] cursor-pointer">
          <Printer className="h-4 w-4" /> Print
        </button>
        <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 text-[11px] font-black uppercase tracking-wider text-black hover:bg-black/5 cursor-pointer">
          <Download className="h-4 w-4" /> Save PDF
        </button>
      </div>
    </div>
  );
}
