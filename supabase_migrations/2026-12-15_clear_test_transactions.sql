-- =============================================================================
-- RNR TRADING CORPORATION - CLEAR TEST BILLS AND SALES (start fresh)
-- 2026-12-15   One-time data cleanup. No tables, columns or functions are changed.
-- =============================================================================
--
-- WHAT IT REMOVES (transactions only)
--   * every bill / invoice (orders), its lines (order_items) and payment rows
--   * advance orders (deposits) and their measurement rows
--   * outstanding credits (they are bills, so they go with the bills)
--   * loose sale tracking rows
--   * the SALE / bill-cancel / customer-return entries those bills made in Stock Movements
--   => dashboard, order history, analytics, profit and reports show no past sales
--
-- WHAT IT KEEPS (master data)
--   products, package sizes / loose items and their prices, categories, store settings,
--   admin + staff passcodes, coupons, customer birthdays, expense categories, units,
--   opening stock, supplier deliveries, damage / recount and packing entries.
--
-- STOCK
--   Before a bill is removed, the stock it took is put back first (the same way "delete bill"
--   does it, and only once per bill), so each product's stock returns to what it was before
--   the test bills: opening stock +/- your own stock adjustments. Nothing is deducted twice.
--
-- INVOICE NUMBERS
--   Bill numbers are made fresh for every bill (INV-2026-XXXXX). There is no counter to reset,
--   and once the old bills are gone none of their numbers can clash with a new one.
--
-- HOW TO RUN
--   1. Supabase -> SQL Editor -> New query. Paste this whole file. Run.
--   2. It first copies every affected table into a backup schema "backup_20261215".
--      If anything goes wrong, nothing is changed (it runs as one transaction).
--   3. The last SELECT shows the counts; bills / lines / tracking should all be 0.
--
-- EXPENSES are NOT removed. If your expense entries were also only tests, run the optional
-- part at the very bottom separately.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Backup copies (kept until you drop the schema yourself)
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_20261215;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'orders', 'order_items', 'order_payments', 'payments', 'advance_orders', 'measurement_orders',
    'loose_sale_tracking', 'inventory_logs', 'product_stock_items', 'coupons'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TABLE IF EXISTS backup_20261215.%I', t);
      EXECUTE format('CREATE TABLE backup_20261215.%I AS TABLE public.%I', t, t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Put back the stock each bill took (once per bill, returns already counted)
-- ---------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT DISTINCT invoice_no FROM public.orders WHERE invoice_no IS NOT NULL ORDER BY invoice_no LOOP
    PERFORM public.rnr_void_sale(r.invoice_no, 'admin', 'Test data cleanup');
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Remove the bill-related stock movement entries (sales, bill cancels, customer returns)
--    Opening stock, supplier deliveries, damage, recounts and packing runs stay.
-- ---------------------------------------------------------------------------
-- Customer returns of any bill (still listed, or deleted earlier) go too; their stock is already counted.
DELETE FROM public.inventory_logs
WHERE movement_type IN ('SALE', 'VOID')
   OR (movement_type = 'CUSTOMER_RETURN' AND reference_id IN (
         SELECT invoice_no FROM public.orders WHERE invoice_no IS NOT NULL
         UNION
         SELECT reference_id FROM public.inventory_logs WHERE movement_type IN ('SALE', 'VOID') AND reference_id IS NOT NULL
       ));

-- ---------------------------------------------------------------------------
-- 4. Remove the transactions, children first
-- ---------------------------------------------------------------------------
DELETE FROM public.loose_sale_tracking;

DO $$
BEGIN
  IF to_regclass('public.order_payments') IS NOT NULL THEN EXECUTE 'DELETE FROM public.order_payments'; END IF;
  IF to_regclass('public.payments') IS NOT NULL THEN EXECUTE 'DELETE FROM public.payments'; END IF;
  IF to_regclass('public.measurement_orders') IS NOT NULL THEN EXECUTE 'DELETE FROM public.measurement_orders'; END IF;
END $$;

DELETE FROM public.order_items;
DELETE FROM public.advance_orders;
DELETE FROM public.orders;

-- Coupons stay, but the uses counted by the removed test bills are cleared.
UPDATE public.coupons SET usage_count = 0 WHERE usage_count <> 0;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 5. Check: the first four should be 0; stock is per selling option after the put-back.
-- ---------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM public.orders)               AS bills_left,
  (SELECT COUNT(*) FROM public.order_items)          AS bill_lines_left,
  (SELECT COUNT(*) FROM public.advance_orders)       AS advance_orders_left,
  (SELECT COUNT(*) FROM public.loose_sale_tracking)  AS loose_tracking_left,
  (SELECT COUNT(*) FROM public.products)             AS products_kept,
  (SELECT COUNT(*) FROM public.categories)           AS categories_kept;

-- Stock now, per product option:
--   SELECT p.name, s.sell_type, s.label, s.unit, s.pack_size, s.stock_qty
--   FROM public.product_stock_items s JOIN public.products p ON p.id = s.product_id
--   ORDER BY p.name, s.sort_order;

-- =============================================================================
-- OPTIONAL (run on its own, only if the expense entries were tests too):
--   CREATE TABLE IF NOT EXISTS backup_20261215.expenses AS TABLE public.expenses;
--   DELETE FROM public.expenses;
--
-- IF SOMETHING LOOKS WRONG: every removed row is still in the schema backup_20261215
-- (same table names). Do not drop that schema; ask Claude to restore from it.
--
-- When you are happy with the result (after a few days), the backup can be removed with:
--   DROP SCHEMA backup_20261215 CASCADE;
-- =============================================================================
