# Decisiones

> El vault (`vault/Decisions.md`) que pide `AGENTS.md` no está en este PC. Mientras tanto, las decisiones se anotan aquí.

## 2026-12-28 · Mayoría de edad para productos con licor

- **Decisión:** los productos de `src/lib/alcohol.ts` (hoy, el Baileys cloud latte) muestran la prohibición de venta a menores y exigen confirmar la mayoría de edad en el checkout. El servidor lo valida y deja en las notas el aviso de pedir documento al entregar.
- **Por qué:** Ley 1480 de 2011, art. 52 (verificar la edad en ventas por internet) y Ley 124 de 1994. En el caso Rappi, la SIC consideró insuficiente solo preguntar la edad; por eso se pide también el documento.
- **Límite:** la lista es fija. Una bebida nueva con licor se agrega en ese archivo.
- **Autor:** Claude, con aprobación de Cesar.

## 2026-12-28 · Sin traducción, el producto sale en español

- **Decisión:** todo nombre o descripción de producto se lee con `productName()` / `productDescription()` (`src/lib/product-text.ts`). Si falta el inglés, usa el español.
- **Por qué:** 17 productos no tenían nombre en inglés. Salían en blanco en el carrito y el checkout, y el pedido se habría guardado sin nombre.
- **Regla:** no volver a escribir `locale === "en" ? name_en : name_es` en las pantallas.
- **Autor:** Claude, con aprobación de Cesar.

## 2026-12-28 · La caja golosa al agregar al pedido

- **Decisión:** al agregar un producto ya no se abre el carrito. La caja de Crooki asoma, el producto salta adentro, ella mastica, se relame y vuela al ícono del carrito. Una barra deja el botón «Ver pedido».
- **Por qué:** Cesar pidió una experiencia espectacular al agregar. Además el cliente sigue viendo el menú.
- **Dónde:** `src/components/order/CajaGolosa.tsx`; el carrito avisa con `lastAdd` (`src/store/cart.ts`).
- **Reglas:**
  - Los recortes viven en `public/images/saltos/<id>.webp` y su lista en `src/lib/product-cutouts.ts`. Sin recorte, salta la foto enmarcada.
  - Las imágenes y el sonido se cargan con el primer toque, no al abrir la página.
  - Con movimiento reducido no hay saltos: solo aparece la caja con el aviso.
- **Personaje y sonido:** creados con ElevenLabs desde la foto real de la caja; tapa en el rojo de la marca.
- **Autor:** Claude, con aprobación de Cesar.

## 2026-12-27 · Páginas de la tienda en caché

- **Decisión:** inicio, menú, merch, Navidad y legal se sirven desde una copia guardada (ISR, 5 minutos). El admin la renueva al guardar (`publishToStore()`).
- **Por qué:** cada página se armaba en cada visita y la primera llegó a tardar 7,1 s. Cesar pidió una solución definitiva.
- **Reglas:**
  - Las páginas públicas leen con `src/lib/supabase/public.ts`, nunca con `server.ts` (usa cookies y anula la caché).
  - Se renueva con `revalidateTag("store", "max")`, no con `revalidatePath`: si Supabase falla, se conserva la última copia buena.
  - Todo guardado nuevo del admin que vean los clientes llama a `publishToStore()`.
  - Las imágenes de `public/` se guardan 7 días en el navegador: para cambiar una, dale otro nombre.
- **Controles:** `scripts/check-build.mjs` bloquea la publicación; `scripts/check-live.mjs` corre a diario en GitHub Actions.
- **Autor:** Claude, con Cesar.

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
