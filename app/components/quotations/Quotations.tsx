"use client";

import React, { useMemo, useState } from "react";
import { ArrowRightLeft, ExternalLink, Eye, FileText, Loader2, MessageCircle, Pencil, Printer, RefreshCw, Search, X } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { todayIST } from "@/lib/istDate";
import PeriodFilterBar from "@/app/components/PeriodFilterBar";
import { isDateInPeriod, type PeriodKey } from "@/lib/period";
import UserRoleFilter from "@/app/components/UserRoleFilter";
import { matchesRoleFilter, type RoleFilter } from "@/lib/userRole";
import QuotationDocument from "./QuotationDocument";
import { fmtQuoteDate, QUOTATION_CSV_HEADER, quotationCsvRows, quotationDisplayStatus, type Quotation } from "@/lib/quotations";

const money = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const STATUS_CLS: Record<string, string> = {
  Open: "bg-[#EAF3FF] text-[#0A3780] border-[#64B5F6]/60",
  Expired: "bg-amber-50 text-amber-800 border-amber-300",
  Converted: "bg-[#DCFCE7] text-[#166534] border-[#16A34A]/40",
  Cancelled: "bg-black/5 text-black/70 border-black/15",
};

/** In the list the status words are black; only the pill behind them is tinted. */
const LIST_STATUS_CLS: Record<string, string> = {
  Open: "bg-black/5 text-black border-black/10",
  Expired: "bg-amber-50 text-black border-amber-300",
  Converted: "bg-[#DCFCE7] text-black border-[#16A34A]/40",
  Cancelled: "bg-black/5 text-black border-black/15",
};

const iconBtn = "flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer";

export type QuotationActions = {
  /** Eye icon: the details popup. */
  onView: (q: Quotation) => void;
  /** Document icon: the A4 quotation on screen. */
  onDocument: (q: Quotation) => void;
  onPrint: (q: Quotation) => void;
  onWhatsApp: (q: Quotation) => void;
  onEdit: (q: Quotation) => void;
  onConvert: (q: Quotation) => void;
  onViewInvoice: (invoiceNo: string) => void;
};

/** One quotation as its A4 document, with every action (opened from the document icon or after saving). */
export function QuotationViewModal({ quotation: q, onClose, ...a }: { quotation: Quotation; onClose: () => void } & QuotationActions) {
  const status = quotationDisplayStatus(q);
  const open = q.status === "OPEN";
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-black uppercase tracking-wider transition-colors cursor-pointer";
  return (
    <div className="fixed inset-0 z-[320] flex items-center justify-center bg-black/60 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label={`Quotation ${q.quotation_no}`}>
      <div className="flex h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:h-[90dvh]">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#64B5F6]/30 bg-gradient-to-br from-[#EAF3FF] via-white to-[#DCEBFF] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0D47A1]" />
            <h3 className="text-xs font-black uppercase tracking-wider text-black">
              Quotation <span className="tabular-nums text-[#0A3780]">{q.quotation_no}</span>
            </h3>
            <span className={`rounded-md border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${STATUS_CLS[status]}`}>{status}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {open && (
              <button type="button" onClick={() => a.onConvert(q)} className={`${btn} bg-[#16A34A] text-white hover:bg-[#15803D]`}>
                <ArrowRightLeft className="h-4 w-4" /> Convert to Invoice
              </button>
            )}
            {open && (
              <button type="button" onClick={() => a.onEdit(q)} className={`${btn} border border-black/15 bg-white text-black hover:bg-black/5`}>
                <Pencil className="h-4 w-4" /> Edit
              </button>
            )}
            {q.status === "CONVERTED" && q.converted_invoice_no && (
              <button type="button" onClick={() => a.onViewInvoice(q.converted_invoice_no!)} className={`${btn} bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]`}>
                <FileText className="h-4 w-4" /> {q.converted_invoice_no}
              </button>
            )}
            <button type="button" onClick={() => a.onPrint(q)} className={`${btn} bg-[#0D47A1] text-white hover:bg-[#0A3780]`}>
              <Printer className="h-4 w-4" /> Print
            </button>
            <button type="button" onClick={() => a.onWhatsApp(q)} className={`${btn} bg-[#10B981] text-white hover:bg-[#059669]`}>
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </button>
            <a href={`/quotation/${q.id}`} target="_blank" rel="noopener noreferrer" className={`${btn} border border-black/15 bg-white text-black hover:bg-black/5`}>
              Full Page <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white text-black hover:bg-[#0D47A1] hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#F7FAFF] p-3 sm:p-6">
          <QuotationDocument quotation={q} />
        </div>
      </div>
    </div>
  );
}

/** Sidebar → Quotations: every saved quotation with View, Print, WhatsApp, Edit and Convert to Invoice. */
export default function Quotations({
  quotations,
  loading,
  error,
  onRefresh,
  ...a
}: {
  quotations: Quotation[];
  loading: boolean;
  error?: string;
  onRefresh: () => void;
} & QuotationActions) {
  const [search, setSearch] = useState("");
  const [searchName, setSearchName] = useState("");
  const [searchPhone, setSearchPhone] = useState("");
  const [status, setStatus] = useState<"ALL" | "Open" | "Expired" | "Converted">("ALL");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [period, setPeriod] = useState<PeriodKey>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    const n = searchName.trim().toLowerCase();
    const ph = searchPhone.replace(/\D/g, "");
    return quotations.filter((q) => {
      if (s && !q.quotation_no.toLowerCase().includes(s)) return false;
      if (n && !q.customer_name.toLowerCase().includes(n)) return false;
      if (ph && !q.phone.includes(ph)) return false;
      if (status !== "ALL" && quotationDisplayStatus(q) !== status) return false;
      if (!matchesRoleFilter(q.created_by, roleFilter)) return false;
      // The quotation date is a plain day: read it as local midnight, like the From / To dates.
      return isDateInPeriod(`${String(q.quotation_date).slice(0, 10)}T00:00:00`, period, fromDate, toDate);
    });
  }, [quotations, search, searchName, searchPhone, status, roleFilter, period, fromDate, toDate]);

  const counts = useMemo(() => {
    const c = { Open: 0, Expired: 0, Converted: 0 } as Record<string, number>;
    quotations.forEach((q) => (c[quotationDisplayStatus(q)] = (c[quotationDisplayStatus(q)] || 0) + 1));
    return c;
  }, [quotations]);

  const input = "w-full bg-white border border-black/10 rounded-xl px-3 h-10 text-xs font-semibold focus:outline-none focus:border-[#64B5F6]";

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col pb-8 pr-2">
      <div className="mb-6 flex flex-col items-start justify-between gap-4 xl:flex-row xl:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="whitespace-nowrap text-[28px] font-black leading-tight tracking-tight text-black">Quotations</h2>
            <button type="button" onClick={onRefresh} title="Reload quotations" aria-label="Reload quotations" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white text-[#0A3780] hover:bg-[#EAF3FF] cursor-pointer">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </button>
          </div>
          <p className="mt-1 text-xs font-semibold text-black/70">Price offers to share and convert</p>
        </div>
        <PeriodFilterBar
          period={period}
          from={fromDate}
          to={toDate}
          onChange={(p, from, to) => {
            setPeriod(p);
            setFromDate(from);
            setToDate(to);
          }}
          onExport={() => {
            if (list.length === 0) {
              alert("No quotations to export for the current filters.");
              return;
            }
            downloadCsv(`quotations-${todayIST()}.csv`, QUOTATION_CSV_HEADER, quotationCsvRows(list));
          }}
        />
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-black uppercase tracking-wider text-black">Search QT No</span>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-black/65" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. QT-2026-00001" className={`${input} pl-9`} />
          </div>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-black uppercase tracking-wider text-black">Customer Name</span>
          <input value={searchName} onChange={(e) => setSearchName(e.target.value)} placeholder="Search name..." className={input} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-black uppercase tracking-wider text-black">Customer Phone</span>
          <input value={searchPhone} onChange={(e) => setSearchPhone(e.target.value)} placeholder="Search phone..." className={input} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-black uppercase tracking-wider text-black">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={`${input} cursor-pointer font-bold`}>
            <option value="ALL">All ({quotations.length})</option>
            <option value="Open">Open ({counts.Open || 0})</option>
            <option value="Expired">Expired ({counts.Expired || 0})</option>
            <option value="Converted">Converted ({counts.Converted || 0})</option>
          </select>
        </label>
        <UserRoleFilter value={roleFilter} onChange={setRoleFilter} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm">
        {error ? (
          <p className="p-8 text-center text-sm font-bold text-[#B91C1C]">{error}</p>
        ) : list.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="mx-auto mb-3 h-8 w-8 text-[#0D47A1]" />
            <p className="text-sm font-black text-black">{loading ? "Loading quotations…" : quotations.length ? "No quotations match your filters." : "No quotations yet."}</p>
            {!loading && !quotations.length && (
              <p className="mt-1 text-xs font-semibold text-black/70">Create one from Billing → Financial Option → Quotation.</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead className="select-none border-b border-black/10 text-[11px] font-black uppercase tracking-wider text-black">
                <tr>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">QT No</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">Customer</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">Quotation Date</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">Valid Until</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">Type</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4 text-right">Amount</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4">Status</th>
                  <th className="px-3 max-[1439px]:px-1.5 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {list.map((q) => {
                  const st = quotationDisplayStatus(q);
                  const open = q.status === "OPEN";
                  return (
                    <tr key={q.id} className="transition-colors hover:bg-[#F8FAFD]">
                      <td className="whitespace-nowrap px-3 max-[1439px]:px-1.5 py-4 font-black tabular-nums text-black">{q.quotation_no}</td>
                      <td className="px-3 max-[1439px]:px-1.5 py-4">
                        <div className="text-xs font-bold text-black">{q.customer_name || "—"}</div>
                        <div className="font-mono text-[10px] font-bold text-black/70">{q.phone || "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 max-[1439px]:px-1.5 py-4 font-black text-black">{fmtQuoteDate(q.quotation_date)}</td>
                      <td className={`whitespace-nowrap px-3 max-[1439px]:px-1.5 py-4 font-black ${st === "Expired" ? "text-amber-700" : "text-black"}`}>{fmtQuoteDate(q.valid_until)}</td>
                      <td className="px-3 max-[1439px]:px-1.5 py-4">
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-black ${q.sale_type === "WHOLESALE" ? "bg-[#EDE7F6]" : "bg-black/5"}`}>
                          {q.sale_type === "WHOLESALE" ? "Wholesale" : "Retail"}
                        </span>
                      </td>
                      <td className="px-3 max-[1439px]:px-1.5 py-4 text-right text-sm font-black text-black">{money(q.grand_total)}</td>
                      <td className="px-3 max-[1439px]:px-1.5 py-4">
                        <span className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${LIST_STATUS_CLS[st]}`}>{st}</span>
                        {q.status === "CONVERTED" && q.converted_invoice_no && (
                          <button type="button" onClick={() => a.onViewInvoice(q.converted_invoice_no!)} className="mt-1 block whitespace-nowrap tabular-nums text-[10px] font-bold text-black underline cursor-pointer">
                            {q.converted_invoice_no}
                          </button>
                        )}
                      </td>
                      <td className="px-3 max-[1439px]:px-1.5 py-4">
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" onClick={() => a.onView(q)} title="Quotation details" aria-label={`Details of ${q.quotation_no}`} className={`${iconBtn} bg-black/5 text-black hover:bg-black/10`}>
                            <Eye className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => a.onDocument(q)} title="Open A4 quotation" aria-label={`Open A4 quotation ${q.quotation_no}`} className={`${iconBtn} bg-[#EDE7F6] text-[#4527A0] hover:bg-[#D1C4E9]`}>
                            <FileText className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => a.onPrint(q)} title="Print quotation" aria-label={`Print ${q.quotation_no}`} className={`${iconBtn} bg-[#64B5F6]/15 text-[#0A3780] hover:bg-[#64B5F6]/30`}>
                            <Printer className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => a.onWhatsApp(q)} title="Send on WhatsApp" aria-label={`Send ${q.quotation_no} on WhatsApp`} className={`${iconBtn} bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20`}>
                            <MessageCircle className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => a.onEdit(q)} disabled={!open} title={open ? "Edit quotation" : "Converted quotations cannot be edited"} aria-label={`Edit ${q.quotation_no}`}
                            className={`${iconBtn} bg-[#EAF3FF] text-[#0A3780] hover:bg-[#DCEBFF] disabled:cursor-not-allowed disabled:opacity-40`}>
                            <Pencil className="h-4 w-4" />
                          </button>
                          {open ? (
                            <button type="button" onClick={() => a.onConvert(q)} className="ml-1 inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0D47A1] px-2.5 text-[10px] font-black uppercase tracking-wider text-white hover:bg-[#0A3780] cursor-pointer">
                              <ArrowRightLeft className="h-3.5 w-3.5" /> Convert<span className="max-[1439px]:hidden">to INV</span>
                            </button>
                          ) : (
                            <span className="ml-1 inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-black/5 px-3 text-[10px] font-black uppercase tracking-wider text-black/60">Converted</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
