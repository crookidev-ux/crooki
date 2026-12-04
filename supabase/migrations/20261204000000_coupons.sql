-- Discount coupons (docs/superpowers/specs/2026-12-04-cupones-design.md).
--
-- A coupon gives a percent off the products, free delivery, or both. Uses are
-- NOT stored on the coupon: they are counted from the orders that hold it
-- (order_holds_coupon), so cancelling an order or abandoning a Bold payment
-- frees the coupon with no extra code path.
--
-- The checkout reads coupons with the service role (coupon_lookup) and
-- create_order_v2 re-checks everything under a row lock, so a 1-use coupon
-- cannot be spent twice by two orders at the same second.
--
-- No real coupons here: the owner creates them in /admin.
-- Run this BEFORE deploying the code that sends coupon fields.

-- ── 1. coupons ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.coupons (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{4,32}$'),
  percent       integer NOT NULL DEFAULT 0 CHECK (percent BETWEEN 0 AND 100),
  free_shipping boolean NOT NULL DEFAULT false,
  max_uses      integer NULL CHECK (max_uses IS NULL OR max_uses >= 1),
  active        boolean NOT NULL DEFAULT true,
  expires_at    timestamptz NULL,
  note          text NULL CHECK (length(note) <= 200),
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- A coupon always gives something.
  CONSTRAINT coupons_gives_something CHECK (percent > 0 OR free_shipping)
);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
-- Never readable by anon, not even an empty result.
REVOKE ALL ON public.coupons FROM anon;

-- Admins only. No DELETE policy: coupons are deactivated, never deleted.
DROP POLICY IF EXISTS "coupons admin read" ON public.coupons;
CREATE POLICY "coupons admin read" ON public.coupons
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "coupons admin insert" ON public.coupons;
CREATE POLICY "coupons admin insert" ON public.coupons
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "coupons admin update" ON public.coupons;
CREATE POLICY "coupons admin update" ON public.coupons
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

COMMENT ON TABLE public.coupons IS
  'Cupones de descuento creados desde el admin: porcentaje, envío gratis o ambos. Los usos se cuentan desde los pedidos (order_holds_coupon); se desactivan, no se borran.';
COMMENT ON COLUMN public.coupons.max_uses IS
  'Usos máximos; NULL = sin límite.';
COMMENT ON COLUMN public.coupons.note IS
  'Para quién es el cupón; solo visible en el admin.';

-- ── 2. orders: coupon columns ────────────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS coupon_id   uuid NULL REFERENCES public.coupons(id),
  ADD COLUMN IF NOT EXISTS coupon_code text NULL,
  ADD COLUMN IF NOT EXISTS discount    integer NOT NULL DEFAULT 0 CHECK (discount >= 0),
  ADD COLUMN IF NOT EXISTS free_shipping boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_orders_coupon_id ON public.orders(coupon_id);

COMMENT ON COLUMN public.orders.coupon_id IS
  'Cupón aplicado al pedido, si hubo.';
COMMENT ON COLUMN public.orders.coupon_code IS
  'Copia del código del cupón al momento del pedido, para mostrarlo aunque el cupón cambie.';
COMMENT ON COLUMN public.orders.discount IS
  'Pesos descontados de los productos por el cupón.';
COMMENT ON COLUMN public.orders.free_shipping IS
  'El cupón dio envío gratis: delivery_fee = 0 es definitivo, no una zona «Consultar».';

-- ── 3. Usage rule ────────────────────────────────────────────────────────────
-- An order holds its coupon if it is paid, or if it is not cancelled and is
-- not an abandoned Bold payment (unpaid Bold order older than 2 hours).
-- STABLE (not IMMUTABLE) because it reads now().
CREATE OR REPLACE FUNCTION public.order_holds_coupon(o public.orders)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT o.payment_status = 'paid'
      OR (o.status <> 'cancelled'
          AND NOT (o.payment_method = 'bold'
                   AND o.payment_status <> 'paid'
                   AND o.created_at < now() - interval '2 hours'));
$$;

-- Not callable by anon; authenticated keeps it for the coupon_usage view.
REVOKE ALL ON FUNCTION public.order_holds_coupon(public.orders) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_holds_coupon(public.orders) TO authenticated, service_role;

COMMENT ON FUNCTION public.order_holds_coupon(public.orders) IS
  'Regla de uso: el pedido ocupa su cupón si está pagado, o si no está cancelado y no es un pago de Bold abandonado (sin pagar y creado hace más de 2 horas).';

-- ── 4. coupon_lookup (checkout, service role only) ───────────────────────────
CREATE OR REPLACE FUNCTION public.coupon_lookup(p_code text)
RETURNS TABLE (id uuid, code text, percent integer, free_shipping boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.id, c.code, c.percent, c.free_shipping
  FROM public.coupons c
  WHERE c.code = upper(btrim(p_code))
    AND c.active
    AND (c.expires_at IS NULL OR c.expires_at > now())
    AND (c.max_uses IS NULL
         OR (SELECT count(*) FROM public.orders o
             WHERE o.coupon_id = c.id AND public.order_holds_coupon(o)) < c.max_uses);
$$;

-- Server only, same as create_order_v2.
REVOKE ALL ON FUNCTION public.coupon_lookup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coupon_lookup(text) TO service_role;

COMMENT ON FUNCTION public.coupon_lookup(text) IS
  'Solo service role. Devuelve el cupón si existe, está activo, no venció y le quedan usos; si no, ninguna fila.';

-- ── 5. coupon_usage (admin list) ─────────────────────────────────────────────
-- security_invoker: runs with the caller's RLS, so only admins (who can read
-- coupons and orders through is_admin() policies) see rows.
CREATE OR REPLACE VIEW public.coupon_usage
WITH (security_invoker = true) AS
SELECT
  c.*,
  (SELECT count(*) FROM public.orders o
   WHERE o.coupon_id = c.id AND public.order_holds_coupon(o))::integer AS uses
FROM public.coupons c;

REVOKE ALL ON public.coupon_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.coupon_usage TO authenticated, service_role;

COMMENT ON VIEW public.coupon_usage IS
  'Cupones con sus usos actuales según order_holds_coupon. Respeta el RLS de quien consulta (solo admins).';

-- ── 6. create_order_v2 ───────────────────────────────────────────────────────
-- Same as 20261102000000_scheduled_orders.sql plus the coupon fields and a
-- server-side check of discount and total.
CREATE OR REPLACE FUNCTION public.create_order_v2(
  p_order jsonb,
  p_items jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  new_order_id uuid;
  item_count   int;
  v_total      numeric;
  v_fee        numeric;
  v_lines      numeric;
  v_discount   numeric;
  v_coupon_id  uuid;
  v_coupon     public.coupons%ROWTYPE;
  v_uses       int;
BEGIN
  IF p_order IS NULL OR jsonb_typeof(p_order) <> 'object' THEN
    RAISE EXCEPTION 'order must be a JSON object';
  END IF;

  IF length(btrim(coalesce(p_order->>'customer_name', '')))  = 0 THEN RAISE EXCEPTION 'customer_name required'; END IF;
  IF length(btrim(coalesce(p_order->>'customer_email', ''))) = 0 THEN RAISE EXCEPTION 'customer_email required'; END IF;
  IF length(btrim(coalesce(p_order->>'customer_phone', ''))) = 0 THEN RAISE EXCEPTION 'customer_phone required'; END IF;

  v_total := (p_order->>'total')::numeric;
  IF v_total IS NULL OR v_total < 0 THEN RAISE EXCEPTION 'invalid total'; END IF;

  v_fee := coalesce((p_order->>'delivery_fee')::numeric, 0);
  IF v_fee < 0 THEN RAISE EXCEPTION 'invalid delivery_fee'; END IF;

  IF coalesce(nullif(p_order->>'payment_status', ''), 'unpaid') NOT IN ('unpaid', 'awaiting_payment') THEN
    RAISE EXCEPTION 'invalid payment_status';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array';
  END IF;

  item_count := jsonb_array_length(p_items);
  IF item_count = 0 THEN RAISE EXCEPTION 'items cannot be empty'; END IF;
  IF item_count > 100 THEN RAISE EXCEPTION 'items list too long (max 100)'; END IF;

  -- Sum of the lines with the same GREATEST/COALESCE as the order_items
  -- INSERT below, so the checked total matches what is stored.
  SELECT coalesce(sum(
           GREATEST(0, COALESCE((item->>'unit_price')::numeric, 0))
           * GREATEST(1, COALESCE((item->>'quantity')::int, 1))
         ), 0)
  INTO v_lines
  FROM jsonb_array_elements(p_items) AS item;

  v_discount := coalesce(nullif(p_order->>'discount', '')::numeric, 0);
  IF v_discount < 0 OR v_discount > v_lines THEN RAISE EXCEPTION 'invalid discount'; END IF;

  v_coupon_id := nullif(p_order->>'coupon_id', '')::uuid;

  IF v_coupon_id IS NOT NULL THEN
    -- Lock the coupon: a second order with the same coupon waits here until
    -- this transaction ends, then counts this order's use.
    SELECT * INTO v_coupon FROM public.coupons WHERE id = v_coupon_id FOR UPDATE;

    IF NOT FOUND
       OR NOT v_coupon.active
       OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= now()) THEN
      RAISE EXCEPTION 'coupon_unavailable';
    END IF;

    IF v_coupon.max_uses IS NOT NULL THEN
      SELECT count(*) INTO v_uses
      FROM public.orders o
      WHERE o.coupon_id = v_coupon.id AND public.order_holds_coupon(o);

      IF v_uses >= v_coupon.max_uses THEN
        RAISE EXCEPTION 'coupon_unavailable' USING DETAIL = 'no uses left';
      END IF;
    END IF;

    -- round(numeric) rounds half away from zero, like JS Math.round for
    -- positive values, so this matches price-cart.ts.
    IF v_discount <> round(v_lines * v_coupon.percent / 100.0) THEN
      RAISE EXCEPTION 'coupon mismatch' USING DETAIL = 'discount';
    END IF;

    IF v_coupon.free_shipping AND v_fee <> 0 THEN
      RAISE EXCEPTION 'coupon mismatch' USING DETAIL = 'free shipping needs delivery_fee 0';
    END IF;
  ELSIF v_discount <> 0 THEN
    RAISE EXCEPTION 'discount without coupon';
  END IF;

  IF v_total <> v_lines - v_discount + v_fee THEN
    RAISE EXCEPTION 'total mismatch';
  END IF;

  INSERT INTO orders (
    customer_name, customer_email, customer_phone, customer_address,
    notes, total, status,
    fulfillment, delivery_zone, delivery_fee, recipient_phone,
    payment_method, payment_status, scheduled_for,
    coupon_id, coupon_code, discount, free_shipping
  )
  VALUES (
    p_order->>'customer_name',
    p_order->>'customer_email',
    p_order->>'customer_phone',
    coalesce(p_order->>'customer_address', ''),
    coalesce(p_order->>'notes', ''),
    v_total,
    'pending',
    coalesce(nullif(p_order->>'fulfillment', ''), 'delivery'),
    nullif(p_order->>'delivery_zone', ''),
    v_fee,
    nullif(p_order->>'recipient_phone', ''),
    coalesce(nullif(p_order->>'payment_method', ''), 'qr'),
    coalesce(nullif(p_order->>'payment_status', ''), 'unpaid'),
    nullif(p_order->>'scheduled_for', '')::timestamptz,
    v_coupon.id,     -- NULL when there is no coupon
    v_coupon.code,   -- from the locked row, never from the JSON
    v_discount::int,
    coalesce(v_coupon.free_shipping, false)  -- locked row; false without a coupon
  )
  RETURNING id INTO new_order_id;

  INSERT INTO order_items (order_id, product_id, quantity, unit_price, product_name)
  SELECT
    new_order_id,
    NULLIF(item->>'product_id', '')::uuid,
    GREATEST(1, COALESCE((item->>'quantity')::int, 1)),
    GREATEST(0, COALESCE((item->>'unit_price')::numeric, 0)),
    LEFT(COALESCE(item->>'product_name', ''), 500)
  FROM jsonb_array_elements(p_items) AS item;

  RETURN new_order_id;
END;
$$;

-- Server only: never callable by anon / authenticated. Supabase's default
-- privileges grant them EXECUTE directly, so revoke from them by name too.
REVOKE ALL ON FUNCTION public.create_order_v2(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_v2(jsonb, jsonb) TO service_role;

COMMENT ON FUNCTION public.create_order_v2(jsonb, jsonb) IS
  'Punto de entrada del checkout (solo service role). Crea el pedido pendiente y sus líneas de forma atómica; con cupón, lo bloquea y verifica vigencia, usos, descuento y envío gratis; siempre verifica total = líneas − descuento + domicilio.';

-- Check (run separately):
--   select policyname, cmd, roles from pg_policies where tablename = 'coupons';
--   -- as anon: select * from coupons / coupon_usage must fail (permission denied).
--
-- Rollback (in this order):
--   1. Re-run the create_order_v2 block of 20261102000000_scheduled_orders.sql.
--   2. DROP VIEW IF EXISTS public.coupon_usage;
--      DROP FUNCTION IF EXISTS public.coupon_lookup(text);
--      DROP FUNCTION IF EXISTS public.order_holds_coupon(public.orders);
--      DROP INDEX IF EXISTS public.idx_orders_coupon_id;
--      ALTER TABLE public.orders DROP COLUMN IF EXISTS coupon_id,
--        DROP COLUMN IF EXISTS coupon_code, DROP COLUMN IF EXISTS discount,
--        DROP COLUMN IF EXISTS free_shipping;
--      DROP TABLE IF EXISTS public.coupons;
--   Dropping the columns loses which orders used a coupon: export them first.
