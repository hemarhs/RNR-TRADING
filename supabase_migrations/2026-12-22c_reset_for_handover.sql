-- =============================================================================
-- RNR TRADING CORPORATION - RESET THE APP TO "NEW" FOR CLIENT HANDOVER
-- 2026-12-22   One-time data cleanup. Replaces 2026-12-16_reset_for_handover.sql.
--              Run AFTER 2026-12-22_five_digit_numbers.sql. No app code changes.
-- =============================================================================
--
-- REMOVES (all test data)
--   * bills / invoices, advance orders, outstanding credits, quotations
--   * products, package sizes, loose prices, categories, stock history
--   * coupons and their use, expense entries, customer birthdays
--   * old unused tables (customers, old inventory, staff, attendance, jobs)
--   * the counters: the next bill is INV-<year>-00001, the next quotation QT-<year>-00001
--
-- KEEPS
--   * store settings: shop name, address, phone, logo, GST, UPI, alerts, printing
--   * admin, staff and sales passcodes
--   * expense categories, birthday offer texts, measurement options
--   * all tables, functions and permissions
--
-- HOW TO RUN
--   1. Supabase -> SQL Editor -> New query. Paste this whole file. Run.
--      Everything is first copied into the schema "backup_20261222". It is one
--      transaction: if anything fails, nothing is changed. It refuses to run twice.
--   2. The result at the end should show 0 everywhere, and the next invoice ending 00001.
--   3. Product photos cannot be deleted from SQL:
--      Supabase -> Storage -> product-images -> select all -> Delete.
--   4. Refresh the app.
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('backup_20261222.store_settings') IS NOT NULL THEN
    RAISE EXCEPTION 'ALREADY_DONE: this reset already ran (backup_20261222 exists). Nothing was changed.';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS backup_20261222;
REVOKE ALL ON SCHEMA backup_20261222 FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  -- Emptied. No CASCADE below on purpose: if another table still points at one of
  -- these, the script stops with an error instead of emptying a table by surprise.
  c_clear CONSTANT TEXT[] := ARRAY[
    'orders', 'order_items', 'order_payments', 'payments', 'sales',
    'advance_orders', 'advance_order_items', 'measurement_orders',
    'quotations', 'quotation_items', 'invoice_counters',
    'coupons', 'coupon_redemptions', 'expenses',
    'products', 'categories', 'product_stock_items', 'product_price_tiers',
    'stock_conversions', 'inventory_logs', 'loose_sale_tracking', 'inventory',
    'customer_profiles', 'customers', 'job_assignments', 'jobs', 'attendance', 'staff',
    'backup_20261222_quotation_numbers'
  ];
  -- Not touched, copied only so everything is in one place.
  c_keep CONSTANT TEXT[] := ARRAY['store_settings', 'expense_categories'];
  t TEXT;
  v_list TEXT;
BEGIN
  FOREACH t IN ARRAY c_clear || c_keep LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE', t);
      EXECUTE format('CREATE TABLE backup_20261222.%I AS TABLE public.%I', t, t);
    END IF;
  END LOOP;

  -- Names of the product photo files, to know what was in Storage.
  CREATE TABLE backup_20261222.product_image_files AS
    SELECT name FROM storage.objects WHERE bucket_id = 'product-images';

  SELECT string_agg(format('public.%I', x), ', ') INTO v_list
  FROM unnest(c_clear) x WHERE to_regclass('public.' || x) IS NOT NULL;
  EXECUTE 'TRUNCATE ' || v_list || ' RESTART IDENTITY';
END $$;

-- Quotations count from 1 again (invoices restart because invoice_counters is empty).
ALTER SEQUENCE public.quotation_no_seq RESTART WITH 1;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Check: 0 everywhere (photos reach 0 after step 3).
SELECT
  (SELECT COUNT(*) FROM public.orders)              AS bills,
  (SELECT COUNT(*) FROM public.advance_orders)      AS advance_orders,
  (SELECT COUNT(*) FROM public.quotations)          AS quotations,
  (SELECT COUNT(*) FROM public.products)            AS products,
  (SELECT COUNT(*) FROM public.categories)          AS categories,
  (SELECT COUNT(*) FROM public.product_stock_items) AS stock_items,
  (SELECT COUNT(*) FROM public.expenses)            AS expenses,
  (SELECT COUNT(*) FROM public.coupons)             AS coupons,
  (SELECT COUNT(*) FROM public.customer_profiles)   AS birthdays,
  (SELECT COUNT(*) FROM storage.objects WHERE bucket_id = 'product-images') AS product_photos,
  public.rnr_peek_invoice_no()                      AS next_invoice;

-- =============================================================================
-- IF SOMETHING LOOKS WRONG: every removed row is still in the schema backup_20261222.
-- Once you are sure, this removes the copies of the test data (cannot be undone):
--   DROP SCHEMA IF EXISTS backup_20261215, backup_20261216, backup_20261222 CASCADE;
-- =============================================================================
