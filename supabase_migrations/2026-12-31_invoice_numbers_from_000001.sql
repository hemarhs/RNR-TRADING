-- ============================================================================
-- RNR TRADING CORPORATION - INVOICES START FROM INV-<year>-000001
-- 2026-12-31   (run AFTER 2026-12-23_one_invoice_number.sql)
--
-- Run in Supabase -> SQL Editor -> New query -> paste -> Run.
--
-- Why it is needed: the test data was cleared, but the invoice counter was still at 1 from a test
-- bill saved on 30 Dec 2026, so Billing offered number 2 as the next one.
--
-- What it changes
--   U1. New invoices have 6 digits: INV-2026-000001 (was INV-2026-00001). Quotations keep QT-2026-00001.
--       The year is today's year, and the count carries on over New Year: after INV-2026-000001
--       on 31 December comes INV-2027-000002 on 1 January. It never restarts, like quotations.
--   U2. The invoice counter goes back to 0, but ONLY if there is no bill, advance order, credit,
--       converted quotation, coupon use or sale in the stock history. If there is one, the counter
--       is left alone and numbering simply continues.
--
-- Nothing is deleted: customers, products, stock, stock history, users, settings, quotations and the
-- quotation counter are not touched. Safe to run again: once a bill exists it never resets anything.
-- ============================================================================

BEGIN;

-- Nobody can save a bill while this runs (a few milliseconds).
LOCK TABLE public.invoice_counters, public.orders, public.advance_orders IN SHARE ROW EXCLUSIVE MODE;

-- ----------------------------------------------------------------------------
-- U1. INV-<year>-000001: the number given when a bill, advance order or credit bill is saved
-- ----------------------------------------------------------------------------
-- One count for all years: the year in the number is today's year in India, the count never restarts
-- (INV-2026-000001 on 31 December, then INV-2027-000002 on 1 January). It is the row with year = 0;
-- the older one-row-per-year counts are only read once, here, to carry on from the highest.
INSERT INTO public.invoice_counters (year, last_no)
SELECT 0, COALESCE(MAX(last_no), 0) FROM public.invoice_counters
ON CONFLICT (year) DO NOTHING;

-- The row is locked until the save finishes: two people saving together wait for each other, and a
-- save that fails gives its number back.
CREATE OR REPLACE FUNCTION public.rnr_next_invoice_no()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Kolkata'))::INTEGER;  -- the shop's year
  v_pre  TEXT := 'INV-' || v_year::TEXT || '-';
  v_no   BIGINT;
  v_inv  TEXT;
BEGIN
  LOOP
    INSERT INTO public.invoice_counters (year, last_no) VALUES (0, 1)
    ON CONFLICT (year) DO UPDATE SET last_no = public.invoice_counters.last_no + 1, updated_at = NOW()
    RETURNING last_no INTO v_no;
    v_inv := v_pre || lpad(v_no::TEXT, GREATEST(6, length(v_no::TEXT)), '0');
    -- Never hand out a number an older bill already has, also when that bill has it with 5 digits.
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE invoice_no IN (v_inv, v_pre || lpad(v_no::TEXT, GREATEST(5, length(v_no::TEXT)), '0')));
  END LOOP;
  RETURN v_inv;
END;
$$;

-- The number shown in Billing. It only reads: opening or refreshing Billing takes nothing.
CREATE OR REPLACE FUNCTION public.rnr_peek_invoice_no()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Kolkata'))::INTEGER;
  v_pre  TEXT := 'INV-' || v_year::TEXT || '-';
  v_no   BIGINT;
  v_inv  TEXT;
BEGIN
  SELECT last_no INTO v_no FROM public.invoice_counters WHERE year = 0;
  v_no := COALESCE(v_no, 0);
  LOOP
    v_no := v_no + 1;
    v_inv := v_pre || lpad(v_no::TEXT, GREATEST(6, length(v_no::TEXT)), '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE invoice_no IN (v_inv, v_pre || lpad(v_no::TEXT, GREATEST(5, length(v_no::TEXT)), '0')));
  END LOOP;
  RETURN v_inv;
END;
$$;

REVOKE ALL ON FUNCTION public.rnr_next_invoice_no() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rnr_peek_invoice_no() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- U2. Start from 1 again, only while the shop has no transaction at all
-- ----------------------------------------------------------------------------
UPDATE public.invoice_counters
   SET last_no = 0, updated_at = NOW()
 WHERE last_no <> 0
   AND NOT EXISTS (SELECT 1 FROM public.orders)
   AND NOT EXISTS (SELECT 1 FROM public.order_items)
   AND NOT EXISTS (SELECT 1 FROM public.advance_orders)
   AND NOT EXISTS (SELECT 1 FROM public.loose_sale_tracking)
   AND NOT EXISTS (SELECT 1 FROM public.coupon_redemptions)
   AND NOT EXISTS (SELECT 1 FROM public.quotations WHERE converted_invoice_no IS NOT NULL)
   AND NOT EXISTS (SELECT 1 FROM public.inventory_logs WHERE movement_type = 'SALE');

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Result. On the fresh setup: bills 0, advance_orders 0, last_number_used 0, next_invoice ending 000001.
SELECT
  (SELECT COUNT(*) FROM public.orders)         AS bills,
  (SELECT COUNT(*) FROM public.advance_orders) AS advance_orders,
  COALESCE((SELECT last_no FROM public.invoice_counters
             WHERE year = 0), 0) AS last_number_used,
  public.rnr_peek_invoice_no()                 AS next_invoice;
