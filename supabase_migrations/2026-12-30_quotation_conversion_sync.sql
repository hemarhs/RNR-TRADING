-- ============================================================================
-- RNR TRADING CORPORATION - QUOTATIONS TURN "CONVERTED" FOR ADVANCE ORDERS TOO
-- 2026-12-30   (run AFTER 2026-12-23_one_invoice_number.sql)
--
-- Run once in Supabase -> SQL Editor -> New query -> paste -> Run. Run it BEFORE the new app goes live.
-- Safe to run again. No quotation, bill, advance order or number is deleted or renumbered. It adds
-- one column, fills it for quotations already converted, adds one function and updates two.
--
--   T1. quotations.converted_type   SALE | ADVANCE | CREDIT: what the quotation became.
--   T2. rnr_convert_quotation       As before (normal and credit bills); now also notes the type.
--   T3. rnr_convert_quotation_to_advance   Saves the advance order AND marks the quotation Converted
--                                   with that order's invoice number, all or nothing. A second click
--                                   or a second counter gets the first result back, no second number.
--   T4. rnr_settle_advance          As before; the final bill now keeps its link to the quotation.
-- ============================================================================

-- T1 --------------------------------------------------------------------------
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS converted_type TEXT;
ALTER TABLE public.quotations DROP CONSTRAINT IF EXISTS quotations_converted_type_ok;
ALTER TABLE public.quotations ADD CONSTRAINT quotations_converted_type_ok
  CHECK (converted_type IS NULL OR converted_type IN ('SALE', 'ADVANCE', 'CREDIT'));

UPDATE public.quotations q
   SET converted_type = CASE WHEN COALESCE(o.is_credit, false) THEN 'CREDIT' ELSE 'SALE' END
  FROM public.orders o
 WHERE q.status = 'CONVERTED' AND q.converted_type IS NULL AND o.invoice_no = q.converted_invoice_no;

-- T2 --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rnr_convert_quotation(
  p_quotation_id UUID,
  p_order JSONB,
  p_items JSONB,
  p_actor TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q     public.quotations;
  v_sale  JSONB;
  v_order public.orders;
  v_redeem JSONB;
BEGIN
  -- Lock the quotation: two clicks / two counters wait here, one after the other.
  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_QUOTATION: This quotation no longer exists.';
  END IF;
  IF v_q.status = 'CONVERTED' THEN
    SELECT * INTO v_order FROM public.orders WHERE invoice_no = v_q.converted_invoice_no LIMIT 1;
    RETURN jsonb_build_object('order', to_jsonb(v_order), 'duplicate', true,
      'already_converted', true, 'quotation', to_jsonb(v_q));
  END IF;
  IF v_q.status <> 'OPEN' THEN
    RAISE EXCEPTION 'QUOTATION_LOCKED: % is % and cannot be converted.', v_q.quotation_no, lower(v_q.status);
  END IF;

  -- The normal bill path: validates every line, checks stock (row-locked) and takes it off once.
  -- Any error here rolls back the whole call, so the quotation stays OPEN and no stock moves.
  v_sale := public.rnr_record_sale(
    p_order || jsonb_build_object(
      'split_details', COALESCE(p_order->'split_details', '{}'::jsonb) || jsonb_build_object('quotation_no', v_q.quotation_no, 'quotation_id', v_q.id)
    ),
    p_items,
    p_actor
  );
  v_order := jsonb_populate_record(NULL::public.orders, v_sale->'order');

  -- Coupon on the invoice: checked again now and counted once, in this same transaction.
  -- If it is no longer valid the whole conversion is undone (no bill, no stock, no usage).
  v_redeem := public.rnr_redeem_coupon_for_order(p_order, v_order, v_q.id);

  UPDATE public.quotations SET
    status = 'CONVERTED',
    converted_order_id = v_order.id,
    converted_invoice_no = v_order.invoice_no,
    converted_at = NOW(),
    converted_type = CASE WHEN COALESCE(v_order.is_credit, false) THEN 'CREDIT' ELSE 'SALE' END,
    updated_by = NULLIF(trim(COALESCE(p_actor, '')), '')
  WHERE id = v_q.id
  RETURNING * INTO v_q;

  RETURN v_sale || jsonb_build_object('quotation', to_jsonb(v_q), 'already_converted', false, 'coupon', v_redeem);
END;
$$;

-- T3 --------------------------------------------------------------------------
-- p_order, p_items, p_advance: exactly as for rnr_save_advance_order.
CREATE OR REPLACE FUNCTION public.rnr_convert_quotation_to_advance(
  p_quotation_id UUID,
  p_order   JSONB,
  p_items   JSONB,
  p_advance JSONB DEFAULT '{}'::jsonb,
  p_actor   TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q     public.quotations;
  v_saved JSONB;
  v_order public.orders;
BEGIN
  -- Lock the quotation: two clicks / two counters wait here, one after the other.
  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_QUOTATION: This quotation no longer exists.';
  END IF;
  IF v_q.status = 'CONVERTED' THEN
    SELECT * INTO v_order FROM public.orders WHERE invoice_no = v_q.converted_invoice_no LIMIT 1;
    RETURN jsonb_build_object('order', to_jsonb(v_order), 'duplicate', true,
      'already_converted', true, 'quotation', to_jsonb(v_q));
  END IF;
  IF v_q.status <> 'OPEN' THEN
    RAISE EXCEPTION 'QUOTATION_LOCKED: % is % and cannot be converted.', v_q.quotation_no, lower(v_q.status);
  END IF;

  -- The normal advance order path: checks totals, deposit and coupon, and takes the invoice number.
  -- Any error undoes the whole call, so the quotation stays OPEN and no number is used.
  v_saved := public.rnr_save_advance_order(
    p_order || jsonb_build_object(
      'split_details', COALESCE(p_order->'split_details', '{}'::jsonb) || jsonb_build_object('quotation_no', v_q.quotation_no, 'quotation_id', v_q.id)
    ),
    p_items,
    p_advance,
    p_actor
  );
  v_order := jsonb_populate_record(NULL::public.orders, v_saved->'order');

  UPDATE public.coupon_redemptions SET quotation_id = v_q.id
   WHERE ref = 'SALE:' || v_order.invoice_no AND quotation_id IS NULL;

  UPDATE public.quotations SET
    status = 'CONVERTED',
    converted_order_id = v_order.id,
    converted_invoice_no = v_order.invoice_no,
    converted_at = NOW(),
    converted_type = 'ADVANCE',
    updated_by = NULLIF(trim(COALESCE(p_actor, '')), '')
  WHERE id = v_q.id
  RETURNING * INTO v_q;

  RETURN v_saved || jsonb_build_object('quotation', to_jsonb(v_q), 'already_converted', false);
END;
$$;

-- T4 --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rnr_settle_advance(
  p_invoice TEXT,
  p_order   JSONB,
  p_items   JSONB,
  p_actor   TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invoice TEXT := NULLIF(trim(COALESCE(p_invoice, '')), '');
  v_adv     public.advance_orders;
  v_old     public.orders;
  v_new     public.orders;
  v_sale    JSONB;
BEGIN
  SELECT * INTO v_adv FROM public.advance_orders WHERE deposit_id = v_invoice FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_SALE: Advance order % was not found.', COALESCE(v_invoice, '');
  END IF;
  SELECT * INTO v_old FROM public.orders WHERE invoice_no = v_invoice FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_SALE: The bill of advance order % was not found.', v_invoice;
  END IF;
  IF upper(COALESCE(v_old.status, '')) = 'COMPLETED' THEN
    RETURN jsonb_build_object('order', to_jsonb(v_old), 'duplicate', true);
  END IF;
  IF upper(COALESCE(v_old.status, '')) = 'CANCELLED' OR v_adv.status = 'cancelled' THEN
    RAISE EXCEPTION 'INVALID_SALE: Advance order % is cancelled.', v_invoice;
  END IF;
  IF abs(COALESCE(NULLIF(p_order->>'total', '')::NUMERIC, -1) - v_old.total) > 0.005 THEN
    RAISE EXCEPTION 'INVALID_TOTALS: The final bill (₹%) does not match advance order % (₹%). Refresh and try again.',
      COALESCE(p_order->>'total', '0'), v_invoice, to_char(v_old.total, 'FM999999990.00');
  END IF;

  DELETE FROM public.orders WHERE id = v_old.id;
  v_sale := public.rnr_record_sale(
    p_order || jsonb_build_object(
      'id', v_old.id,
      'invoice_no', v_invoice,
      'client_ref', v_old.client_ref,
      'coupon_code', v_old.coupon_code,
      'notes', v_old.notes,
      'reference_number', v_old.reference_number,
      'deposit_amount', v_old.amount_paid,
      'split_details', COALESCE(p_order->'split_details', '{}'::jsonb)
                       || jsonb_build_object('advance_booked_at', v_old.created_at)
                       || jsonb_strip_nulls(jsonb_build_object(
                            'quotation_no', v_old.split_details->>'quotation_no',
                            'quotation_id', v_old.split_details->>'quotation_id'))
    ),
    p_items,
    p_actor
  );
  v_new := jsonb_populate_record(NULL::public.orders, v_sale->'order');

  UPDATE public.advance_orders
     SET status = 'completed',
         deposit_amount = v_new.total,
         completed_order_id = v_new.id::TEXT,
         invoice_number = v_invoice,
         completed_at = NOW(),
         updated_at = NOW()
   WHERE id = v_adv.id;

  -- The bill row was replaced above, which empties the quotation's link to it. Same bill: link it again.
  UPDATE public.quotations SET converted_order_id = v_new.id
   WHERE converted_invoice_no = v_invoice AND converted_order_id IS DISTINCT FROM v_new.id;

  RETURN v_sale;
END;
$$;

-- Permissions (same model as the functions above) ------------------------------
REVOKE ALL ON FUNCTION public.rnr_convert_quotation(UUID, JSONB, JSONB, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rnr_convert_quotation_to_advance(UUID, JSONB, JSONB, JSONB, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rnr_settle_advance(TEXT, JSONB, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rnr_convert_quotation(UUID, JSONB, JSONB, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rnr_convert_quotation_to_advance(UUID, JSONB, JSONB, JSONB, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rnr_settle_advance(TEXT, JSONB, JSONB, TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- Quick check after running (every converted quotation with its invoice and type):
--   SELECT quotation_no, status, converted_invoice_no, converted_type FROM public.quotations ORDER BY created_at DESC;
