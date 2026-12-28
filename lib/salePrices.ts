/** Retail and wholesale prices of a selling option, as Inventory and the barcode scanner read them. Pure. */
import type { PriceTier, ProductVariant } from './types';
import type { SaleType } from './gst';

export const NOT_CONFIGURED = 'Not configured';

const configured = (n: unknown): number | null => (Number(n) > 0 ? Number(n) : null);

/** The option's own price in one list (per pack, or per kg / L); null when that list has none. */
export const optionPriceIn = (v: Pick<ProductVariant, 'price' | 'wholesalePrice'>, st: SaleType): number | null =>
  configured(st === 'WHOLESALE' ? v.wholesalePrice : v.price);

/** Sold loose in set sizes (1 kg, 2 kg ...), each size with its own price. */
export const hasFixedSizes = (v: ProductVariant): boolean =>
  v.sellType === 'LOOSE' && v.pricingMode === 'FIXED' && Boolean(v.priceTiers?.length || v.wholesaleTiers?.length);

export const tiersIn = (v: ProductVariant, st: SaleType): PriceTier[] =>
  (st === 'WHOLESALE' ? v.wholesaleTiers : v.priceTiers) || [];

/**
 * Every loose size saved for the option, once, smallest first, with its price in the asked list.
 * A size saved only in the other list has price null: the other list's price is never shown in its place.
 */
export function looseSizesIn(v: ProductVariant, st: SaleType): { qtyBase: number; price: number | null; imageUrl: string | null }[] {
  const own = new Map(tiersIn(v, st).map((t) => [t.qtyBase, t]));
  const other = new Map(tiersIn(v, st === 'WHOLESALE' ? 'RETAIL' : 'WHOLESALE').map((t) => [t.qtyBase, t]));
  return [...new Set([...own.keys(), ...other.keys()])]
    .sort((a, b) => a - b)
    .map((qtyBase) => ({
      qtyBase,
      price: configured(own.get(qtyBase)?.price),
      imageUrl: own.get(qtyBase)?.imageUrl || other.get(qtyBase)?.imageUrl || null,
    }));
}

/** The price lists a scanned pack can be sold from: both = ask, one = use it, none = no price is set. */
export function scanSaleTypes(p: { retail_price: number | null; wholesale_price: number | null }): SaleType[] {
  const types: SaleType[] = [];
  if (configured(p.retail_price)) types.push('RETAIL');
  if (configured(p.wholesale_price)) types.push('WHOLESALE');
  return types;
}
