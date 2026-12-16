-- =============================================================================
-- RNR TRADING CORPORATION - RESET THE APP TO "NEW" FOR CLIENT HANDOVER
-- 2026-12-16   One-time data cleanup. No tables, columns, functions or app code change.
-- =============================================================================
--
-- WHAT IT REMOVES (all test data)
--   * every bill / invoice and its lines        -> Order History, Analytics, Dashboard = empty
--   * advance orders (and their measurement rows) -> Advance Orders badge gone
--   * outstanding credits (they are bills)      -> Outstanding Credits badge gone
--   * products, package sizes / loose items, fixed loose prices, categories
--   * stock movements, packing runs, loose sale tracking  -> Inventory = 0 products
--   * coupons, expense entries, customer birthdays
--   * old unused tables (customers, old inventory, staff, attendance, jobs)
--
-- WHAT IT KEEPS (so the app runs exactly as before)
--   * store settings: shop name, address, phone, logo, GST / tax mode, UPI details,
--     stock alert settings, print settings, birthday message
--   * admin and staff passcodes (log in the same way as now)
--   * expense categories (Stock Purchase, Rent, Salaries ...)
--   * birthday offer texts, measurement dropdown options
--   * all tables, functions, permissions and the product-images storage bucket
--
-- PRODUCT PHOTOS are files in Supabase Storage. Supabase does not allow deleting them
-- from SQL, so empty them by hand (step 4 below). Nothing breaks if you skip it.
--
-- HOW TO RUN
--   1. Supabase -> SQL Editor -> New query. Paste this whole file. Run.
--   2. It first copies every table it empties into a backup schema "backup_20261216".
--      It runs as one transaction: if anything fails, nothing is changed.
--   3. The result table at the end should show 0 in every column.
--   4. Supabase -> Storage -> product-images -> select all files -> Delete.
--   5. Open the app and refresh the page. Bills and products are never stored on the
--      device, so nothing old comes back. (The device only remembers printer,
--      barcode-label and shop-profile settings, which you want to keep.)
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Backup copies (kept until you drop the schema yourself)
-- ---------------------------------------------------------------------------
-- Running it a second time would overwrite the backup with empty tables, so it stops.
DO $$
BEGIN
  IF to_regclass('backup_20261216.store_settings') IS NOT NULL THEN
    RAISE EXCEPTION 'ALREADY_DONE: this reset already ran (backup_20261216 exists). Nothing was changed.';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS backup_20261216;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    -- bills and money
    'orders', 'order_items', 'order_payments', 'payments', 'sales',
    'advance_orders', 'advance_order_items', 'measurement_orders',
    'coupons', 'expenses',
    -- products and stock
    'products', 'categories', 'product_stock_items', 'product_price_tiers',
    'stock_conversions', 'inventory_logs', 'loose_sale_tracking', 'inventory',
    -- customers and old unused tables
    'customer_profiles', 'customers', 'job_assignments', 'jobs', 'attendance', 'staff',
    -- kept, copied only so everything is in one place
    'store_settings', 'expense_categories'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TABLE IF EXISTS backup_20261216.%I', t);
      EXECUTE format('CREATE TABLE backup_20261216.%I AS TABLE public.%I', t, t);
    END IF;
  END LOOP;
END $$;

-- List of the product photo files (names only), to know what was in Storage.
DROP TABLE IF EXISTS backup_20261216.product_image_files;
CREATE TABLE backup_20261216.product_image_files AS
  SELECT name, created_at FROM storage.objects WHERE bucket_id = 'product-images';

-- ---------------------------------------------------------------------------
-- 2. Empty the test data tables (all at once, counters restart from 1)
--    Settings, passcodes and expense categories are not in this list.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  v_list TEXT := '';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'orders', 'order_items', 'order_payments', 'payments', 'sales',
    'advance_orders', 'advance_order_items', 'measurement_orders',
    'coupons', 'expenses',
    'products', 'categories', 'product_stock_items', 'product_price_tiers',
    'stock_conversions', 'inventory_logs', 'loose_sale_tracking', 'inventory',
    'customer_profiles', 'customers', 'job_assignments', 'jobs', 'attendance', 'staff'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      v_list := v_list || CASE WHEN v_list = '' THEN '' ELSE ', ' END || format('public.%I', t);
    END IF;
  END LOOP;
  -- No CASCADE on purpose: if some other table still pointed at these, it stops
  -- with an error and nothing is changed, instead of emptying a table by surprise.
  EXECUTE 'TRUNCATE ' || v_list || ' RESTART IDENTITY';
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 3. Check: every column should be 0 (photos go to 0 after step 4 in Storage)
-- ---------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM public.orders)               AS bills,
  (SELECT COUNT(*) FROM public.advance_orders)       AS advance_orders,
  (SELECT COUNT(*) FROM public.orders WHERE is_credit) AS credits,
  (SELECT COUNT(*) FROM public.products)             AS products,
  (SELECT COUNT(*) FROM public.categories)           AS categories,
  (SELECT COUNT(*) FROM public.product_stock_items)  AS stock_items,
  (SELECT COUNT(*) FROM public.inventory_logs)       AS stock_movements,
  (SELECT COUNT(*) FROM public.expenses)             AS expenses,
  (SELECT COUNT(*) FROM public.coupons)              AS coupons,
  (SELECT COUNT(*) FROM public.customer_profiles)    AS birthdays,
  (SELECT COUNT(*) FROM storage.objects WHERE bucket_id = 'product-images') AS product_photos;

-- Kept (should still show your shop and the passcodes are set):
--   SELECT name, phone, admin_passcode_hash IS NOT NULL AS admin_pin_set,
--          staff_passcode_hash IS NOT NULL AS staff_pin_set FROM public.store_settings;

-- =============================================================================
-- IF SOMETHING LOOKS WRONG: every removed row is still in the schema backup_20261216
-- (same table names). Do not drop that schema; ask Claude to restore from it.
--
-- OPTIONAL, run on their own:
--   * The older backup from 2026-12-15 is no longer needed:
--       DROP SCHEMA IF EXISTS backup_20261215 CASCADE;
--   * Before handing over, once you are sure, this backup can go too (it holds the test data):
--       DROP SCHEMA IF EXISTS backup_20261216 CASCADE;
-- =============================================================================
