"use client";

import React, { useState } from "react";
import { Plus, Trash2, Info, ChevronDown } from "lucide-react";
import type { ProductVariant, StockItemInput } from "@/lib/types";
import LooseTrackingSection from "@/app/components/inventory/LooseTracking";
import {
  FIXED_STEPS,
  MAX_FIXED_ROWS,
  defaultFixedStep,
  fitFixedStep,
  generateFixedQuantities,
  LOOSE_UNITS,
  PACK_SIZE_UNITS,
  PACK_TYPES,
  fixedPriceSummary,
  formatBaseQty,
  measureOf,
  packLabel,
  parseNonNegative,
  parsePositive,
  toBase,
  unitLabel,
  type Unit,
} from "@/lib/inventory";

// Same look as the rest of the product form.
const pfLabel = "block text-[9px] font-black text-black uppercase tracking-wider mb-1.5";
const pfInput =
  "w-full bg-white border border-black/10 focus:border-[#64B5F6] focus:ring-2 focus:ring-[#64B5F6]/15 rounded-xl px-3 py-2.5 text-xs font-semibold text-black placeholder:text-black/65 focus:outline-none transition-colors disabled:cursor-not-allowed disabled:bg-black/[0.03] disabled:text-black/65";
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
  step: number; // fixed list step, base units (mg / ml)
  fixedPrices: Record<string, string>; // qty in base units -> typed price
};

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
};

export type OptionsDraft = { mode: SellMode; loose: LooseDraft; packs: PackDraft[] };

const newKey = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const emptyLoose = (): LooseDraft => ({
  unit: "kg",
  opening: "",
  cost: "",
  price: "",
  alert: "",
  showInBilling: true,
  pricingMode: "FIXED",
  step: defaultFixedStep("kg"),
  fixedPrices: {},
});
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
});
export const emptyOptionsDraft = (): OptionsDraft => ({ mode: "LOOSE", loose: emptyLoose(), packs: [emptyPack()] });

const str = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "" : String(Number(n)));

/** Picks the step that lists a saved price table: the smallest step all saved quantities are multiples of. */
function stepFromTiers(tiers: { qtyBase: number }[], unit: Unit): number {
  const m = measureOf(unit);
  if (!tiers.length || m === "COUNT") return defaultFixedStep(unit);
  const steps = FIXED_STEPS[m];
  const fits = (st: number) => tiers.every((t) => Math.abs(t.qtyBase / st - Math.round(t.qtyBase / st)) < 1e-9);
  const smallest = Math.min(...tiers.map((t) => t.qtyBase));
  const candidate = [...steps].reverse().find((st) => st <= smallest && fits(st));
  return candidate ?? defaultFixedStep(unit);
}

/** Quantity used to build the fixed price list: opening quantity for a new item, current stock for a saved one. */
export function fixedAvailableBase(l: LooseDraft): number {
  if (l.id) return Number(l.stockBase) || 0;
  const n = parseNonNegative(l.opening);
  return n === null ? 0 : toBase(n, l.unit);
}

/** The quantity step in use: the chosen one, or a smaller one when the stock is below it. */
export function fixedStep(l: LooseDraft): number {
  return fitFixedStep(fixedAvailableBase(l), l.step, measureOf(l.unit) === "VOLUME" ? "VOLUME" : "WEIGHT");
}

/** Rows of the fixed price list: generated quantities plus any priced quantity outside them (never dropped silently). */
export function fixedRows(l: LooseDraft): { qtyBase: number; extra: boolean }[] {
  const generated = generateFixedQuantities(fixedAvailableBase(l), fixedStep(l));
  const gen = new Set(generated.map(String));
  const extras = Object.entries(l.fixedPrices)
    .filter(([q, p]) => p.trim() !== "" && !gen.has(q))
    .map(([q]) => Number(q))
    .filter((q) => q > 0);
  return [
    ...generated.map((q) => ({ qtyBase: q, extra: false })),
    ...extras.map((q) => ({ qtyBase: q, extra: true })),
  ].sort((a, b) => a.qtyBase - b.qtyBase);
}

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
        step: stepFromTiers(looseV.priceTiers || [], (looseV.unit || "kg") as Unit),
        fixedPrices: Object.fromEntries((looseV.priceTiers || []).map((t) => [String(t.qtyBase), str(t.price)])),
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
    const pricedCount = Object.values(l.fixedPrices).filter((v) => v.trim() !== "").length;
    // An item saved with a per-kg / per-L rate keeps it until fixed prices are entered for it.
    const keepPerUnit = Boolean(l.id) && l.pricingMode === "PER_UNIT" && pricedCount === 0;
    const pricingMode: "PER_UNIT" | "FIXED" = keepPerUnit ? "PER_UNIT" : "FIXED";
    if (pricingMode === "FIXED") {
      tiers = [];
      for (const [q, raw] of Object.entries(l.fixedPrices)) {
        if (!raw.trim()) continue;
        const qty = Number(q);
        const label = formatBaseQty(qty, measureOf(l.unit));
        const n = parseNonNegative(raw);
        if (n === null || n <= 0) return { error: `Fixed price for ${label} must be more than 0.` };
        if (n > 99999999.99) return { error: `Fixed price for ${label} is above the ₹99,999,999.99 limit.` };
        if (!(qty > 0)) return { error: "A fixed quantity must be more than 0." };
        tiers.push({ qty_base: qty, price: Math.round(n * 100) / 100 });
      }
      if (tiers.length === 0) return { error: "Enter a selling price for at least one fixed quantity." };
      tiers.sort((a, b) => a.qty_base - b.qty_base);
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
    const filled = draft.packs.filter((p) => p.id || p.size.trim() || p.price.trim() || p.opening.trim());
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

/** Quantity -> price list for loose stock sold at fixed quantities (10 g, 20 g, ...). */
function FixedPriceTable({ l, setLoose }: { l: LooseDraft; setLoose: (patch: Partial<LooseDraft>) => void }) {
  const m = measureOf(l.unit);
  const measure = m === "VOLUME" ? "VOLUME" : "WEIGHT";
  const available = fixedAvailableBase(l);
  const rows = fixedRows(l);
  const step = fixedStep(l);
  const capped = available > 0 && Math.floor(available / step + 1e-9) > MAX_FIXED_ROWS;
  const setPrice = (q: number, v: string) => setLoose({ fixedPrices: { ...l.fixedPrices, [String(q)]: v } });
  const dropPrice = (q: number) => {
    const { [String(q)]: _gone, ...rest } = l.fixedPrices; // eslint-disable-line @typescript-eslint/no-unused-vars
    setLoose({ fixedPrices: rest });
  };
  const priced = rows.filter((r) => (l.fixedPrices[String(r.qtyBase)] || "").trim() !== "").length;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <label className={pfLabel}>Quantity steps</label>
          <select
            className={`${pfInput} font-bold cursor-pointer`}
            value={step}
            onChange={(e) => setLoose({ step: Number(e.target.value) })}
          >
            {FIXED_STEPS[measure].map((st) => (
              <option key={st} value={st}>Every {formatBaseQty(st, measure)}</option>
            ))}
          </select>
        </div>
        <p className="pb-2 text-[10px] font-semibold text-black/70">
          {available > 0
            ? `Up to ${formatBaseQty(available, measure)} (${l.id ? "current stock" : "opening quantity"}). ${priced} of ${rows.length} priced.`
            : l.id
              ? "No stock right now, so no new quantities are listed. Saved prices stay."
              : "Enter the opening quantity to list the quantities."}
        </p>
      </div>

      {rows.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-xl border border-black/10 bg-white">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 border-b border-black/10 bg-[#EAF3FF] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-[#0A3780]">
            <span>Quantity</span>
            <span>Selling Price</span>
            <span className="w-7" />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-black/5">
            {rows.map((r) => (
              <div key={r.qtyBase} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 px-3 py-1.5">
                <span className="text-xs font-black text-black">
                  {formatBaseQty(r.qtyBase, measure)}
                  {r.extra && (
                    <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800" title="Not in the current steps or above the available quantity">
                      kept
                    </span>
                  )}
                </span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-black/65">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Enter price"
                    aria-label={`Selling price for ${formatBaseQty(r.qtyBase, measure)}`}
                    className={`${pfInput} py-1.5 pl-7 font-bold`}
                    value={l.fixedPrices[String(r.qtyBase)] ?? ""}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setPrice(r.qtyBase, e.target.value)}
                  />
                </div>
                {r.extra ? (
                  <button
                    type="button"
                    onClick={() => dropPrice(r.qtyBase)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA] cursor-pointer"
                    title="Remove this quantity"
                    aria-label={`Remove ${formatBaseQty(r.qtyBase, measure)}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span className="w-7" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <p className={pfHint}>
        Billing offers only the quantities that have a price; leave a quantity blank if you do not sell it.
        {capped ? ` Showing the first ${MAX_FIXED_ROWS}; pick a bigger step to list larger quantities.` : ""}
      </p>
    </div>
  );
}

/** Sections 2 + 3 of the product form: how the product is sold, with pricing and stock per option. */
export default function SellingOptionsEditor({
  draft,
  onChange,
  section,
  isEdit,
}: {
  draft: OptionsDraft;
  onChange: (next: OptionsDraft) => void;
  section: (n: string, title: string, sub?: string) => React.ReactNode;
  isEdit: boolean;
}) {
  const setLoose = (patch: Partial<LooseDraft>) => onChange({ ...draft, loose: { ...draft.loose, ...patch } });
  const setPack = (key: string, patch: Partial<PackDraft>) =>
    onChange({ ...draft, packs: draft.packs.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const addPack = () => onChange({ ...draft, packs: [...draft.packs, emptyPack()] });
  const removePack = (key: string) => onChange({ ...draft, packs: draft.packs.filter((p) => p.key !== key) });

  const l = draft.loose;
  const lu = unitLabel(l.unit);
  const [priceOpen, setPriceOpen] = useState(false);
  const pricedTiers = Object.entries(l.fixedPrices)
    .map(([q, p]) => ({ qtyBase: Number(q), price: parseNonNegative(p) ?? 0 }))
    .filter((t) => t.qtyBase > 0 && t.price > 0);

  // A new unit re-lists the fixed quantities. Prices stay with their quantity within weight or volume;
  // moving between weight and volume would mislabel them, so that asks first.
  const changeUnit = (unit: Unit) => {
    const priced = Object.values(l.fixedPrices).some((p) => p.trim() !== "");
    if (measureOf(unit) !== measureOf(l.unit) && priced) {
      if (!window.confirm("Switching between weight and volume clears the fixed prices you entered. Continue?")) return;
      setLoose({ unit, step: defaultFixedStep(unit), fixedPrices: {} });
      return;
    }
    setLoose({ unit, step: defaultFixedStep(unit) });
  };

  return (
    <>
      {/* 2. How it is sold */}
      <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
        {section("2", "Selling Type", "Loose by weight / volume, or ready packs")}
        <div className="grid grid-cols-2 gap-2">
          {([
            ["LOOSE", "Loose", "Weighed or measured at the counter"],
            ["PACKAGED", "Packaged", "Sold as packets / bottles"],
          ] as const).map(([mode, title, sub]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...draft, mode, packs: draft.packs.length ? draft.packs : [emptyPack()] })}
              className={`rounded-xl border-2 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                draft.mode === mode ? "border-[#0D47A1] bg-[#EAF3FF]" : "border-black/10 bg-white hover:border-[#64B5F6]"
              }`}
            >
              <p className={`text-[11px] font-black uppercase tracking-wider ${draft.mode === mode ? "text-[#0D47A1]" : "text-black"}`}>{title}</p>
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
            {section("3", "Loose Stock", "Weighed or measured at the counter; never gets a barcode")}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-black/65">In billing</span>
              <Toggle on={l.showInBilling} onChange={(v) => setLoose({ showInBilling: v })} label="Show loose in billing" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className={pfLabel}>Measurement Unit</label>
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
              <label className={pfLabel}>{l.id ? "Current Stock" : `Opening Quantity (${lu})`}</label>
              {l.id ? (
                <div className="w-full rounded-xl border border-[#64B5F6]/40 bg-[#EAF3FF] px-3 py-2.5 text-xs font-black text-black">
                  {formatBaseQty(l.stockBase ?? 0, measureOf(l.unit))}
                </div>
              ) : (
                <input type="number" min="0" step="any" placeholder="0" className={`${pfInput} font-bold`} value={l.opening}
                  onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ opening: e.target.value })} />
              )}
            </div>
            <div>
              <label className={pfLabel}>Cost Price / {lu} (₹)</label>
              <input type="number" min="0" step="any" placeholder="0.00" className={pfInput} value={l.cost}
                onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ cost: e.target.value })} />
            </div>
            <div>
              <label className={pfLabel}>
                Selling Price <span className="text-[#DC2626]">*</span>
              </label>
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
              <label className={pfLabel}>Low Stock ({lu})</label>
              <input type="number" min="0" step="any" placeholder="0" className={pfInput} value={l.alert}
                onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setLoose({ alert: e.target.value })} />
            </div>
          </div>

          {/* Selling Price (Fixed): opens under the row when the Selling Price field is clicked */}
          {priceOpen && (
            <div className="mt-3 rounded-xl border border-[#64B5F6]/40 bg-[#F7FAFF] p-3">
              <p className={`${pfLabel} mb-0 text-[#0A3780]`}>Selling Price · Fixed</p>
              {l.pricingMode === "PER_UNIT" && l.id && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#64B5F6]/40 bg-white px-3 py-2 text-[11px] font-semibold text-[#0A3780]">
                  <Info className="w-3.5 h-3.5 mt-px shrink-0" />
                  {`This product is still sold at ₹${l.price || "0"} per ${lu} (the old way). Enter fixed prices below to switch it; until then billing keeps using the old rate.`}
                </p>
              )}
              <FixedPriceTable l={l} setLoose={setLoose} />
            </div>
          )}

          <p className={pfHint}>
            {l.id
              ? "Stock changes go through Adjust Stock so every change is logged. The unit is fixed once saved."
              : "Loose stock never gets a barcode."}
          </p>
        </section>
      )}

      {/* 4. Loose Product Tracking: how each loose sale's cost, profit and stock are worked out */}
      {draft.mode !== "PACKAGED" && (
        <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          {section("4", "Loose Product Tracking", "Cost and stock are worked out automatically on every bill")}
          <LooseTrackingSection loose={l} />
        </section>
      )}

      {/* 3b. Packages */}
      {draft.mode !== "LOOSE" && (
        <section className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          {section(draft.mode === "BOTH" ? "5" : "3", "Package Sizes", "Each size is its own sellable item with its own pack count")}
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
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <div>
                      <label className={pfLabel}>Size *</label>
                      <input type="number" min="0" step="any" placeholder="100" className={`${pfInput} font-bold`} value={p.size}
                        disabled={Boolean(p.id) && (p.stockBase ?? 0) > 0}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { size: e.target.value })} />
                    </div>
                    <div>
                      <label className={pfLabel}>Unit</label>
                      <select className={`${pfInput} cursor-pointer`} value={p.unit}
                        disabled={Boolean(p.id) && (p.stockBase ?? 0) > 0}
                        onChange={(e) => setPack(p.key, { unit: e.target.value as Unit })}>
                        {PACK_SIZE_UNITS.map((u) => (
                          <option key={u} value={u}>{unitLabel(u)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={pfLabel}>Pack Type</label>
                      <select className={`${pfInput} cursor-pointer`} value={p.packType} onChange={(e) => setPack(p.key, { packType: e.target.value })}>
                        {PACK_TYPES.map((t) => (
                          <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={pfLabel}>{p.id ? "Stock (packs)" : "Opening Packs"}</label>
                      {p.id ? (
                        <div className="w-full rounded-xl border border-[#64B5F6]/40 bg-[#EAF3FF] px-3 py-2.5 text-xs font-black text-black">
                          {Math.round(p.stockBase ?? 0)}
                        </div>
                      ) : (
                        <input type="number" min="0" step="1" placeholder="0" className={`${pfInput} font-bold`} value={p.opening}
                          onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { opening: e.target.value })} />
                      )}
                    </div>
                    <div>
                      <label className={pfLabel}>Cost / pack (₹)</label>
                      <input type="number" min="0" step="any" placeholder="0.00" className={pfInput} value={p.cost}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { cost: e.target.value })} />
                    </div>
                    <div>
                      <label className={pfLabel}>Selling / pack (₹) *</label>
                      <input type="number" min="0" step="any" placeholder="0.00" className={`${pfInput} font-bold`} value={p.price}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { price: e.target.value })} />
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label className={pfLabel}>Name (optional)</label>
                      <input type="text" placeholder="Shown instead of the size, e.g. Gift Box" className={pfInput} value={p.label}
                        onChange={(e) => setPack(p.key, { label: e.target.value })} />
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label className={pfLabel}>Low Stock Alert (packs)</label>
                      <input type="number" min="0" step="1" placeholder="0" className={pfInput} value={p.alert}
                        onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPack(p.key, { alert: e.target.value })} />
                    </div>
                  </div>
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
