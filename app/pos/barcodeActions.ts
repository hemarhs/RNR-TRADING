"use server";

import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { friendlyStockError, stockItemToVariant } from "@/lib/dbStore";
import type { SellType } from "@/lib/inventory";

const norm = (code: string | null | undefined) => (code ?? "").trim().toUpperCase();

export type ScannedProduct = {
  product_id: string;
  product_name: string;
  description: string | null;
  price: number;
  stock: number;
  barcode: string;
  category: string | null;
  /** The exact selling option (package size) the code belongs to. */
  stock_item_id?: string | null;
  sell_type?: SellType | null;
  unit?: string | null;
};

/**
 * Finds the selling option for a scanned code. Barcodes live on packaged options only
 * (loose goods never carry one), so a scan always identifies one exact package size.
 */
export async function lookupBarcode(code: string): Promise<ScannedProduct | null> {
  const clean = norm(code);
  if (!clean || !isSupabaseConfigured) return null;
  try {
    const { data: hits, error } = await supabase
      .from("product_stock_items")
      .select("*, products!inner(id, name, description, category, is_active)")
      .eq("is_active", true)
      .eq("sell_type", "PACKAGED")
      .ilike("barcode", clean)
      .limit(1);
    if (!error) {
      const row: any = hits?.[0];
      if (!row || row.products?.is_active === false) return null;
      const v = stockItemToVariant(row);
      return {
        product_id: String(row.product_id),
        product_name: `${String(row.products?.name || "")} – ${v.name}`,
        description: row.products?.description || null,
        price: Number(v.price) || 0,
        stock: v.stock,
        barcode: clean,
        category: row.products?.category || null,
        stock_item_id: v.id,
        sell_type: "PACKAGED",
        unit: (v.packType || "pack").toLowerCase(),
      };
    }

    // Database not updated yet: the older product-level lookup.
    const { data } = await supabase.from("products").select("*").eq("is_active", true).ilike("barcode", clean).limit(1);
    const p = data?.[0];
    return p
      ? {
          product_id: String(p.id),
          product_name: String(p.name || ""),
          description: p.description || null,
          price: Number(p.price || p.offer_price || 0),
          stock: Number(p.stock_quantity ?? p.stock ?? 0),
          barcode: clean,
          category: p.category || null,
        }
      : null;
  } catch (err) {
    console.error("[lookupBarcode] failed:", err);
    return null;
  }
}

/**
 * Saves each item's barcode on its exact package size (an explicit admin action from the
 * Barcode screen - never automatic). Loose options are refused. With `addStock`, that many
 * packs are received into stock and logged as a supplier receipt.
 */
export async function assignBarcodes(
  items: { productId: string; variantId?: string | null; barcode: string; addStock: number; labels: number }[],
  actor?: string | null,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { success: false, error: "Database not connected" };
  try {
    const codes = items.map((i) => norm(i.barcode));
    if (new Set(codes).size !== codes.length) {
      throw new Error("Two items in the list have the same code. Each package size needs its own barcode.");
    }
    for (const item of items) {
      const code = norm(item.barcode);
      if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
        throw new Error(`"${item.barcode}" is not a valid item code (4-32 letters, numbers, - or _).`);
      }
      if (!item.variantId) {
        throw new Error("Pick a package size: barcodes belong to one exact pack, not to the whole product.");
      }
      const { error } = await supabase.rpc("rnr_assign_barcode", { p_item_id: item.variantId, p_barcode: code });
      if (error) throw new Error(friendlyStockError(error));

      const add = Math.max(0, Math.floor(item.addStock || 0));
      if (add > 0) {
        const { error: stockErr } = await supabase.rpc("rnr_adjust_stock", {
          p_item_id: item.variantId,
          p_type: "PURCHASE",
          p_qty: add,
          p_reference: code,
          p_notes: `Received via Barcode Generator (${item.labels} labels)`,
          p_actor: actor || null,
          p_key: null,
        });
        if (stockErr) throw new Error(friendlyStockError(stockErr));
      }
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to save barcodes" };
  }
}
