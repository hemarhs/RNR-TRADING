"use client";

import React, { useRef, useState } from "react";
import { X, PackageOpen, Loader2, AlertCircle, ArrowRight } from "lucide-react";
import { packLooseStock } from "@/app/pos/actions";
import type { ProductVariant } from "@/lib/types";
import { formatBaseQty, measureOf, packingRequirement, sameMeasure, type Unit } from "@/lib/inventory";
import { toast } from "@/lib/toast";

/**
 * Packing: turn part of a product's loose stock into packs of the same product.
 * Ten 100 g packets take 1 kg off loose and add 10 packets. Both sides change together
 * in one database transaction, or not at all.
 */
const newPackKey = () => `pack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default function PackStockModal({
  product,
  actor,
  initialPackId,
  onClose,
  onSuccess,
}: {
  product: { id: string; productId?: string; name: string; variants?: ProductVariant[] };
  actor?: string | null;
  initialPackId?: string | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const loose = (product.variants || []).find((v) => v.sellType === "LOOSE");
  const packs = (product.variants || []).filter(
    (v) => v.sellType === "PACKAGED" && loose?.unit && v.unit && sameMeasure(v.unit as Unit, loose.unit as Unit),
  );
  const [packId, setPackId] = useState<string>(
    initialPackId && packs.some((p) => p.id === initialPackId) ? initialPackId : packs[0]?.id || "",
  );
  const [count, setCount] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // One key per opening of this dialog: a double click or a retry is applied once.
  const keyRef = useRef(newPackKey());

  const pack = packs.find((p) => p.id === packId) || null;
  const n = /^\d+$/.test(count.trim()) ? Number(count.trim()) : 0;
  let need = 0;
  let calcError = "";
  if (loose && pack && n > 0) {
    try {
      need = packingRequirement(n, Number(pack.packSize || 0), pack.unit as Unit, loose.unit as Unit);
    } catch (e) {
      calcError = (e as Error).message;
    }
  }
  const looseBase = loose?.stockBase ?? 0;
  const measure = loose?.unit ? measureOf(loose.unit as Unit) : "WEIGHT";
  const short = need > looseBase;

  const submit = async () => {
    setError("");
    if (!loose || !pack) return setError("This product needs a Loose option and a package size of the same kind (weight or volume).");
    if (!(n > 0)) return setError("Enter how many packs to make (a whole number above 0).");
    if (calcError) return setError(calcError);
    if (short) return setError(`Not enough loose stock: needs ${formatBaseQty(need, measure)}, only ${formatBaseQty(looseBase, measure)} available.`);
    if (!confirming) return setConfirming(true);
    setSaving(true);
    try {
      const res = await packLooseStock({ looseItemId: loose.id, packItemId: pack.id, packs: n, notes: notes.trim() || null, actor, key: keyRef.current });
      if (!res.success) {
        setError(res.error || "Could not pack the stock.");
        setConfirming(false);
        return;
      }
      toast.success(`Packed ${n} × ${pack.name} from ${formatBaseQty(need, measure)} of loose ${product.name}.`);
      onSuccess();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.3)] w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[92dvh]">
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-br from-[#EAF3FF] via-white to-[#DCEBFF] border-b border-[#64B5F6]/30">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D6E8FF] via-[#64B5F6] to-[#0D47A1] text-black flex items-center justify-center">
              <PackageOpen size={17} />
            </span>
            <div>
              <h3 className="text-lg font-black tracking-tight text-black">Pack From Loose</h3>
              <p className="text-[11px] font-semibold text-black/60 truncate max-w-[16rem]">{product.name}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded-xl border border-black/10 bg-white hover:bg-[#0D47A1] hover:text-white transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!loose || packs.length === 0 ? (
            <p className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-3 text-xs font-semibold text-[#92400E]">
              Packing needs a Loose option and at least one package size measured the same way (weight packs from loose weight,
              volume packs from loose volume). Edit the product to add them.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-[9px] font-black uppercase tracking-wider text-black mb-1.5">Package size</label>
                <select
                  value={packId}
                  onChange={(e) => { setPackId(e.target.value); setConfirming(false); }}
                  className="w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none focus:border-[#64B5F6] cursor-pointer"
                >
                  {packs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {Math.round(p.stockBase ?? 0)} in stock
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[9px] font-black uppercase tracking-wider text-black mb-1.5">Number of packs to make</label>
                <input
                  type="number" min="1" step="1" inputMode="numeric" autoFocus placeholder="e.g. 10"
                  value={count}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => { setCount(e.target.value); setConfirming(false); }}
                  className="w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-sm font-black focus:outline-none focus:border-[#64B5F6]"
                />
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-black/10 bg-[#F7FAFF] p-3 text-center">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-wider text-black/50">Loose</p>
                  <p className="text-xs font-black text-black">{formatBaseQty(looseBase, measure)}</p>
                  <p className={`text-[11px] font-black ${short ? "text-[#DC2626]" : "text-[#0D47A1]"}`}>
                    → {formatBaseQty(Math.max(0, looseBase - need), measure)}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-black/40" />
                <div>
                  <p className="text-[9px] font-black uppercase tracking-wider text-black/50">{pack?.name || "Packs"}</p>
                  <p className="text-xs font-black text-black">{Math.round(pack?.stockBase ?? 0)}</p>
                  <p className="text-[11px] font-black text-[#0D47A1]">→ {Math.round(pack?.stockBase ?? 0) + n}</p>
                </div>
              </div>
              {n > 0 && !calcError && (
                <p className="text-[11px] font-semibold text-black/60">
                  Uses <strong className="text-black">{formatBaseQty(need, measure)}</strong> of loose stock. Total stock stays the same.
                </p>
              )}
              <div>
                <label className="block text-[9px] font-black uppercase tracking-wider text-black mb-1.5">Note (optional)</label>
                <input
                  type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Morning packing batch"
                  className="w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-[#64B5F6]"
                />
              </div>
            </>
          )}
          {(error || calcError) && (
            <p className="flex items-start gap-1.5 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error || calcError}
            </p>
          )}
          {confirming && !error && (
            <p className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-xs font-bold text-[#92400E]">
              Confirm: take {formatBaseQty(need, measure)} off loose stock and add {n} × {pack?.name}?
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-black/10 px-5 py-3.5">
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl border border-black/10 text-[11px] font-black uppercase tracking-wider hover:bg-black/5 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={() => void submit()}
            disabled={saving || !loose || packs.length === 0}
            className="px-6 py-2.5 rounded-xl bg-[#0D47A1] hover:bg-[#0A3780] text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirming ? "Confirm Packing" : "Pack"}
          </button>
        </div>
      </div>
    </div>
  );
}
