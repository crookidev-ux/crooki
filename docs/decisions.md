# Decisiones

> El vault (`vault/Decisions.md`) que pide `AGENTS.md` no está en este PC. Mientras tanto, las decisiones se anotan aquí.

## 2026-12-05 · El cupón no aplica a ofertas ni a merch

- **Qué:** el porcentaje del cupón ya no se descuenta de productos con precio de oferta activo, de líneas con precio por volumen (por ejemplo, brownie desde 12) ni de merch. Las modalidades a su precio normal sí reciben el porcentaje. El envío gratis no cambia. Si en un pedido el cupón no da nada, se rechaza.
- **Archivos:**
  - `supabase/migrations/20261205000000_coupon_exclusions.sql`
  - `src/lib/coupons.ts`
  - `src/lib/checkout/price-cart.ts`
  - `src/lib/checkout/catalog.ts`
  - `src/lib/pricing.ts`
  - `src/store/cart.ts`
  - `src/components/order/CheckoutClient.tsx`
  - `src/messages/*.json`
  - tests
- **Por qué:** lo decidió Cesar. Reemplaza la regla del 2026-12-04 de que el cupón aplicaba a toda la tienda.
- **Base de datos:** `create_order_v2` ya no exige el descuento exacto. Ahora solo exige que no supere el porcentaje de todas las líneas. El cálculo exacto lo hace el servidor (`price-cart.ts`), y la función solo la puede llamar el service role.
- **Orden de publicación:** primero la migración y después el código.
- **Autor:** Claude, con Cesar.

## 2026-12-04 · Cupones de descuento

- **Qué:** el admin crea cupones privados (porcentaje, envío gratis o ambos; desde el 2026-12-05 el porcentaje excluye ofertas y merch), con usos máximos y vencimiento opcional. El cliente escribe el código en el pago y el servidor aplica el descuento.
- **Archivos:**
  - `supabase/migrations/20261204000000_coupons.sql`
  - `src/lib/coupons.ts`
  - `src/lib/checkout/*`
  - `src/app/api/checkout/*`
  - `src/app/api/coupon/check/route.ts`
  - `src/lib/delivery-zones.ts`
  - `src/lib/whatsapp.ts`
  - `src/lib/notify.ts`
  - `src/lib/payments.config.ts`
  - `src/components/order/CheckoutClient.tsx`
  - `src/app/[locale]/admin/cupones`
  - `src/components/admin/Coupon*`
  - `src/messages/*.json`
- **Por qué:** Cesar, como socio, usa un cupón propio. Además quiere regalar descuentos a demanda sin crear cuentas de cliente.
- **Reglas:**
  - Los usos se calculan a partir de los pedidos (`order_holds_coupon`). Un pedido cancelado libera el cupón.
  - Un pedido con Bold sin pagar libera el cupón a las 2 horas. Pasado ese tiempo, ese pedido ya no se puede reintentar ni pasar a QR.
  - El envío gratis solo aplica en zonas con tarifa fija.
- **Orden de publicación:** primero la migración y después el código.
- **Diseño y plan:** `docs/superpowers/specs/2026-12-04-cupones-design.md` y `docs/superpowers/plans/2026-12-04-cupones.md`.
- **Autor:** Claude, con Cesar.
