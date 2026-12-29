-- ============================================================================
-- RNR TRADING CORPORATION - ONE-TIME: LINK QT-2026-00015 TO ITS ADVANCE ORDER INV-2026-00006
-- 2026-12-30   (run AFTER 2026-12-30_quotation_conversion_sync.sql)
--
-- This advance order was made from the quotation on 29 Dec 2026, before the app saved the link.
-- It changes something only if the quotation is still open, the mobile number and the total are
-- the same on both, and that invoice is not linked to another quotation. Otherwise: "0 rows".
-- ============================================================================
WITH pair AS (
  SELECT q.id AS quotation_id, q.quotation_no, o.id AS order_id, o.invoice_no, o.created_at
  FROM public.quotations q
  JOIN public.orders o ON o.invoice_no = 'INV-2026-00006'
  WHERE q.quotation_no = 'QT-2026-00015'
    AND q.status = 'OPEN'
    AND COALESCE(o.is_advance, false)
    AND right(regexp_replace(COALESCE(o.phone, ''), '\D', '', 'g'), 10) = right(regexp_replace(q.phone, '\D', '', 'g'), 10)
    AND abs(o.total - q.grand_total) < 0.01
    AND o.created_at >= q.created_at
    AND NOT EXISTS (SELECT 1 FROM public.quotations x WHERE x.converted_invoice_no = o.invoice_no)
), bill AS (
  UPDATE public.orders o
     SET split_details = COALESCE(o.split_details, '{}'::jsonb)
                         || jsonb_build_object('quotation_no', p.quotation_no, 'quotation_id', p.quotation_id)
    FROM pair p WHERE o.id = p.order_id
  RETURNING o.id
)
UPDATE public.quotations q
   SET status = 'CONVERTED', converted_order_id = p.order_id, converted_invoice_no = p.invoice_no,
       converted_at = p.created_at, converted_type = 'ADVANCE'
  FROM pair p WHERE q.id = p.quotation_id
RETURNING q.quotation_no, q.status, q.converted_invoice_no, q.converted_type;
