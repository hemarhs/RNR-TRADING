"use client";

import React, { useState } from "react";
import { L } from "@/app/components/i18n/LangToggle";
import type { UiLang } from "@/lib/i18n";
import { flushSync } from "react-dom";
import { Plus, Trash2, Info, ChevronDown, CornerDownLeft } from "lucide-react";
import type { ProductVariant, StockItemInput } from "@/lib/types";
import VariantImageField from "@/app/components/inventory/VariantImageField";
import {
  LOOSE_UNITS,
  PACK_SIZE_UNITS,
  PACK_TYPES,
  fixedPriceSummary,
  formatBaseQty,
  fromBase,
  measureOf,
  packLabel,
  parseNonNegative,
  parsePositive,
  priceRowsToTiers,
  toBase,
  unitLabel,
  type Unit,
} from "@/lib/inventory";

// Same look as the rest of the product form.
// Labels reserve two lines and sit on the input, so a label that wraps ("Opening (packs)")
// never pushes its box lower than the others in the row. Every box is the same height.
const pfLabel = "flex min-h-[24px] items-end text-[9px] font-black leading-tight text-black uppercase tracking-wider mb-1.5";
const pfInput =
  "w-full h-10 bg-white border border-black/10 focus:border-[#64B5F6] focus:ring-2 focus:ring-[#64B5F6]/15 rounded-xl px-3 py-2 text-xs font-semibold text-black placeholder:text-black/65 focus:outline-none transition-colors disabled:cursor-not-allowed disabled:bg-black/[0.03] disabled:text-black/65";
const pfHint = "text-[9px] text-black/65 font-semibold mt-1";

/** BOTH only appears for products saved before "Both" was removed; new products pick one. */
export type SellMode = "LOOSE" | "PACKAGED" | "BOTH";

export type LooseDraft = {
  id?: string;
  unit: Unit;
  opening: string;
  cost: string;
  price: string;
  alert: string; // in `unit`
  showInBilling: boolean;
  stockBase?: number; // existing option: current stock (read-only here)
  pricingMode: "PER_UNIT" | "FIXED"; // PER_UNIT only on loose items saved before fixed prices became the only option
  priceRows: PriceRow[]; // fixed prices: quantity (in `unit`) + its own selling price
};

/** One quantity + price row of a loose item (quantity typed in the item's unit). */
export type PriceRow = { key: string; qty: string; price: string; imageUrl: string | null };

export type PackDraft = {
  key: string;
  id?: string;
  size: string;
  unit: Unit;
  packType: string;
  label: string;
  opening: string;
  cost: string;
  price: string;
  alert: string; // packs
  showInBilling: boolean;
  stockBase?: number;
  barcode?: string | null;
  imageUrl: string | null; // this package size's own photo (Storage link)
};

export type OptionsDraft = { mode: SellMode; loose: LooseDraft; packs: PackDraft[] };

export const newKey = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const emptyLoose = (): LooseDraft => ({
  unit: "kg",
  opening: "",
  cost: "",
  price: "",
  alert: "",
  showInBilling: true,
  pricingMode: "FIXED",
  priceRows: [emptyPriceRow()],
});
export const emptyPriceRow = (): PriceRow => ({ key: newKey(), qty: "", price: "", imageUrl: null });
export const emptyPack = (): PackDraft => ({
  key: newKey(),
  size: "",
  unit: "g",
  packType: "packet",
  label: "",
  opening: "",
  cost: "",
  price: "",
  alert: "",
  showInBilling: true,
  imageUrl: null,
});
export const emptyOptionsDraft = (): OptionsDraft => ({ mode: "LOOSE", loose: emptyLoose(), packs: [emptyPack()] });

const str = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "" : String(Number(n)));

/** Builds the form draft from a product's saved selling options. */
export function draftFromVariants(variants: ProductVariant[] | undefined): OptionsDraft {
  const list = variants || [];
  const looseV = list.find((v) => v.sellType === "LOOSE");
  const packsV = list.filter((v) => v.sellType !== "LOOSE");
  const mode: SellMode = looseV && packsV.length ? "BOTH" : looseV ? "LOOSE" : "PACKAGED";
  const loose: LooseDraft = looseV
    ? {
        id: looseV.id,
        unit: looseV.unit || "kg",
        opening: "",
        cost: str(looseV.cost),
        price: str(looseV.price),
        alert: looseV.lowStockAlert ? str(looseV.lowStockAlert) : "",
        showInBilling: looseV.showInBilling !== false,
        stockBase: looseV.stockBase ?? 0,
        pricingMode: looseV.pricingMode === "FIXED" ? "FIXED" : "PER_UNIT",
        priceRows: [
          ...[...(looseV.priceTiers || [])]
            .sort((a, b) => a.qtyBase - b.qtyBase)
            .map((t) => ({ key: newKey(), qty: str(Math.round(fromBase(t.qtyBase, (looseV.unit || "kg") as Unit) * 1000) / 1000), price: str(t.price), imageUrl: t.imageUrl || null })),
          emptyPriceRow(),
        ],
      }
    : emptyLoose();
  const packs: PackDraft[] = packsV.length
    ? packsV.map((v) => ({
        key: v.id,
        id: v.id,
        size: str(v.packSize ?? 1),
        unit: v.unit || "piece",
        packType: (v.packType || "packet").toLowerCase(),
        label: v.label || "",
        opening: "",
        cost: str(v.cost),
        price: str(v.price),
        alert: v.lowStockAlert ? str(v.lowStockAlert) : "",
        showInBilling: v.showInBilling !== false,
        stockBase: v.stockBase ?? 0,
        barcode: v.barcode || null,
        imageUrl: v.imageUrl || null,
      }))
    : [emptyPack()];
  return { mode, loose, packs };
}

/** Checks the draft and turns it into what the database function takes (base units). */
export function draftToStockItems(draft: OptionsDraft): { items?: StockItemInput[]; error?: string } {
  const items: StockItemInput[] = [];
  const money = (raw: string, what: string, required: boolean): number | string => {
    if (!raw.trim()) return required ? `Enter the ${what}.` : 0;
    const n = parseNonNegative(raw);
    if (n === null) return `The ${what} must be a number of 0 or more.`;
    if (required && n <= 0) return `The ${what} must be more than 0.`;
    if (n > 99999999.99) return `The ${what} is above the ₹99,999,999.99 limit.`;
    return Math.round(n * 100) / 100;
  };

  if (draft.mode !== "PACKAGED") {
    const l = draft.loose;
    if (!LOOSE_UNITS.includes(l.unit)) return { error: "Loose stock is sold by weight or volume: pick mg, g, kg, ml or L." };
    let price: number | string = 0;
    let tiers: { qty_base: number; price: number }[] | undefined;
    const parsed = priceRowsToTiers(l.priceRows, l.unit);
    if (parsed.error) return { error: `Loose selling price · ${parsed.error}` };
    const photoOnly = l.priceRows.findIndex((r) => r.imageUrl && !r.qty.trim() && !r.price.trim());
    if (photoOnly >= 0) return { error: `Loose selling price · Row ${photoOnly + 1}: enter the quantity and price for this image, or remove the image.` };
    // An item saved with a per-kg / per-L rate keeps it until fixed prices are entered for it.
    const keepPerUnit = Boolean(l.id) && l.pricingMode === "PER_UNIT" && (parsed.tiers?.length ?? 0) === 0;
    const pricingMode: "PER_UNIT" | "FIXED" = keepPerUnit ? "PER_UNIT" : "FIXED";
    if (pricingMode === "FIXED") {
      tiers = parsed.tiers || [];
      if (tiers.length === 0) return { error: "Enter at least one quantity and its selling price for the loose stock." };
      // Kept per unit as well (smallest quantity's rate) for stock value and older screens.
      price = Math.round((tiers[0].price / (tiers[0].qty_base / toBase(1, l.unit))) * 100) / 100;
    } else {
      price = money(l.price, `loose selling price (per ${unitLabel(l.unit)})`, true);
      if (typeof price === "string") return { error: price };
    }
    const cost = money(l.cost, `loose cost price (per ${unitLabel(l.unit)})`, false);
    if (typeof cost === "string") return { error: cost };
    const opening = parseNonNegative(l.opening);
    if (!l.id && opening === null) return { error: "Loose opening quantity must be 0 or more." };
    const alert = parseNonNegative(l.alert);
    if (alert === null) return { error: "Loose low-stock alert must be 0 or more." };
    items.push({
      id: l.id,
      sell_type: "LOOSE",
      unit: l.unit,
      cost_price: cost,
      selling_price: price,
      low_stock_qty: toBase(alert, l.unit),
      opening_qty: l.id ? undefined : toBase(opening || 0, l.unit),
      show_in_billing: l.showInBilling,
      sort_order: 0,
      pricing_mode: pricingMode,
      price_tiers: tiers,
    });
  }

  if (draft.mode !== "LOOSE") {
    const seen = new Set<string>();
    const filled = draft.packs.filter((p) => p.id || p.size.trim() || p.price.trim() || p.opening.trim() || p.imageUrl);
    if (filled.length === 0) return { error: "Add at least one package size (for example 100 g Packet)." };
    for (const [i, p] of filled.entries()) {
      const name = p.size.trim() ? packLabel(Number(p.size) || 0, p.unit, p.packType) : `Package ${i + 1}`;
      const size = parsePositive(p.size);
      if (size === null) return { error: `${name}: enter a pack size greater than 0.` };
      if (!PACK_SIZE_UNITS.includes(p.unit)) return { error: `${name}: pick the pack size unit.` };
      const price = money(p.price, `selling price per ${p.packType || "pack"} for ${name}`, true);
      if (typeof price === "string") return { error: price };
      const cost = money(p.cost, `cost price per ${p.packType || "pack"} for ${name}`, false);
      if (typeof cost === "string") return { error: cost };
      const opening = parseNonNegative(p.opening);
      if (!p.id && (opening === null || !Number.isInteger(opening))) return { error: `${name}: opening stock must be a whole number of packs.` };
      const alert = parseNonNegative(p.alert);
      if (alert === null || !Number.isInteger(alert)) return { error: `${name}: low-stock alert must be a whole number of packs.` };
      const dupKey = `${toBase(size, p.unit)}|${measureOf(p.unit)}|${p.packType}|${p.label.trim().toLowerCase()}`;
      if (seen.has(dupKey)) return { error: `${name} is listed twice. Give one of them a different size, pack type or name.` };
      seen.add(dupKey);
      items.push({
        id: p.id,
        sell_type: "PACKAGED",
        unit: p.unit,
        pack_size: size,
        pack_type: p.packType || "packet",
        label: p.label.trim() || null,
        cost_price: cost,
        selling_price: price,
        low_stock_qty: alert,
        opening_qty: p.id ? undefined : opening || 0,
        show_in_billing: p.showInBilling,
        sort_order: i + 1,
        image_url: p.imageUrl || null,
      });
    }
  }
  return { items };
}

const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    title={label}
    onClick={() => onChange(!on)}
    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${on ? "bg-[#0D47A1]" : "bg-black/15"}`}
  >
    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
  </button>
);

/**
 * Loose selling prices: one row per quantity the shop sells (1 kg = ₹700, 2 kg = ₹1,300 ...).
 * The admin types only the number; the unit comes from the Measurement Unit. Enter on the price adds the next row.
 */
function PriceRowsEditor({ l, setLoose }: { l: LooseDraft; setLoose: (patch: Partial<LooseDraft>) => void }) {
  const lu = unitLabel(l.unit);
  const rows = l.priceRows.length ? l.priceRows : [emptyPriceRow()];
  const [imgErr, setImgErr] = useState<Record<string, string>>({});
  const setRowImgErr = (key: string, msg: string | null) =>
    setImgErr((prev) => {
      const next = { ...prev };
      if (msg) next[key] = msg;
      else delete next[key];
      return next;
    });
  // Focus moves at once (no delay) so fast typing after Enter never lands in the wrong box.
  const focusCell = (key: string, cell: "qty" | "price") => document.getElementById(`price-row-${cell}-${key}`)?.focus();
  const addRowAndFocus = () => {
    const fresh = emptyPriceRow();
    flushSync(() => setLoose({ priceRows: [...rows, fresh] }));
    focusCell(fresh.key, "qty");
  };
  const setRow = (key: string, patch: Partial<PriceRow>) =>
    setLoose({ priceRows: rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  const removeRow = (key: string) => {
    const left = rows.filter((r) => r.key !== key);
    setLoose({ priceRows: left.length ? left : [emptyPriceRow()] });
  };
  // Same quantity typed twice (2 kg and 2000 g count as the same), shown on the row before saving.
  const baseOf = (r: PriceRow) => {
    const q = parsePositive(r.qty);
    return q === null ? null : toBase(q, l.unit);
  };
  const dupKeys = new Set<string>();
  rows.forEach((r, i) => {
    const b = baseOf(r);
    if (b !== null && rows.some((o, j) => j < i && baseOf(o) === b)) dupKeys.add(r.key);
  });
  const rowProblem = (r: PriceRow): string | null => {
    const q = r.qty.trim();
    const p = r.price.trim();
    if (!q && !p) return null;
    if (q && parsePositive(q) === null) return "Quantity must be above 0";
    if (p && parsePositive(p) === null) return "Price must be above ₹0";
    if (dupKeys.has(r.key)) return "This quantity is already listed";
    return null;
  };
  const rowLabel = (r: PriceRow, i: number) => {
    const q = parsePositive(r.qty);
    return q === null ? `row ${i + 1}` : `${q} ${lu}`;
  };
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>, r: PriceRow, cell: "qty" | "price") => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // never submit the product form
    if (cell === "qty") {
      focusCell(r.key, "price");
      return;
    }
    if (parsePositive(r.qty) === null || parsePositive(r.price) === null || dupKeys.has(r.key)) return;
    const idx = rows.findIndex((x) => x.key === r.key);
    const next = rows[idx + 1];
    if (next) {
      focusCell(next.key, "qty");
      return;
    }
    addRowAndFocus();
  };

  return (
    <div className="mt-3">
      <div className="overflow-hidden rounded-xl border border-black/10 bg-white">
        <div className="grid grid-cols-[58px_minmax(0,1fr)_3rem_minmax(0,1.3fr)_2rem] items-center gap-2 border-b border-black/10 bg-[#EAF3FF] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-[#0A3780]">
          <span>Image</span>
          <span>Quantity</span>
          <span>Unit</span>
          <span>Selling Price</span>
          <span />
        </div>
        <div className="divide-y divide-black/5">
          {rows.map((r, i) => {
            const problem = rowProblem(r);
            return (
              <div key={r.key} className="px-3 py-1.5">
                <div className="grid grid-cols-[58px_minmax(0,1fr)_3rem_minmax(0,1.3fr)_2rem] items-center gap-2">
                  <VariantImageField
                    value={r.imageUrl}
                    label={rowLabel(r, i)}
                    onChange={(url) => setRow(r.key, { imageUrl: url })}
                    onError={(msg) => setRowImgErr(r.key, msg)}
                  />
                  <input
                    id={`price-row-qty-${r.key}`}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    placeholder={l.unit === "kg" || l.unit === "l" ? "1" : "100"}
                    aria-label={`Quantity ${i + 1} in ${lu}`}
                    className={`${pfInput} py-1.5 font-bold ${problem && (dupKeys.has(r.key) || parsePositive(r.qty) === null) && r.qty.trim() ? "border-[#DC2626]" : ""}`}
                    value={r.qty}
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={(e) => onEnter(e, r, "qty")}
                    onChange={(e) => setRow(r.key, { qty: e.target.value })}
                  />
                  <span className="rounded-lg bg-[#EAF3FF] px-2 py-1.5 text-center text-xs font-black text-[#0A3780]">{lu}</span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-black/65">₹</span>
                    <input
                      id={`price-row-price-${r.key}`}
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      placeholder="Enter price"
                      aria-label={`Selling price for row ${i + 1}`}
                      className={`${pfInput} py-1.5 pl-7 font-bold`}
                      value={r.price}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={(e) => onEnter(e, r, "price")}
                      onChange={(e) => setRow(r.key, { price: e.target.value })}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(r.key)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA] cursor-pointer"
                    title="Delete this row"
                    aria-label={`Delete row ${i + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {problem && <p className="mt-1 text-[10px] font-bold text-[#DC2626]">{problem}</p>}
                {imgErr[r.key] && <p className="mt-1 text-[10px] font-bold text-[#DC2626]" role="alert">{imgErr[r.key]}</p>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-[10px] font-semibold text-black/70">
          <CornerDownLeft className="h-3 w-3" /> Press Enter after the price to add the next quantity.
        </p>
        <button
          type="button"
          onClick={addRowAndFocus}
          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#64B5F6]/70 bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#0A3780] hover:bg-[#EAF3FF] cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Add row
        </button>
      </div>
    </div>
  );
}

/** Sections 2 + 3 of the product form: how the product is sold, with pricing and stock per option. */
export default function SellingOptionsEditor({
  draft,
  onChange,
  section,
  isEdit,
  lang = "en",
}: {
  draft: OptionsDraft;
  onChange: (next: OptionsDraft) => void;
  section: (n: string, title: React.ReactNode, sub?: string) => React.ReactNode;
  isEdit: boolean;
  /** English / தமிழ் for the fixed labels only (Inventory → Add New Product switch). */
  lang?: UiLang;
}) {
  const setLoose = (patch: Partial<LooseDraft>) => onChange({ ...draft, loose: { ...draft.loose, ...patch } });
  const setPack = (key: string, patch: Partial<PackDraft>) =>
    onChange({ ...draft, packs: draft.packs.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const addPack = () => onChange({ ...draft, packs: [...draft.packs, emptyPack()] });
  const [packImgErr, setPackImgErr] = useState<Record<string, string>>({});
  const setPackErr = (key: string, msg: string | null) =>
    setPackImgErr((prev) => {
      const next = { ...prev };
      if (msg) next[key] = msg;
      else delete next[key];
      return next;
    });
  const removePack = (key: string) => onChange({ ...draft, packs: draft.packs.filter((p) => p.key !== key) });

  const l = draft.loose;
  // Tamil labels are longer: give every label in a row the same taller space so the boxes stay level.
  const lbl = lang === "ta" ? pfLabel.replace("min-h-[24px]", "min-h-[40px]") : pfLabel;
  const lu = unitLabel(l.unit);
  const [priceOpen, setPriceOpen] = useState(false);
  const pricedTiers = l.priceRows
    .map((r) => ({ qtyBase: toBase(parsePositive(r.qty) ?? 0, l.unit), price: parsePositive(r.price) ?? 0 }))
    .filter((t) => t.qtyBase > 0 && t.price > 0);

  // Rows are typed in the unit, so they follow it: 1 kg stays "1" and now reads 1 g. Switching between
  // weight and volume would mislabel prices, so that asks first.
  const changeUnit = (unit: Unit) => {
    const priced = l.priceRows.some((r) => r.qty.trim() !== "" || r.price.trim() !== "");
    if (priced && !window.confirm("Changing the unit changes what each quantity row means (1 kg becomes 1 g). The rows you typed will be cleared. Continue?")) return;
    setLoose({ unit, priceRows: priced ? [emptyPriceRow()] : l.priceRows });
  };

  return (
    <>
      {/* 2. How it is sold */}
      <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
        {section("2", <L lang={lang} k="sellingType">Selling Type</L>, "Loose by weight / volume, or ready packs")}
        <div className="grid grid-cols-2 gap-2">
          {([
            ["LOOSE", "Loose", "Weighed or measured at the counter", "loose"],
            ["PACKAGED", "Packaged", "Sold as packets / bottles", "packaged"],
          ] as const).map(([mode, title, sub, key]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...draft, mode, packs: draft.packs.length ? draft.packs : [emptyPack()] })}
              className={`rounded-xl border-2 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                draft.mode === mode ? "border-[#0D47A1] bg-[#EAF3FF]" : "border-black/10 bg-white hover:border-[#64B5F6]"
              }`}
            >
              <p className={`text-[11px] font-black uppercase tracking-wider ${draft.mode === mode ? "text-[#0D47A1]" : "text-black"}`}><L lang={lang} k={key}>{title}</L></p>
              <p className="text-[9px] font-semibold text-black/65 leading-snug">{sub}</p>
            </button>
          ))}
        </div>
        {draft.mode === "BOTH" && (
          <p className={`${pfHint} flex items-start gap-1 text-[#0A3780]`}>
            <Info className="w-3 h-3 mt-px shrink-0" />
            This product was saved with loose stock and packs together, which is no longer offered for new products. Both
            parts below keep working. Picking Loose or Packaged removes the other part (only when its stock is 0).
          </p>
        )}
      </section>

      {/* 3a. Loose */}
      {draft.mode !== "PACKAGED" && (
        <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            {section("3", <L lang={lang} k="looseStock">Loose Stock</L>, "Weighed or measured at the counter; never gets a barcode")}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-black/65">In billing</span>
              <Toggle on={l.showInBilling} onChange={(v) => setLoose({ showInBilling: v })} label="Show loose in billing" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className={lbl}><span><L lang={lang} k="measurementUnit">Measurement Unit</L></span></label>
              <select
                className={`${pfInput} font-bold cursor-pointer`}
                value={l.unit}
                disabled={Boolean(l.id)}
                onChange={(e) => changeUnit(e.target.value as Unit)}
              >
                <optgroup label="Weight">
                  <option value="mg">Milligram (mg)</option>
                  <option value="g">Gram (g)</option>
                  <option value="kg">Kilogram (kg)</option>
                </optgroup>
                <optgroup label="Volume">
                  <option value="ml">Millilitre (ml)</option>
                  <option value="l">Litre (L)</option>
                </optgroup>
              </select>
            </div>
            <div>
              <label className={lbl}><span>
                {l.id ? <L lang={lang} k="currentStock">Current Stock</L> : <><L lang={lang} k="openingQuantity">Opening Quantity</L> ({lu})</>}
              </span></label>
              {l.id ? (
                <div className="flex h-10 w-full items-center rounded-xl border border-[#64B5F6]/40 bg-[#EAF3FF] px-3 text-xs font-black text-black">
                  {formatBaseQty(l.stockBase ?? 0, measureOf(l.unit))}
                </div>
              ) : (
                <input type="number" min="0" step="any" placeholder="0" className={`${pfInput} font-bold`} value={l.opening}
                  onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ opening: e.target.value })} />
              )}
            </div>
            <div>
              <label className={lbl}><span>{lang === "ta" ? <><L lang={lang} k="costPrice">Cost Price</L> / {lu} (₹)</> : `Cost Price / ${lu} (₹)`}</span></label>
              <input type="number" min="0" step="any" placeholder="0.00" className={pfInput} value={l.cost}
                onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ cost: e.target.value })} />
            </div>
            <div>
              <label className={lbl}><span>
                <L lang={lang} k="sellingPrice">Selling Price</L> <span className="text-[#DC2626]">*</span>
              </span></label>
              <button
                type="button"
                onClick={() => setPriceOpen((o) => !o)}
                aria-expanded={priceOpen}
                title={pricedTiers.length ? fixedPriceSummary(pricedTiers, l.unit) : "Set a price for each quantity"}
                className={`${pfInput} flex items-center justify-between gap-1 text-left cursor-pointer ${priceOpen ? "border-[#64B5F6] ring-2 ring-[#64B5F6]/15" : ""}`}
              >
                <span className={`truncate font-bold ${pricedTiers.length ? "text-black" : "text-black/65"}`}>
                  {pricedTiers.length
                    ? `${pricedTiers.length} price${pricedTiers.length === 1 ? "" : "s"} set`
                    : l.pricingMode === "PER_UNIT" && l.id
                      ? `₹${l.price || "0"} / ${lu}`
                      : "Set prices"}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-[#0D47A1] transition-transform ${priceOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
            <div>
              <label className={lbl}><span><L lang={lang} k="lowStockAlert">Low Stock</L> ({lu})</span></label>
              <input type="number" min="0" step="any" placeholder="0" className={pfInput} value={l.alert}
                onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ alert: e.target.value })} />
            </div>
          </div>

          {/* Selling Price (Fixed): opens under the row when the Selling Price field is clicked */}
          {priceOpen && (
            <div className="mt-3 rounded-xl border border-[#64B5F6]/40 bg-[#F7FAFF] p-3">
              <p className={`${pfLabel} mb-0 text-[#0A3780]`}>Selling Price · each quantity in {lu}</p>
              {l.pricingMode === "PER_UNIT" && l.id && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#64B5F6]/40 bg-white px-3 py-2 text-[11px] font-semibold text-[#0A3780]">
                  <Info className="w-3.5 h-3.5 mt-px shrink-0" />
                  {`This product is still sold at ₹${l.price || "0"} per ${lu} (the old way). Enter quantities and prices below to switch it; until then billing keeps using the old rate.`}
                </p>
              )}
              <PriceRowsEditor l={l} setLoose={setLoose} />
            </div>
          )}

          <p className={pfHint}>
            {l.id
              ? "Stock changes go through Adjust Stock so every change is logged. The unit is fixed once saved."
              : "Loose stock never gets a barcode."}
          </p>
        </section>
      )}

      {/* 3b. Packages */}
      {draft.mode !== "LOOSE" && (
        <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          {section(draft.mode === "BOTH" ? "4" : "3", <L lang={lang} k="packageSizes">Package Sizes</L>, "Each size is its own sellable item with its own pack count")}
          <div className="space-y-2.5">
            {draft.packs.map((p) => {
              const sizeOk = parsePositive(p.size) !== null;
              return (
                <div key={p.key} className="rounded-xl border border-black/5 bg-[#F7FAFF] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-black text-[#0A3780] truncate">
                      {sizeOk ? packLabel(Number(p.size), p.unit, p.packType) : "New package size"}
                      {p.label.trim() ? ` · ${p.label.trim()}` : ""}
                      {p.barcode ? <span className="ml-2 font-mono text-[10px] text-black/65">{p.barcode}</span> : null}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-black uppercase tracking-wider text-black/65">In billing</span>
                      <Toggle on={p.showInBilling} onChange={(v) => setPack(p.key, { showInBilling: v })} label="Show this pack in billing" />
                      <button
                        type="button"
                        onClick={() => removePack(p.key)}
                        disabled={draft.packs.length <= 1 && draft.mode === "PACKAGED"}
                        className="w-7 h-7 flex items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title={(p.stockBase ?? 0) > 0 ? "Bring its stock to 0 with Adjust Stock before removing" : "Remove package size"}
                        aria-label="Remove package size"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-[58px_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.85fr)] gap-2">
                    <div className="col-span-2 sm:col-span-1">
                      <label className={lbl}><span><L lang={lang} k="productImage">Image</L></span></label>
                      <div className="flex h-10 items-center">
                      <VariantImageField
                        value={p.imageUrl}
                        label={sizeOk ? packLabel(Number(p.size), p.unit, p.packType) : "this package size"}
                        onChange={(url) => setPack(p.key, { imageUrl: url })}
                        onError={(msg) => setPackErr(p.key, msg)}
                      />
                      </div>
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="packetSize">Size</L> *</span></label>
                      <input type="number" min="0" step="any" placeholder="100" className={`${pfInput} font-bold`} value={p.size}
                        disabled={Boolean(p.id) && (p.stockBase ?? 0) > 0}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { size: e.target.value })} />
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="unit">Unit</L></span></label>
                      <select className={`${pfInput} cursor-pointer`} value={p.unit}
                        disabled={Boolean(p.id) && (p.stockBase ?? 0) > 0}
                        onChange={(e) => setPack(p.key, { unit: e.target.value as Unit })}>
                        {PACK_SIZE_UNITS.map((u) => (
                          <option key={u} value={u}>{unitLabel(u)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="packType">Pack Type</L></span></label>
                      <select className={`${pfInput} cursor-pointer`} value={p.packType} onChange={(e) => setPack(p.key, { packType: e.target.value })}>
                        {PACK_TYPES.map((t) => (
                          <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={lbl}><span>
                        {p.id ? <><L lang={lang} k="currentStock">Stock</L>{lang === "ta" ? "" : " (packs)"}</> : <L lang={lang} k="openingPacks">Opening (packs)</L>}
                      </span></label>
                      {p.id ? (
                        <div className="flex h-10 w-full items-center rounded-xl border border-[#64B5F6]/40 bg-[#EAF3FF] px-3 text-xs font-black text-black">
                          {Math.round(p.stockBase ?? 0)}
                        </div>
                      ) : (
                        <input type="number" min="0" step="1" placeholder="0" className={`${pfInput} font-bold`} value={p.opening}
                          onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { opening: e.target.value })} />
                      )}
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="costPrice">Cost</L> (₹)</span></label>
                      <input type="number" min="0" step="any" placeholder="0.00" className={pfInput} value={p.cost}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { cost: e.target.value })} />
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="sellingPrice">Selling</L> (₹) *</span></label>
                      <input type="number" min="0" step="any" placeholder="0.00" className={`${pfInput} font-bold`} value={p.price}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { price: e.target.value })} />
                    </div>
                    <div>
                      <label className={lbl}><span><L lang={lang} k="lowStockAlert">Low Stock</L></span></label>
                      <input type="number" min="0" step="1" placeholder="0" className={pfInput} value={p.alert}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { alert: e.target.value })} />
                    </div>
                  </div>
                  {packImgErr[p.key] && <p className="mt-1.5 text-[10px] font-bold text-[#DC2626]" role="alert">{packImgErr[p.key]}</p>}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={addPack}
            className="mt-3 px-4 py-2.5 border border-dashed border-[#64B5F6]/70 bg-white hover:bg-[#EAF3FF] rounded-xl text-[10px] font-black uppercase tracking-wider text-[#0A3780] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Package Size
          </button>
          <p className={`${pfHint} flex items-start gap-1`}>
            <Info className="w-3 h-3 mt-px shrink-0" />
            {isEdit
              ? "Pack counts change through Adjust Stock (supplier delivery, returns). Barcodes are made from Inventory → Barcode."
              : "No barcode is made automatically. After saving, create one when you need it from Inventory → Barcode. Packs without a barcode are still billed by search."}
          </p>
        </section>
      )}
    </>
  );
}
