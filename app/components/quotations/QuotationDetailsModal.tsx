"use client";

import React from "react";
import { ArrowRightLeft, FileText, MessageCircle, Pencil, Printer, X } from "lucide-react";
import { formatPrintQty, lineRateSuffix } from "@/lib/inventory";
import { saleTypeLabel } from "@/lib/gst";
import { fmtQuoteDate, quotationDisplayStatus, quotationTotals, type Quotation } from "@/lib/quotations";
import { STATUS_CLS, type QuotationActions } from "./Quotations";

const money = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The quotation's details, in the same layout as Order History's Order Details: Quotations → eye icon, and
 * right after Create Quotation in Billing. Without `actions` (Billing) the only button is the X.
 */
export default function QuotationDetailsModal({
  quotation: q,
  onClose,
  actions: a,
}: {
  quotation: Quotation;
  onClose: () => void;
  actions?: { onOpenDocument: (q: Quotation) => void } & Omit<QuotationActions, "onView" | "onDocument">;
}) {
  const status = quotationDisplayStatus(q);
  const open = q.status === "OPEN";
  const t = quotationTotals(q);

  const field = (label: string, value: React.ReactNode) => (
    <div className="min-w-0">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-black">{label}</div>
      <div className="break-words text-sm font-semibold text-black">{value}</div>
    </div>
  );
  const line = (label: string, value: string, strong = false) => (
    <div key={label} className="flex justify-between gap-3 text-sm">
      <span className="font-semibold text-black">{label}</span>
      <span className={`tabular-nums ${strong ? "font-black text-[#0A3780]" : "font-bold text-black"}`}>{value}</span>
    </div>
  );
  const btn = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer";

  return (
    <div className="fixed inset-0 z-[310] flex items-center justify-center bg-black/60 p-3 sm:p-4" role="dialog" aria-modal="true" aria-label={`Quotation details ${q.quotation_no}`}>
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-black/10 p-6">
          <div>
            <h3 className="text-xl font-bold text-black">Quotation Details</h3>
            <p className="mt-1 text-sm font-black tabular-nums tracking-wider text-[#0A3780]">{q.quotation_no}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white text-black transition-colors hover:border-[#0D47A1] hover:bg-[#0D47A1] hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-5">
            {field("Customer Name", q.customer_name || "N/A")}
            {field("Contact Number", q.phone || "N/A")}
            {field("Quotation Date", fmtQuoteDate(q.quotation_date))}
            {field("Valid Until", fmtQuoteDate(q.valid_until))}
            {field("Selling Type", saleTypeLabel(q.sale_type))}
            {field(
              "Status",
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${STATUS_CLS[status]}`}>{status}</span>
                {a && q.converted_invoice_no && (
                  <button type="button" onClick={() => a.onViewInvoice(q.converted_invoice_no!)} className="text-xs font-bold tabular-nums text-[#0A3780] underline cursor-pointer">
                    {q.converted_invoice_no}
                  </button>
                )}
              </span>,
            )}
            {q.customer_gstin && field("GSTIN", q.customer_gstin)}
            {q.address && field("Address", q.address)}
            {q.notes && <div className="col-span-2">{field("Notes", <span className="whitespace-pre-wrap">{q.notes}</span>)}</div>}
          </div>

          <div className="mb-4 border-b border-black/10 pb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-black">Quotation Items</div>
          <div className="mb-8 space-y-3">
            {q.items.map((l, i) => {
              const tax = t.taxLines[i];
              const rate = Number(l.gst_rate) || 0;
              return (
                <div key={i} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-black">{l.name}</div>
                    {l.description && <div className="text-[11px] font-medium text-black">{l.description}</div>}
                    <div className="text-[11px] font-medium text-black/75">
                      {rate > 0 ? `GST ${rate}% ${l.tax_mode === "inclusive" ? "included" : "added"} · ${money(tax?.gst ?? 0)}` : "No GST"}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold tabular-nums text-black">{money(tax?.gross ?? (Number(l.rate) || 0) * (Number(l.quantity) || 0))}</div>
                    <div className="text-[11px] font-medium tabular-nums text-black">
                      {formatPrintQty(l.quantity, l.unit, l.sell_type, l.tier_qty_base)} × {money(l.rate)}
                      {lineRateSuffix(l.unit, l.sell_type, l.tier_qty_base)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-black/10 pt-4">
            {line("Subtotal", money(t.subtotal))}
            {t.manualDiscount > 0 && line(`Discount${q.discount_type === "PERCENT" ? ` (${q.discount_value}%)` : ""}`, `-${money(t.manualDiscount)}`, true)}
            {t.couponDiscount > 0 && line(`Coupon${q.coupon_code ? ` (${q.coupon_code} · ${q.coupon_percentage || 0}%)` : ""}`, `-${money(t.couponDiscount)}`, true)}
            {t.gstBreakdown.length === 0
              ? line("GST", "No GST")
              : t.gstBreakdown.map((r) => (
                  <React.Fragment key={r.rate}>
                    {line(`Taxable value @ ${r.rate}%`, money(r.taxable))}
                    {line(`CGST @ ${r.rate / 2}%`, money(r.cgst))}
                    {line(`SGST @ ${r.rate / 2}%`, money(r.sgst))}
                  </React.Fragment>
                ))}
            {t.deliveryFee > 0 && line("Delivery Charge", `+${money(t.deliveryFee)}`)}
            <div className="flex justify-between pt-2 text-lg">
              <span className="font-black uppercase tracking-tight text-black">Total</span>
              <span className="font-black tabular-nums text-[#0D47A1]">{money(t.grandTotal)}</span>
            </div>
          </div>
        </div>

        {a && (
        <div className="flex flex-wrap items-center gap-2 border-t border-black/10 bg-[#F7FAFF] px-4 py-3 sm:px-6">
          <button type="button" onClick={() => a.onOpenDocument(q)} className={`${btn} bg-[#0D47A1] text-white hover:bg-[#0A3780]`}>
            <FileText className="h-4 w-4" /> A4 Quotation
          </button>
          <button type="button" onClick={() => a.onPrint(q)} className={`${btn} border border-black/15 bg-white text-black hover:bg-black/5`}>
            <Printer className="h-4 w-4" /> Print
          </button>
          <button type="button" onClick={() => a.onWhatsApp(q)} className={`${btn} border border-black/15 bg-white text-black hover:bg-black/5`}>
            <MessageCircle className="h-4 w-4 text-[#10B981]" /> WhatsApp
          </button>
          {open && (
            <button type="button" onClick={() => a.onEdit(q)} className={`${btn} border border-black/15 bg-white text-black hover:bg-black/5`}>
              <Pencil className="h-4 w-4" /> Edit
            </button>
          )}
          {open && (
            <button type="button" onClick={() => a.onConvert(q)} className={`${btn} bg-[#16A34A] text-white hover:bg-[#15803D]`}>
              <ArrowRightLeft className="h-4 w-4" /> Convert
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
