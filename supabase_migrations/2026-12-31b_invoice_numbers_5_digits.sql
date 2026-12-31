-- ============================================================================
-- RNR TRADING CORPORATION - INVOICE NUMBERS WITH 5 DIGITS: INV-2026-00001
-- 2026-12-31   (run AFTER 2026-12-31_invoice_numbers_from_000001.sql)
--
-- Run in Supabase -> SQL Editor -> New query -> paste -> Run. Safe to run again.
--
-- Only the number of digits changes, for new invoices: INV-2026-00001 (was INV-2026-000001), the
-- same length as quotations (QT-2026-00001). The count is not changed, still carries on over New
-- Year (INV-2026-00001, then INV-2027-00002), and no data is changed or deleted.
-- ============================================================================

BEGIN;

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
    v_inv := v_pre || lpad(v_no::TEXT, GREATEST(5, length(v_no::TEXT)), '0');
    -- Never hand out a number an older bill already has, also when that bill has it with 6 digits.
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE invoice_no IN (v_inv, v_pre || lpad(v_no::TEXT, GREATEST(6, length(v_no::TEXT)), '0')));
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
    v_inv := v_pre || lpad(v_no::TEXT, GREATEST(5, length(v_no::TEXT)), '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE invoice_no IN (v_inv, v_pre || lpad(v_no::TEXT, GREATEST(6, length(v_no::TEXT)), '0')));
  END LOOP;
  RETURN v_inv;
END;
$$;

REVOKE ALL ON FUNCTION public.rnr_next_invoice_no() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rnr_peek_invoice_no() TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Result: the next invoice number, with 5 digits.
SELECT public.rnr_peek_invoice_no() AS next_invoice;
