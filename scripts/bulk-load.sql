-- Performance fixture (§19): multiplies the demo cars to 10,000+ rows (orders only; list, search and dashboard load).
-- Use ONLY on a throw-away database:  psql "$DATABASE_URL" -v copies=230 -f scripts/bulk-load.sql
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE cols text; sel text; n int := coalesce(nullif(current_setting('fc.copies', true), ''), '230')::int;
BEGIN
  SELECT string_agg(format('%I', column_name), ',' ORDER BY ordinal_position),
         string_agg(CASE column_name
           WHEN 'id' THEN 'gen_random_uuid()'
           WHEN 'orderNo' THEN format('%I', column_name) || ' || ''-B'' || g'
           WHEN 'vin' THEN 'left(vin, 11) || lpad((g * 100 + (abs(hashtext(id::text)) % 100))::text, 6, ''0'')'
           WHEN 'lotNo' THEN '"lotNo" || ''B'' || g'
           WHEN 'trackingToken' THEN 'md5(random()::text || g)'
           ELSE format('%I', column_name) END, ',' ORDER BY ordinal_position)
    INTO cols, sel
    FROM information_schema.columns WHERE table_name = 'orders' AND table_schema = 'public';
  EXECUTE format('INSERT INTO orders (%s) SELECT %s FROM orders, generate_series(1, %s) g WHERE "deletedAt" IS NULL AND "orderNo" NOT LIKE ''%%-B%%''', cols, sel, n);
END $$;
COMMIT;
ANALYZE;
SELECT count(*) AS cars FROM orders;
