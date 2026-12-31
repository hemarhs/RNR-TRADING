#!/usr/bin/env bash
# supabase_migrations/2026-12-31_invoice_numbers_from_000001.sql: puts the counter back to 0 only
# while there is no transaction, and touches nothing else.
# Run against an EMPTY SCRATCH database that has supabase_NEW_PROJECT_SETUP.sql applied (it commits rows):
#   PSQL="psql postgresql://user@host:port/db" bash tests/sql/invoice_start.test.sh
set -euo pipefail
PSQL=${PSQL:-psql}
FILE="$(dirname "$0")/../../supabase_migrations/2026-12-31_invoice_numbers_from_000001.sql"
FILE2="$(dirname "$0")/../../supabase_migrations/2026-12-31b_invoice_numbers_5_digits.sql"  # then 5 digits
Q() { $PSQL -v ON_ERROR_STOP=1 -qtAX -c "$1"; }
RUN() { $PSQL -v ON_ERROR_STOP=1 -qtAX -f "$FILE" -f "$FILE2" >/dev/null; }
IS() { if [ "$1" = "$2" ]; then echo "ok - $3 ($1)"; else echo "TEST FAILED: $3: got $1, expected $2"; exit 1; fi; }
[ "$(Q 'SELECT count(*) FROM orders')" = 0 ] || { echo "This database has bills. Use an empty scratch database."; exit 1; }
Y=$(Q "SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY')")
# The live state before the file: one count per year, this year's at 1
SET1="DELETE FROM invoice_counters; INSERT INTO invoice_counters (year, last_no) VALUES ($Y, 1)"
PEEK="SELECT rnr_peek_invoice_no()"
SALE() { Q "SELECT rnr_record_sale(jsonb_build_object('invoice_no','AUTO','client_ref','$1','customer_name','T','phone','9000000000','status','COMPLETED','total',10), '[{\"name\":\"x\",\"quantity\":1,\"price\":10}]'::jsonb, 'admin')->'order'->>'invoice_no'"; }
KEEP="SELECT (SELECT count(*) FROM products) || '/' || (SELECT count(*) FROM product_stock_items) || '/' || (SELECT count(*) FROM inventory_logs) || '/' || (SELECT count(*) FROM customer_profiles) || '/' || (SELECT count(*) FROM store_settings) || '/' || (SELECT count(*) FROM quotations) || '/' || (SELECT last_value FROM quotation_no_seq)"

# Business data that must survive
Q "INSERT INTO products (name, item_type, category) VALUES ('Start Test', 'product', 'Spices');
   SELECT rnr_save_stock_items((SELECT id FROM products WHERE name = 'Start Test'), '[{\"sell_type\":\"PACKAGED\",\"unit\":\"g\",\"pack_size\":50,\"pack_type\":\"packet\",\"opening_qty\":10,\"selling_price\":60,\"cost_price\":30}]'::jsonb, 'admin');
   SELECT rnr_save_quotation(jsonb_build_object('customer_name','Q','phone','9000000000','quotation_date',CURRENT_DATE,'valid_until',CURRENT_DATE+30), '[{\"name\":\"x\",\"quantity\":1,\"rate\":10}]'::jsonb, 'admin');" >/dev/null
Q "$SET1"
BEFORE=$(Q "$KEEP")
RUN
IS "$(Q "$PEEK")" "INV-$Y-00001" "after the file the next number is 1"
IS "$(Q "$KEEP")" "$BEFORE" "products/stock/history/customers/settings/quotations/QT counter unchanged"
IS "$(Q "$PEEK")" "INV-$Y-00001" "looking again takes nothing"
IS "$(SALE START:1)" "INV-$Y-00001" "first saved bill"
RUN
IS "$(Q "$PEEK")" "INV-$Y-00002" "run again with one bill: not reset"
IS "$(SALE START:2)" "INV-$Y-00002" "second saved bill"
IS "$(SALE START:1)" "INV-$Y-00001" "the same bill sent again keeps its number"
IS "$(SALE START:3)" "INV-$Y-00003" "third saved bill"
Q "DELETE FROM order_items; DELETE FROM orders; $SET1;
   INSERT INTO advance_orders (deposit_id, customer_name) VALUES ('DEP-1', 'T')"
RUN
IS "$(Q "$PEEK")" "INV-$Y-00002" "one advance order left: not reset"
Q "DELETE FROM advance_orders"
