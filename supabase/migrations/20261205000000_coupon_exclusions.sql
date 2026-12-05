-- Coupon percent excludes merch and sale-price products (Cesar, 2026-12-05).
-- price-cart.ts now takes the percent only off the eligible lines, so the
-- discount can be lower than round(all lines * % / 100). create_order_v2 keeps
-- that value as a cap instead of requiring it exactly. Only this check changes.
-- Run this BEFORE deploying the code (the old check rejects a mixed cart).
--
-- Rollback: re-run the create_order_v2 block of 20261204000000_coupons.sql.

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

    -- The percent only comes off some lines (no merch, no sale price), which
    -- price-cart.ts decides; here it may never exceed the percent of all lines.
    -- round(numeric) rounds half away from zero, like JS Math.round.
    IF v_discount > round(v_lines * v_coupon.percent / 100.0) THEN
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
  'Punto de entrada del checkout (solo service role). Crea el pedido pendiente y sus líneas de forma atómica; con cupón, lo bloquea y verifica vigencia, usos, tope del descuento y envío gratis; siempre verifica total = líneas − descuento + domicilio.';
