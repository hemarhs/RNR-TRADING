-- Database tests for supabase_migrations/2026-12-30_quotation_conversion_sync.sql
-- (a quotation turns Converted with the right invoice number for a sale, an advance order and a credit).
-- Run against a SCRATCH database that has supabase_NEW_PROJECT_SETUP.sql applied (never production):
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/sql/quotation_conversion.test.sql
-- Everything runs inside one transaction that is rolled back at the end.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.check(cond BOOLEAN, msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'TEST FAILED: %', msg; END IF;
  RAISE NOTICE 'ok - %', msg;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.fails(p_sql TEXT, p_like TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN others THEN
  IF SQLERRM NOT LIKE p_like THEN RAISE NOTICE 'unexpected error: %', SQLERRM; RETURN false; END IF;
  RETURN true;
END $$;

-- A bill / advance order as the app sends it.
CREATE OR REPLACE FUNCTION pg_temp.bill(p_ref TEXT, p_items JSONB, p_total NUMERIC, p_extra JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_object('invoice_no', 'AUTO', 'client_ref', p_ref, 'customer_name', 'Test', 'phone', '9876543210',
                            'status', 'COMPLETED', 'order_type', 'pos_sale', 'tax_version', '2',
                            'payment_mode', 'CASH', 'total', p_total, 'items', p_items, 'created_at', NOW()) || p_extra
$$;

CREATE OR REPLACE FUNCTION pg_temp.quote(p_items JSONB) RETURNS UUID LANGUAGE sql AS $$
  SELECT (rnr_save_quotation(jsonb_build_object('customer_name', 'Q', 'phone', '9876543210', 'quotation_date', CURRENT_DATE,
            'valid_until', CURRENT_DATE + 30), p_items, 'admin')->'quotation'->>'id')::UUID
$$;

DO $$
DECLARE
  v_prod  UUID;
  v_pack  UUID;
  v_items JSONB;
  v_qi    JSONB;
  v_s     UUID;
  v_a     UUID;
  v_c     UUID;
  v_before JSONB;
  v_next  TEXT;
  v_order UUID;
  r       JSONB;
  r2      JSONB;
  q       quotations;
BEGIN
  INSERT INTO products (name, item_type, category) VALUES ('Conversion Test', 'product', 'Spices') RETURNING id INTO v_prod;
  PERFORM rnr_save_stock_items(v_prod, jsonb_build_array(
    jsonb_build_object('sell_type', 'PACKAGED', 'unit', 'g', 'pack_size', 50, 'pack_type', 'packet', 'opening_qty', 20,
      'selling_price', 60, 'cost_price', 30)), 'admin');
  SELECT id INTO v_pack FROM product_stock_items WHERE product_id = v_prod;
  v_items := jsonb_build_array(jsonb_build_object('stock_item_id', v_pack, 'product_id', v_prod, 'name', 'Conversion Test',
    'quantity', 2, 'price', 60, 'gst_rate', 0, 'tax_mode', 'inclusive', 'price_type', 'RETAIL'));
  v_qi := jsonb_build_array(jsonb_build_object('stock_item_id', v_pack, 'product_id', v_prod, 'name', 'Conversion Test',
    'quantity', 2, 'unit', 'packet', 'rate', 60, 'gst_rate', 0, 'tax_mode', 'inclusive'));
  v_s := pg_temp.quote(v_qi); v_a := pg_temp.quote(v_qi); v_c := pg_temp.quote(v_qi);

  -- ── A: normal sale ───────────────────────────────────────────────────────────────
  v_next := rnr_peek_invoice_no();
  r := rnr_convert_quotation(v_s, pg_temp.bill('QT:' || v_s, v_items, 120), v_items, 'admin');
  SELECT * INTO q FROM quotations WHERE id = v_s;
  PERFORM pg_temp.check(q.status = 'CONVERTED' AND q.converted_invoice_no = v_next AND q.converted_type = 'SALE'
                        AND q.converted_order_id = (r->'order'->>'id')::UUID, 'sale: Converted, with the bill''s own number, type SALE');

  -- ── B: advance order ─────────────────────────────────────────────────────────────
  v_next := rnr_peek_invoice_no();
  SELECT to_jsonb(x) INTO v_before FROM quotations x WHERE id = v_a;
  PERFORM pg_temp.check(pg_temp.fails(format('SELECT rnr_convert_quotation_to_advance(%L, %L, %L)', v_a, pg_temp.bill('QT:' || v_a, v_items, 120, '{"amount_paid": 130}'), v_items), 'INVALID_SALE:%'), 'advance: a refused deposit saves nothing');
  PERFORM pg_temp.check((SELECT status FROM quotations WHERE id = v_a) = 'OPEN' AND rnr_peek_invoice_no() = v_next, 'advance: after a failure the quotation is still open and no number is used');

  r := rnr_convert_quotation_to_advance(v_a, pg_temp.bill('QT:' || v_a, v_items, 120, '{"amount_paid": 50}'), v_items,
                                        '{"expected_delivery_date": "2027-01-05", "remarks": "x"}', 'sales');
  SELECT * INTO q FROM quotations WHERE id = v_a;
  v_order := (r->'order'->>'id')::UUID;
  PERFORM pg_temp.check(q.status = 'CONVERTED' AND q.converted_invoice_no = v_next AND q.converted_type = 'ADVANCE' AND q.converted_order_id = v_order,
                        'advance: Converted, with the advance order''s own number, type ADVANCE');
  PERFORM pg_temp.check((SELECT deposit_amount = 50 AND expected_delivery_date = '2027-01-05' AND status = 'pending_deposit' FROM advance_orders WHERE deposit_id = v_next), 'advance: deposit and due date saved');
  PERFORM pg_temp.check(to_jsonb(q) - '{status,converted_order_id,converted_invoice_no,converted_at,converted_type,updated_by,updated_at}'::text[]
                        = v_before - '{status,converted_order_id,converted_invoice_no,converted_at,converted_type,updated_by,updated_at}'::text[], 'advance: number, customer and amounts of the quotation unchanged');

  v_next := rnr_peek_invoice_no();
  r2 := rnr_convert_quotation_to_advance(v_a, pg_temp.bill('OTHER', v_items, 120, '{"amount_paid": 50}'), v_items, '{}', 'admin');
  PERFORM pg_temp.check((r2->>'already_converted')::BOOLEAN AND (r2->'order'->>'id')::UUID = v_order, 'advance: converting again returns the first order');
  r2 := rnr_convert_quotation(v_a, pg_temp.bill('OTHER2', v_items, 120), v_items, 'admin');
  PERFORM pg_temp.check((r2->>'already_converted')::BOOLEAN AND (r2->'order'->>'id')::UUID = v_order AND rnr_peek_invoice_no() = v_next,
                        'advance: it cannot be converted to a sale afterwards either, and no number is used');

  r := rnr_settle_advance(q.converted_invoice_no, pg_temp.bill('X', v_items, 120, '{"amount_paid":120,"split_details":{"advance_paid":50}}'), v_items, 'admin');
  PERFORM pg_temp.check((SELECT status = 'CONVERTED' AND converted_order_id = v_order AND converted_invoice_no = r->'order'->>'invoice_no' FROM quotations WHERE id = v_a),
                        'advance: receiving the balance keeps the quotation linked to the same bill');
  PERFORM pg_temp.check(r->'order'->'split_details'->>'quotation_id' = v_a::TEXT AND r->'order'->'split_details'->>'advance_paid' = '50', 'advance: the final bill remembers its quotation and its payment details');

  -- ── C: outstanding credit ────────────────────────────────────────────────────────
  v_next := rnr_peek_invoice_no();
  r := rnr_convert_quotation(v_c, pg_temp.bill('QT:' || v_c, v_items, 120, '{"status":"PENDING","payment_mode":"CREDIT","is_credit":true,"credit_status":"outstanding","amount_paid":0,"balance_due":120}'), v_items, 'admin');
  PERFORM pg_temp.check((SELECT status = 'CONVERTED' AND converted_invoice_no = v_next AND converted_type = 'CREDIT' FROM quotations WHERE id = v_c), 'credit: Converted, with the credit bill''s own number, type CREDIT');
  PERFORM rnr_record_credit_payment(v_next, 'CASH', 40, 0, 0, 'K1', 'admin');
  PERFORM rnr_record_credit_payment(v_next, 'CASH', NULL, 0, 0, 'K2', 'admin');
  PERFORM pg_temp.check((SELECT q2.status = 'CONVERTED' AND q2.converted_order_id = o.id AND o.status = 'COMPLETED' FROM quotations q2 JOIN orders o ON o.invoice_no = q2.converted_invoice_no WHERE q2.id = v_c), 'credit: part and final payment keep the link');

  PERFORM pg_temp.check((SELECT stock_qty FROM product_stock_items WHERE id = v_pack) = 14, 'stock taken once per bill');
END $$;

-- The app's own key can use the new function but still cannot change a quotation directly.
SELECT pg_temp.check(has_function_privilege('anon', 'rnr_convert_quotation_to_advance(uuid,jsonb,jsonb,jsonb,text)', 'EXECUTE')
                     AND NOT has_table_privilege('anon', 'quotations', 'UPDATE'), 'permissions');

ROLLBACK;
