# Decisiones

> El vault (`vault/Decisions.md`) que pide `AGENTS.md` no está en este PC. Mientras tanto, las decisiones se anotan aquí.

## 2026-12-04 · Cupones de descuento

- **Qué:** el admin crea cupones privados (porcentaje sobre toda la tienda, envío gratis o ambos), con usos máximos y vencimiento opcional. El cliente escribe el código en el pago y el servidor aplica el descuento.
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
