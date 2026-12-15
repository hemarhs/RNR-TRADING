"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import type { PriceTier } from "@/lib/types";
import { formatBaseQty, measureOf, type Unit } from "@/lib/inventory";

/** One billing entry (a product's selling option) as the billing panel lists it. */
export type PickerEntry = {
  id: string;
  baseId?: string;
  name: string; // "Papaya Powder – Loose"
  variantName?: string; // "Loose", "100 g Packet"
  productName: string; // "Papaya Powder"
  category?: string;
  sellType?: "LOOSE" | "PACKAGED";
  unit?: Unit;
  price?: number;
  priceLabel?: string;
  stockBase?: number;
  stockLabel?: string;
  pricingMode?: "PER_UNIT" | "FIXED";
  priceTiers?: PriceTier[];
};

/** What the cashier ticked: a selling option, plus the fixed quantity for fixed-price loose stock. */
export type PickedItem = { entry: PickerEntry; tier?: PriceTier };

type Choice = { key: string; label: string; price: string; note?: string; disabled?: boolean; pick: PickedItem };

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The ticks a product offers: each fixed loose quantity, a per-weight loose line, or each package size. */
function choicesFor(entries: PickerEntry[]): Choice[] {
  const out: Choice[] = [];
  for (const e of entries) {
    const unit = (e.unit || "kg") as Unit;
    if (e.sellType === "LOOSE" && e.pricingMode === "FIXED" && e.priceTiers?.length) {
      [...e.priceTiers]
        .sort((a, b) => a.qtyBase - b.qtyBase)
        .forEach((t) => {
          const short = (e.stockBase ?? 0) < t.qtyBase;
          out.push({
            key: `${e.id}#${t.id}`,
            label: formatBaseQty(t.qtyBase, measureOf(unit)),
            price: money(t.price),
            note: short ? "Not enough stock" : undefined,
            disabled: short,
            pick: { entry: e, tier: t },
          });
        });
    } else if (e.sellType === "LOOSE") {
      const out0 = (e.stockBase ?? 0) <= 0;
      out.push({
        key: e.id,
        label: "Loose (weigh on the bill)",
        price: e.priceLabel || money(e.price || 0),
        note: out0 ? "Out of stock" : undefined,
        disabled: out0,
        pick: { entry: e },
      });
    } else if (e.sellType === "PACKAGED") {
      const out0 = (e.stockBase ?? 0) <= 0;
      out.push({
        key: e.id,
        label: e.variantName || e.name,
        price: money(e.price || 0),
        note: out0 ? "Out of stock" : e.stockLabel ? `Stock: ${e.stockLabel}` : undefined,
        disabled: out0,
        pick: { entry: e },
      });
    } else {
      out.push({ key: e.id, label: e.variantName || "Item", price: money(e.price || 0), pick: { entry: e } });
    }
  }
  return out;
}

/**
 * "Add Custom Item": pick several products and variants in one go, then add them all to the bill.
 * Each ticked variant becomes its own bill line.
 */
export default function AddItemsPicker({
  entries,
  categories,
  onAdd,
  onCustom,
  onClose,
}: {
  entries: PickerEntry[];
  categories: string[];
  onAdd: (picks: PickedItem[]) => void;
  onCustom: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [picked, setPicked] = useState<Map<string, PickedItem>>(() => new Map());

  // One row per product, its selling options grouped under it.
  const products = useMemo(() => {
    const groups = new Map<string, { id: string; name: string; category: string; types: Set<string>; entries: PickerEntry[] }>();
    for (const e of entries) {
      const id = e.baseId || e.id;
      const g = groups.get(id) || { id, name: e.productName, category: e.category || "General", types: new Set<string>(), entries: [] };
      if (e.sellType) g.types.add(e.sellType === "LOOSE" ? "Loose" : "Packaged");
      g.entries.push(e);
      groups.set(id, g);
    }
    const q = search.trim().toLowerCase();
    return [...groups.values()]
      .filter((g) => (category === "ALL" || g.category === category) && (!q || g.name.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)))
      .map((g) => ({ ...g, choices: choicesFor(g.entries) }));
  }, [entries, search, category]);

  const toggleOpen = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleChoice = (c: Choice) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(c.key)) next.delete(c.key);
      else next.set(c.key, c.pick);
      return next;
    });

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Add items">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-black/10 p-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0D47A1]">Billing</p>
            <h3 className="text-lg font-black text-black">Add Items</h3>
            <p className="text-[11px] font-semibold text-black/70">Open a product, tick the sizes you need, then add them all together.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/10 text-black hover:bg-black/5 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2 border-b border-black/10 p-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/65" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="w-full rounded-lg border border-black/10 bg-white py-2 pl-8 pr-3 text-xs font-semibold text-black focus:border-[#64B5F6] focus:outline-none"
            />
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-black/10 bg-white px-2 py-2 text-xs font-bold text-black focus:border-[#64B5F6] focus:outline-none cursor-pointer"
            aria-label="Category"
          >
            <option value="ALL">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-black/5">
          {products.length === 0 && <p className="p-6 text-center text-xs font-semibold text-black/70">No products match your search.</p>}
          {products.map((g) => {
            const isOpen = open.has(g.id) || (search.trim() !== "" && products.length <= 3);
            const count = g.choices.filter((c) => picked.has(c.key)).length;
            return (
              <div key={g.id}>
                <button
                  type="button"
                  onClick={() => toggleOpen(g.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F7FAFF] cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-black text-black">
                      {g.name}
                      {g.types.size > 0 && <span className="font-bold text-black/65"> ({[...g.types].join(" + ")})</span>}
                    </span>
                    <span className="block text-[10px] font-semibold text-black/65">
                      {g.choices.length} option{g.choices.length === 1 ? "" : "s"} · {g.category}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {count > 0 && <span className="rounded-full bg-[#0D47A1] px-2 py-0.5 text-[10px] font-black text-white">{count}</span>}
                    <ChevronDown className={`h-4 w-4 text-[#0D47A1] transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {isOpen && (
                  <div className="space-y-1 bg-[#F7FAFF] px-4 pb-3 pt-1">
                    {g.choices.map((c) => {
                      const on = picked.has(c.key);
                      return (
                        <label
                          key={c.key}
                          className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${c.disabled ? "cursor-not-allowed border-black/5 bg-white/60 opacity-60" : on ? "cursor-pointer border-[#0D47A1] bg-[#EAF3FF]" : "cursor-pointer border-black/10 bg-white hover:border-[#64B5F6]"}`}
                        >
                          <input type="checkbox" className="sr-only" checked={on} disabled={c.disabled} onChange={() => toggleChoice(c)} />
                          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-[#0D47A1] bg-[#0D47A1] text-white" : "border-black/30 bg-white"}`}>
                            {on && <Check className="h-3 w-3" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-black text-black">{c.label}</span>
                            {c.note && <span className={`block text-[10px] font-semibold ${c.disabled ? "text-[#DC2626]" : "text-black/65"}`}>{c.note}</span>}
                          </span>
                          <span className="shrink-0 text-xs font-black text-[#0D47A1]">{c.price}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 p-3">
          <button
            type="button"
            onClick={onCustom}
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wider text-black hover:bg-black/5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Type a custom item
          </button>
          <div className="flex items-center gap-2">
            {picked.size > 0 && (
              <button type="button" onClick={() => setPicked(new Map())} className="px-2 py-2 text-[10px] font-black uppercase tracking-wider text-black/70 hover:text-black cursor-pointer">
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={picked.size === 0}
              onClick={() => onAdd([...picked.values()])}
              className="rounded-lg bg-[#0D47A1] px-4 py-2 text-[11px] font-black uppercase tracking-wider text-white hover:bg-[#0A3780] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Add Selected Items{picked.size > 0 ? ` (${picked.size})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
