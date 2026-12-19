"use client";

import React, { useMemo, useState } from "react";
import { FileText, Loader2, Plus, Trash2, X } from "lucide-react";
import CatalogPicker, { QtyCounter, type PickedItem, type PickerEntry } from "@/app/components/billing/CatalogPicker";
import DateParts from "@/app/components/DateParts";
import { formatBaseQty, measureOf, type Unit } from "@/lib/inventory";
import { addDaysIso, isoToday, quotationTotals, QUOTATION_VALID_DAYS, type Quotation, type QuotationInput, type QuotationLine } from "@/lib/quotations";
import { checkCoupon, saveQuotation } from "@/app/pos/actions";
import CouponSelect from "@/app/components/billing/CouponSelect";
import { L } from "@/app/components/i18n/LangToggle";
import type { UiLang } from "@/lib/i18n";

const label = "flex h-4 items-center text-[10px] font-black uppercase tracking-[0.15em] text-black mb-1.5 whitespace-nowrap";
const box =
  "w-full h-10 rounded-lg border border-black/15 bg-white px-3 text-sm font-semibold text-black placeholder:font-normal placeholder:text-black/60 focus:border-[#64B5F6] focus:outline-none";
const cell =
  "w-full h-9 rounded-md border border-black/15 bg-white px-2 text-xs font-semibold text-black focus:border-[#64B5F6] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";
const money = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Row = QuotationLine & { key: string; qtyText: string; rateText: string };

const toRow = (l: QuotationLine): Row => ({
  ...l,
  key: Math.random().toString(36).slice(2),
  qtyText: String(l.quantity ?? ""),
  rateText: String(l.rate ?? ""),
});

/** Size / unit shown beside the quantity: "100 g each" for a fixed loose size, the pack type, or the loose unit. */
function unitText(l: QuotationLine): string {
  if (l.sell_type === "LOOSE" && l.tier_qty_base && l.unit) return `× ${formatBaseQty(l.tier_qty_base, measureOf(l.unit as Unit))}`;
  return l.unit || "";
}

/**
 * New / edit quotation window. Starts from the current bill (customer + items) or a saved quotation.
 * Extra items come from the same Catalog picker the bill uses. Saving never touches stock.
 */
export default function QuotationEditor({
  initial,
  quotationNo,
  pickerEntries,
  categories,
  onSaved,
  onClose,
  lang = "en",
}: {
  /** Billing's English / தமிழ் choice (only the Create button label follows it). */
  lang?: UiLang;
  initial: QuotationInput;
  quotationNo?: string;
  pickerEntries: PickerEntry[];
  categories: string[];
  onSaved: (q: Quotation) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(() => ({ ...initial, valid_until: initial.valid_until || addDaysIso(initial.quotation_date || isoToday(), QUOTATION_VALID_DAYS) }));
  const [rows, setRows] = useState<Row[]>(() => initial.items.map(toRow));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isEdit = Boolean(initial.id);

  const set = <K extends keyof QuotationInput>(k: K, v: QuotationInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const patchRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const lines: QuotationLine[] = rows.map((r) => ({ ...r, quantity: Number(r.qtyText) || 0, rate: Number(r.rateText) || 0 }));
  const totals = useMemo(() => quotationTotals({ ...form, items: lines }), [form, lines]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A line that is weighed (old per-kg loose): its quantity is a weight, typed, not counted. */
  const isWeighed = (r: QuotationLine) => r.sell_type === "LOOSE" && !r.price_tier_id && Boolean(r.stock_item_id);

  /**
   * Which rows the catalog shows ticked: the first row for each catalog option / loose size.
   * Custom lines, and lines whose item is no longer in the catalog, are listed under the catalog instead.
   */
  const { selection, linkKey } = useMemo(() => {
    const sel: PickedItem[] = [];
    const link = new Map<string, string>(); // row key -> catalog key
    const used = new Set<string>();
    for (const r of rows) {
      if (!r.stock_item_id) continue;
      const entry = pickerEntries.find((e) => e.stockItemId === r.stock_item_id);
      if (!entry) continue;
      const tier = r.price_tier_id ? entry.priceTiers?.find((t) => t.id === r.price_tier_id) : undefined;
      if (r.price_tier_id && !tier) continue;
      const k = tier ? `${entry.id}#${tier.id}` : entry.id;
      if (used.has(k)) continue;
      used.add(k);
      link.set(r.key, k);
      sel.push({ entry, tier, qty: Math.max(1, Math.round(Number(r.qtyText) || 1)) });
    }
    return { selection: sel, linkKey: link };
  }, [rows, pickerEntries]);
  const catalogKeyOf = (p: PickedItem) => (p.tier ? `${p.entry.id}#${p.tier.id}` : p.entry.id);
  const otherRows = rows.filter((r) => !linkKey.has(r.key));

  /** A tick, untick or quantity change in the catalog: new ticks become lines, unticked lines go, rates stay as typed. */
  const onPick = (picks: PickedItem[]) => {
    const chosen = new Map(picks.map((p) => [catalogKeyOf(p), p] as const));
    setRows((rs) => {
      const next: Row[] = [];
      const seen = new Set<string>();
      for (const r of rs) {
        const k = linkKey.get(r.key);
        if (!k) {
          next.push(r);
          continue;
        }
        const p = chosen.get(k);
        if (!p) continue; // unticked: removed from the quotation
        seen.add(k);
        const same = Math.max(1, Math.round(Number(r.qtyText) || 1)) === p.qty;
        next.push(isWeighed(r) || same ? r : { ...r, qtyText: String(p.qty) });
      }
      for (const [k, { entry, tier, qty }] of chosen) {
        if (seen.has(k)) continue;
        const loose = entry.sellType === "LOOSE";
        next.push(
          toRow({
            product_id: entry.baseId || null,
            stock_item_id: entry.stockItemId || null,
            price_tier_id: tier?.id || null,
            tier_qty_base: tier?.qtyBase ?? null,
            sell_type: entry.sellType || null,
            name: entry.name,
            quantity: loose && !tier ? 1 : qty,
            unit: loose ? entry.unit || "kg" : entry.sellType ? (entry.packType || "pack").toLowerCase() : null,
            rate: tier ? Number(tier.price) || 0 : Number(entry.price) || 0,
            image_url: tier ? tier.imageUrl || null : entry.imageUrl || null,
          }),
        );
      }
      return next;
    });
  };

  /** Rate (and, for weighed loose, the weight) + amount on a ticked catalog line. */
  const lineExtra = (p: PickedItem) => {
    const k = catalogKeyOf(p);
    const r = rows.find((x) => linkKey.get(x.key) === k);
    if (!r) return null;
    return (
      <div onClick={(e) => e.stopPropagation()} className="flex shrink-0 items-center gap-2">
        {isWeighed(r) && (
          <label className="flex items-center gap-1 text-[10px] font-black uppercase text-black/80">
            <input className={`${cell.replace("w-full", "w-20")} text-center`} type="number" min="0" step="any" value={r.qtyText} aria-label={`Quantity of ${r.name}`}
              onWheel={(e) => e.currentTarget.blur()} onChange={(e) => patchRow(r.key, { qtyText: e.target.value })} />
            {r.unit}
          </label>
        )}
        <label className="flex items-center gap-1.5 whitespace-nowrap text-[10px] font-black uppercase tracking-wider text-black/80">
          Rate ₹
          <input className={`${cell.replace("w-full", "w-24")} text-right`} type="number" min="0" step="any" value={r.rateText} aria-label={`Rate of ${r.name}`}
            onWheel={(e) => e.currentTarget.blur()} onChange={(e) => patchRow(r.key, { rateText: e.target.value })} />
        </label>
        <span className="w-24 text-right font-mono text-xs font-black text-black">{money((Number(r.qtyText) || 0) * (Number(r.rateText) || 0))}</span>
      </div>
    );
  };

  const save = async () => {
    setError("");
    if (!form.customer_name.trim()) return setError("Enter the customer name.");
    if (form.phone && form.phone.length !== 10) return setError("The mobile number must have 10 digits (or leave it empty).");
    if (!form.valid_until || form.valid_until < form.quotation_date) return setError("Valid Until must be on or after the quotation date.");
    if (lines.length === 0) return setError("Add at least one item.");
    const bad = lines.find((l) => !l.name.trim() || !(l.quantity > 0) || !(l.rate >= 0));
    if (bad) return setError(`Check "${bad.name || "the empty line"}": it needs a name, a quantity above 0 and a rate.`);
    const whole = lines.find((l) => (l.price_tier_id || l.sell_type === "PACKAGED") && !Number.isInteger(l.quantity));
    if (whole) return setError(`"${whole.name}" is sold in whole units; use a whole number.`);
    setSaving(true);
    const res = await saveQuotation({ ...form, items: lines }).catch((e) => ({ error: String(e?.message || e), quotation: undefined }));
    setSaving(false);
    if (res.error || !res.quotation) return setError(res.error || "The quotation could not be saved.");
    onSaved(res.quotation);
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={isEdit ? "Edit quotation" : "New quotation"}>
      <div className="flex h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-[92dvh] sm:rounded-2xl">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-black/10 bg-gradient-to-br from-[#EAF3FF] via-white to-[#DCEBFF] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0D47A1]">Quotation</p>
            <h3 className="text-lg font-black text-black">{isEdit ? `Edit ${quotationNo || "quotation"}` : "New quotation"}</h3>
            <p className="text-[11px] font-semibold text-black/70">
              A price offer, not a bill. Saving it never changes stock. Valid for {QUOTATION_VALID_DAYS} days unless you change the date.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 text-xs font-black uppercase tracking-wider text-black hover:bg-black/5 cursor-pointer">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0D47A1] px-4 text-xs font-black uppercase tracking-wider text-white hover:bg-[#0A3780] disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              {isEdit ? "Save changes" : <L lang={lang} k="createQuotation">Create quotation</L>}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6">
          {error && <p role="alert" className="mb-3 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C]">{error}</p>}

          {/* Customer + dates */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={label}>Customer</label>
              <input className={box} value={form.customer_name} placeholder="Customer name" onChange={(e) => set("customer_name", e.target.value)} />
            </div>
            <div>
              <label className={label}>Phone</label>
              <input className={box} inputMode="numeric" value={form.phone} placeholder="10-digit mobile (optional)" maxLength={10}
                onChange={(e) => set("phone", e.target.value.replace(/\D/g, "").slice(0, 10))} />
            </div>
            <div>
              <label className={label}>GSTIN (optional)</label>
              <input className={box} value={form.customer_gstin || ""} placeholder="Customer GSTIN" maxLength={20}
                onChange={(e) => set("customer_gstin", e.target.value.toUpperCase())} />
            </div>
            <div>
              <label className={label}>Date</label>
              <DateParts className={`${box} flex cursor-pointer`} value={form.quotation_date} max={isoToday()}
                onChange={(v) => setForm((f) => ({ ...f, quotation_date: v, valid_until: f.valid_until && f.valid_until >= v ? f.valid_until : addDaysIso(v, QUOTATION_VALID_DAYS) }))} />
            </div>
            <div>
              <label className={label}>Valid until</label>
              <DateParts className={`${box} flex cursor-pointer`} value={form.valid_until} min={form.quotation_date} onChange={(v) => set("valid_until", v)} />
            </div>
            <div>
              {/* Coupon: carried over from Billing, can be changed or removed here. Never counted as used until invoiced. */}
              <label className={label}>Coupon</label>
              <CouponSelect
                heightClass="h-10"
                subtotal={totals.subtotal}
                phone={form.phone}
                applied={form.coupon_code ? { code: form.coupon_code, percentage: Number(form.coupon_percentage) || 0, discount: totals.couponDiscount } : null}
                onApply={async (code) => {
                  const res = await checkCoupon(code, totals.subtotal, form.phone);
                  if (!res?.data) return res?.error || "This coupon cannot be used.";
                  setForm((f) => ({ ...f, coupon_code: res.data!.code, coupon_percentage: res.data!.percentage }));
                  return null;
                }}
                onRemove={() => setForm((f) => ({ ...f, coupon_code: null, coupon_percentage: 0 }))}
              />
            </div>
          </div>

          {/* Items */}
          <div className="mt-6 flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-black">Items</h4>
              <p className="text-[11px] font-semibold text-black/70">Tick products below and set quantities. Existing items are already ticked. Nothing is taken from stock.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setRows((rs) => [...rs, toRow({ name: "", quantity: 1, rate: 0 })])}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#64B5F6]/50 bg-white px-3 text-[10px] font-black uppercase tracking-wider text-[#0A3780] hover:bg-[#EAF3FF] cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Custom item
              </button>
            </div>
          </div>
          <div className="mt-2">
            <CatalogPicker
              embedded
              entries={pickerEntries}
              categories={categories}
              limitToStock={false}
              selection={selection}
              onSelectionChange={onPick}
              lineExtra={lineExtra}
            />
          </div>
          {otherRows.length > 0 && (
          <>
          <p className="mt-4 text-[10px] font-black uppercase tracking-[0.15em] text-black">Custom items</p>
          <div className="mt-1.5 overflow-x-auto rounded-xl border border-black/10">
            <table className="w-full min-w-[720px] table-fixed text-left text-xs">
              <thead>
                <tr className="bg-[#F7FAFF] text-[9px] font-black uppercase tracking-wider text-black">
                  <th className="w-[38%] px-3 py-2">Item</th>
                  <th className="w-[17%] px-2 py-2">Qty</th>
                  <th className="w-[11%] px-2 py-2">Unit</th>
                  <th className="w-[13%] px-2 py-2 text-right">Rate ₹</th>
                  <th className="w-[13%] px-2 py-2 text-right">Amount</th>
                  <th className="w-[5%] px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {otherRows.map((r) => {
                  const q = Number(r.qtyText) || 0;
                  const rate = Number(r.rateText) || 0;
                  return (
                    <tr key={r.key} className="align-middle">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          {r.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.image_url} alt="" className="h-9 w-9 shrink-0 rounded-md border border-black/10 object-cover" />
                          )}
                          <div className="min-w-0 flex-1">
                            <input className={cell} value={r.name} placeholder="Item name" aria-label="Item name" onChange={(e) => patchRow(r.key, { name: e.target.value })} />
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        {isWeighed(r) ? (
                          <input className={`${cell} text-center`} type="number" min="0" step="any" value={r.qtyText}
                            aria-label={`Quantity of ${r.name || "item"}`} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => patchRow(r.key, { qtyText: e.target.value })} />
                        ) : (
                          // Same [−] qty [+] counter as Billing → Catalog (no stock cap: a quotation takes no stock)
                          <QtyCounter
                            value={Math.max(1, Math.round(Number(r.qtyText) || 1))}
                            max={null}
                            label={`Quantity of ${r.name || "item"}`}
                            onChange={(n) => patchRow(r.key, { qtyText: String(n) })}
                          />
                        )}
                      </td>
                      <td className="px-2 py-2">
                        {r.stock_item_id ? (
                          <span className="flex h-9 items-center text-xs font-bold text-black/80">{unitText(r)}</span>
                        ) : (
                          <input className={cell} value={r.unit || ""} placeholder="pcs" aria-label="Unit" onChange={(e) => patchRow(r.key, { unit: e.target.value })} />
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <input className={`${cell} text-right`} type="number" min="0" step="any" value={r.rateText} aria-label={`Rate of ${r.name || "item"}`}
                          onWheel={(e) => e.currentTarget.blur()} onChange={(e) => patchRow(r.key, { rateText: e.target.value })} />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <span className="flex h-9 items-center justify-end font-mono text-xs font-black text-black">{money(q * rate)}</span>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.name || "item"}`}
                          className="flex h-9 w-8 items-center justify-center rounded-md text-[#DC2626] hover:bg-[#FEE2E2] cursor-pointer">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
          )}

          {/* Discount, GST, notes + totals */}
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={label}>Discount</label>
                  <div className="flex gap-2">
                    <select className={`${box} w-20 cursor-pointer`} value={form.discount_type} onChange={(e) => set("discount_type", e.target.value as "FIXED" | "PERCENT")} aria-label="Discount type">
                      <option value="FIXED">₹</option>
                      <option value="PERCENT">%</option>
                    </select>
                    <input className={`${box} text-right`} type="number" min="0" step="any" value={form.discount_value || ""} placeholder="0"
                      onWheel={(e) => e.currentTarget.blur()} onChange={(e) => set("discount_value", Math.max(0, Number(e.target.value) || 0))} aria-label="Discount" />
                  </div>
                </div>
                <div>
                  <label className={label}>GST</label>
                  <div className="flex gap-2">
                    <div className="flex h-10 flex-1 items-center rounded-lg border border-black/15 bg-white p-0.5">
                      {([false, true] as const).map((on) => (
                        <button key={String(on)} type="button" onClick={() => set("is_gst", on)}
                          className={`h-full flex-1 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer ${form.is_gst === on ? "bg-[#0D47A1] text-white" : "text-black"}`}>
                          {on ? "GST" : "No GST"}
                        </button>
                      ))}
                    </div>
                    {form.is_gst && (
                      <input className={`${box} w-20 text-right`} type="number" min="0" max="28" step="any" value={form.gst_percentage || ""} placeholder="%"
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => set("gst_percentage", Math.max(0, Number(e.target.value) || 0))} aria-label="GST rate %" />
                    )}
                  </div>
                  {form.is_gst && (
                    <div className="mt-2 flex h-9 items-center rounded-lg border border-black/15 bg-white p-0.5">
                      {(["exclusive", "inclusive"] as const).map((m) => (
                        <button key={m} type="button" onClick={() => set("tax_mode", m)}
                          className={`h-full flex-1 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer ${form.tax_mode === m ? "bg-[#0D47A1] text-white" : "text-black"}`}>
                          {m === "exclusive" ? "Add GST to prices" : "Prices include GST"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className={label}>Notes (optional)</label>
                <textarea className={`${box} h-20 resize-y py-2`} value={form.notes || ""} maxLength={2000}
                  placeholder="Delivery time, packing, anything the customer should know" onChange={(e) => set("notes", e.target.value)} />
              </div>
            </div>
            <div className="h-fit rounded-xl border border-black/10 bg-[#F7FAFF] p-4 text-xs">
              <div className="flex justify-between py-0.5"><span className="font-semibold text-black/80">Items ({rows.length})</span><span className="font-mono font-bold">{money(totals.subtotal)}</span></div>
              {totals.manualDiscount > 0 && <div className="flex justify-between py-0.5"><span className="font-semibold text-black/80">Discount</span><span className="font-mono font-bold">-{money(totals.manualDiscount)}</span></div>}
              {form.coupon_code && totals.couponDiscount > 0 && (
                <div className="flex justify-between py-0.5"><span className="font-semibold text-[#0A3780]">Coupon {form.coupon_code} ({Number(form.coupon_percentage) || 0}%)</span><span className="font-mono font-bold text-[#0A3780]">-{money(totals.couponDiscount)}</span></div>
              )}
              {form.is_gst && totals.gstAmount > 0 && (
                <>
                  <div className="flex justify-between py-0.5"><span className="font-semibold text-black/80">Taxable value</span><span className="font-mono font-bold">{money(totals.taxableAmount)}</span></div>
                  <div className="flex justify-between py-0.5"><span className="font-semibold text-black/80">CGST {totals.gstPercent / 2}%</span><span className="font-mono font-bold">{money(totals.cgst)}</span></div>
                  <div className="flex justify-between py-0.5"><span className="font-semibold text-black/80">SGST {totals.gstPercent / 2}%</span><span className="font-mono font-bold">{money(totals.sgst)}</span></div>
                </>
              )}
              <div className="mt-2 flex justify-between border-t border-black/10 pt-2 text-sm">
                <span className="font-black text-black">Total</span>
                <span className="font-mono font-black text-[#0D47A1]">{money(totals.grandTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
