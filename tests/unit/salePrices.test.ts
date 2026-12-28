import test from 'node:test';
import assert from 'node:assert/strict';
import { hasFixedSizes, looseSizesIn, optionPriceIn, scanSaleTypes } from '../../lib/salePrices.ts';
import { itemLabel } from '../../lib/inventory.ts';
import type { ProductVariant } from '../../lib/types.ts';

const KG = 1_000_000;
const loose = {
  id: 'l', name: 'Loose', price: 1000, cost: 0, stock: 69, sellType: 'LOOSE', unit: 'kg', pricingMode: 'FIXED',
  priceTiers: [{ id: 'a', qtyBase: 2 * KG, price: 2000 }, { id: 'b', qtyBase: KG, price: 1000 }],
  wholesaleTiers: [{ id: 'c', qtyBase: KG, price: 850 }, { id: 'd', qtyBase: 10 * KG, price: 8000 }],
} as ProductVariant;

test('loose sizes: same sizes in both lists, each with only its own price', () => {
  assert.equal(hasFixedSizes(loose), true);
  const r = looseSizesIn(loose, 'RETAIL');
  const w = looseSizesIn(loose, 'WHOLESALE');
  assert.deepEqual(r.map((t) => [t.qtyBase / KG, t.price]), [[1, 1000], [2, 2000], [10, null]]);
  assert.deepEqual(w.map((t) => [t.qtyBase / KG, t.price]), [[1, 850], [2, null], [10, 8000]]);
});

test('pack prices: a missing wholesale price is null, never the retail one', () => {
  assert.equal(optionPriceIn({ price: 100, wholesalePrice: null }, 'WHOLESALE'), null);
  assert.equal(optionPriceIn({ price: 100, wholesalePrice: 85 }, 'WHOLESALE'), 85);
  assert.equal(optionPriceIn({ price: 0, wholesalePrice: 85 }, 'RETAIL'), null);
});

test('a pack saved as a bare number shows its real size', () => {
  const pack = { sellType: 'PACKAGED', unit: 'g', packSize: 100, packType: 'packet' } as const;
  assert.equal(itemLabel({ ...pack, label: '1000' }), '100 g Packet');
  assert.equal(itemLabel({ ...pack, label: 'Gift Box' }), 'Gift Box');
});

test('scan: ask only when both prices are set', () => {
  assert.deepEqual(scanSaleTypes({ retail_price: 100, wholesale_price: null }), ['RETAIL']);
  assert.deepEqual(scanSaleTypes({ retail_price: null, wholesale_price: 85 }), ['WHOLESALE']);
  assert.deepEqual(scanSaleTypes({ retail_price: 100, wholesale_price: 85 }), ['RETAIL', 'WHOLESALE']);
  assert.deepEqual(scanSaleTypes({ retail_price: 0, wholesale_price: null }), []);
});
