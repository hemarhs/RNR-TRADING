"use client";

import React from "react";
import { BRAND_ADDRESS, BRAND_EMAIL, BRAND_EN, BRAND_INSTAGRAM, BRAND_LOGO, BRAND_PHONE_DISPLAY } from "@/lib/brand";
import { formatINR } from "@/lib/money";
import { numberToWords } from "@/lib/orderTotals";
import { formatLineQty, lineRateSuffix } from "@/lib/inventory";
import { fmtQuoteDate, quotationDisplayStatus, quotationTotals, type Quotation } from "@/lib/quotations";

/** The print logo (small JPEG), else the shop logo, else the shop name. */
function Logo() {
  const sources = ["/logo-print.jpg", BRAND_LOGO].filter((s, i, a) => s && a.indexOf(s) === i);
  const [idx, setIdx] = React.useState(0);
  if (idx >= sources.length) return <h1 className="text-xl font-black uppercase tracking-tight text-black">{BRAND_EN}</h1>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={sources[idx]} alt={BRAND_EN} onError={() => setIdx((i) => i + 1)} className="block h-16 w-auto max-w-[200px] object-contain object-left" />
  );
}

function Photo({ url }: { url?: string | null }) {
  const [failed, setFailed] = React.useState(false);
  if (!url || failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" onError={() => setFailed(true)} className="h-9 w-9 shrink-0 rounded border border-zinc-200 object-cover" />;
}

const money = (n: number) => `₹${formatINR(Math.round((Number(n) || 0) * 100) / 100)}`;

/**
 * A quotation as the customer sees it (screen, print, PDF, shared link). Clearly a QUOTATION, not an
 * invoice: no payment lines, no "paid", and a Valid Until date. RNR Trading Corporation branding.
 */
export default function QuotationDocument({ quotation: q }: { quotation: Quotation }) {
  // Totals come from the saved quotation (worked out by the database); the line maths is shown per line.
  const t = quotationTotals(q);
  const subtotal = q.subtotal || t.subtotal;
  const coupon = Number(q.coupon_discount) || 0;
  const discount = Math.max(0, Math.round((q.discount_amount - coupon) * 100) / 100); // manual part only
  const status = quotationDisplayStatus(q);

  return (
    <div className="quotation-sheet invoice-sheet mx-auto w-full max-w-[210mm] rounded-lg border border-zinc-200 bg-white p-4 font-sans text-black sm:p-8 print:m-0 print:max-w-none print:rounded-none print:border-none print:p-0">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          html, body { background: #fff !important; }
          .quotation-sheet { width: 100% !important; max-width: 100% !important; padding: 6mm 7mm !important; border: none !important; }
        }
      `}</style>

      {/* Header: shop on the left, quotation box on the right */}
      <div className="flex flex-col items-start justify-between gap-5 border-b-2 border-[#0D47A1] pb-5 sm:flex-row">
        <div className="min-w-0">
          <Logo />
          <p className="mt-2 text-sm font-black text-black">{BRAND_EN}</p>
          <p className="max-w-sm text-xs leading-relaxed text-zinc-700">{BRAND_ADDRESS}</p>
          <p className="text-xs font-medium text-zinc-700">
            Phone: +91 {BRAND_PHONE_DISPLAY}
            {BRAND_EMAIL ? ` · ${BRAND_EMAIL}` : ""}
          </p>
          {BRAND_INSTAGRAM && <p className="text-xs text-zinc-700">Instagram: @{BRAND_INSTAGRAM}</p>}
        </div>
        <div className="w-full shrink-0 rounded-xl border border-[#C9DCF0] bg-[#F5F9FF] px-4 py-3 sm:w-auto sm:min-w-[230px]">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-[#0D47A1]">Quotation</p>
          <p className="mt-0.5 text-lg font-black tabular-nums text-black">{q.quotation_no}</p>
          <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
            <span className="text-zinc-600">Date</span>
            <span className="text-right font-semibold">{fmtQuoteDate(q.quotation_date)}</span>
            <span className="text-zinc-600">Valid until</span>
            <span className="text-right font-semibold">{fmtQuoteDate(q.valid_until)}</span>
            <span className="text-zinc-600">Type</span>
            <span className="text-right font-semibold">{q.sale_type === "WHOLESALE" ? "Wholesale" : "Retail"}</span>
            {status !== "Open" && (
              <>
                <span className="text-zinc-600">Status</span>
                <span className={`text-right font-black ${status === "Converted" ? "text-emerald-700" : status === "Expired" ? "text-amber-700" : "text-zinc-700"}`}>
                  {status}
                  {status === "Converted" && q.converted_invoice_no ? ` · ${q.converted_invoice_no}` : ""}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Customer */}
      <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0D47A1]">Quotation for</p>
          <p className="mt-1 text-sm font-black text-black">{q.customer_name || "Customer"}</p>
          {q.phone && <p className="text-xs font-semibold text-zinc-700">Phone +91 {q.phone}</p>}
          {q.address && <p className="text-xs text-zinc-700">{q.address}</p>}
          {q.customer_gstin && <p className="mt-0.5 text-xs font-semibold text-zinc-700">GSTIN {q.customer_gstin}</p>}
        </div>
        <div className="rounded-xl border border-zinc-200 px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0D47A1]">Issued by</p>
          <p className="mt-1 text-sm font-black text-black">{BRAND_EN}</p>
          <p className="text-xs text-zinc-700">{BRAND_ADDRESS}</p>
          <p className="text-xs text-zinc-700">+91 {BRAND_PHONE_DISPLAY}</p>
        </div>
      </div>

      {/* Items */}
      <div className="overflow-hidden rounded-xl border border-zinc-200">
        <table className="w-full table-fixed border-collapse text-left text-xs">
          <thead>
            <tr className="bg-[#0D47A1] text-[10px] font-black uppercase tracking-wider text-white">
              <th className="w-[6%] px-2 py-2.5 text-center">#</th>
              <th className="w-[42%] px-2 py-2.5">Item description</th>
              <th className="w-[14%] px-2 py-2.5 text-center">Qty</th>
              <th className="w-[18%] px-2 py-2.5 text-right">Rate (₹)</th>
              <th className="w-[20%] px-2 py-2.5 text-right">Amount (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {q.items.map((l, i) => {
              const amount = l.line_total ?? Math.round(l.quantity * l.rate * 100) / 100;
              return (
                <tr key={l.id || i} className="align-middle">
                  <td className="px-2 py-2.5 text-center font-mono text-zinc-600">{i + 1}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2">
                      <Photo url={l.image_url} />
                      <div className="min-w-0 break-words">
                        <p className="font-semibold text-black">{l.name}</p>
                        {l.description && <p className="text-[11px] text-zinc-600">{l.description}</p>}
                        {(l.hsn_code || Number(l.gst_rate) > 0) && (
                          <p className="text-[10px] text-zinc-600">
                            {[l.hsn_code ? `HSN ${l.hsn_code}` : "", Number(l.gst_rate) > 0 ? `GST ${Number(l.gst_rate)}% ${l.tax_mode === "exclusive" ? "excl." : "incl."}` : ""].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-center font-medium text-zinc-800">
                    {formatLineQty(l.quantity, l.unit, l.sell_type, l.tier_qty_base)}
                    {l.sell_type === "PACKAGED" && l.unit ? <span className="block text-[10px] text-zinc-600">{l.unit}{l.quantity === 1 ? "" : "s"}</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right font-mono tabular-nums text-zinc-700">
                    {formatINR(l.rate)}
                    {lineRateSuffix(l.unit, l.sell_type, l.tier_qty_base)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-black">{formatINR(amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Totals + words + notes */}
      <div className="mt-4 flex flex-col-reverse items-start justify-between gap-5 sm:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-3 text-xs">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600">Amount in words</p>
            <p className="font-semibold italic text-black">{numberToWords(q.grand_total)}</p>
          </div>
          {q.notes && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600">Notes</p>
              <p className="whitespace-pre-wrap text-zinc-800">{q.notes}</p>
            </div>
          )}
          <div className="border-t border-zinc-100 pt-2 text-[11px] leading-relaxed text-zinc-700">
            <p className="font-semibold text-zinc-800">Terms</p>
            <p>• This is a quotation, not a tax invoice. Prices are valid until {fmtQuoteDate(q.valid_until)}.</p>
            <p>• Items are subject to availability on the day of purchase.</p>
            {t.gstAmount > 0 && <p>• GST is shown per item (rate and whether it is included in the price).</p>}
          </div>
        </div>
        <div className="w-full shrink-0 rounded-xl border border-zinc-200 bg-[#F8FAFD] px-4 py-3 text-xs sm:w-[270px]">
          <div className="flex justify-between py-0.5">
            <span className="text-zinc-700">Items ({q.items.length})</span>
            <span className="font-mono font-semibold">{money(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between py-0.5">
              <span className="text-zinc-700">Discount{q.discount_type === "PERCENT" ? ` (${q.discount_value}%)` : ""}</span>
              <span className="font-mono font-semibold">-{money(discount)}</span>
            </div>
          )}
          {coupon > 0 && (
            <div className="flex justify-between py-0.5">
              <span className="text-zinc-700">Coupon {q.coupon_code}{q.coupon_percentage ? ` (${q.coupon_percentage}%)` : ""}</span>
              <span className="font-mono font-semibold">-{money(coupon)}</span>
            </div>
          )}
          {t.gstAmount > 0 && (
            <>
              <div className="flex justify-between py-0.5">
                <span className="text-zinc-700">{t.lineTaxMode === "exclusive" ? "GST (added)" : t.lineTaxMode === "mixed" ? "GST (per item)" : "GST (incl. in total)"}</span>
                <span className="font-mono font-semibold">{money(t.gstAmount)}</span>
              </div>
              {t.gstBreakdown.map((r) => (
                <div key={r.rate} className="pl-2 text-[11px] text-zinc-600">
                  <div className="flex justify-between"><span>Taxable value @ {r.rate}%</span><span className="font-mono">{money(r.taxable)}</span></div>
                  <div className="flex justify-between"><span>CGST @ {r.rate / 2}%</span><span className="font-mono">{money(r.cgst)}</span></div>
                  <div className="flex justify-between"><span>SGST @ {r.rate / 2}%</span><span className="font-mono">{money(r.sgst)}</span></div>
                </div>
              ))}
            </>
          )}
          {t.deliveryFee > 0 && (
            <div className="flex justify-between py-0.5">
              <span className="text-zinc-700">Delivery</span>
              <span className="font-mono font-semibold">{money(t.deliveryFee)}</span>
            </div>
          )}
          <div className="mt-1.5 flex justify-between border-t-2 border-[#0D47A1] pt-2 text-sm">
            <span className="font-black text-black">Grand Total</span>
            <span className="font-mono font-black text-[#0D47A1]">{money(q.grand_total)}</span>
          </div>
        </div>
      </div>

      <div className="mt-8 border-t border-zinc-300 pt-3 text-center text-[10px] text-zinc-600">
        {BRAND_EN} · Quotation {q.quotation_no} · Valid until {fmtQuoteDate(q.valid_until)}
      </div>
    </div>
  );
}
