# Cupones de descuento — diseño

Fecha: 2026-12-04 · Autor: Claude (con Cesar) · Estado: pendiente de aprobación

## Por qué

Cesar es socio de Crooki y quiere pagar sus pedidos en la web con un descuento que solo él conoce. También quiere crear cupones cuando los necesite (por ejemplo, para regalárselos a alguien) desde el admin, sin depender de un programador. Él decide cada cupón: el porcentaje, cuántas veces se puede usar y si incluye envío gratis. Ningún cliente tiene un descuento predefinido.

## Objetivos

- Sección **/admin/cupones** para crear, ver, activar y desactivar cupones.
- Cada cupón ofrece **un porcentaje de descuento, envío gratis o las dos cosas**.
- Campo **código** en la pantalla de pago: el servidor lo valida y lo aplica, y Bold cobra el total ya rebajado.
- **Usos máximos** por cupón: 1 por defecto, o sin límite.
- El admin de pedidos muestra el cupón usado y el descuento de cada pedido.

## Fuera de alcance

- Cuentas de cliente o cupones ligados a una persona.
- Descuentos de monto fijo, compra mínima y cupones por categoría o producto.
- Cupones públicos o automáticos, y banners o anuncios del cupón.
- Editar el código, el porcentaje o el envío gratis de un cupón: se desactiva y se crea otro.

## Lo que no puede pasar (anti-objetivos)

- Que el descuento lo calcule o lo decida el navegador.
- Que un cupón de 1 uso se use dos veces, por ejemplo con dos pedidos al mismo segundo.
- Que un pago abandonado o un pedido cancelado deje el cupón gastado para siempre.
- Que alguien adivine códigos probando muchos seguidos.
- Que los cupones se puedan listar desde el sitio público.

## Decisiones

**Acordadas con Cesar**
1. **Enfoque A:** los usos se calculan a partir de los pedidos; el cupón no lleva contador propio.
2. **Cuándo se gasta:** al crearse el pedido, no al pagarse.
3. **Alcance:** el porcentaje aplica a **toda la tienda**, es decir, a todas las líneas del pedido, incluidas las que están en oferta, los precios por volumen y la merch. No aplica al domicilio.
4. **Envío gratis:** el cupón puede poner en $0 el costo de domicilio. Se puede combinar con un porcentaje o usar solo.
5. **Usos máximos:** un entero ≥ 1, o vacío (sin límite). Por defecto, 1.
6. **Error genérico:** "Este cupón no es válido" en todos los casos (no existe, está inactivo, venció o se agotó).

**Decisiones de Claude (revisar)**
7. **Regla de uso:** un pedido ocupa el cupón si `payment_status = 'paid'`, o si `status <> 'cancelled'` y no es un pedido de Bold abandonado. "Abandonado" significa `payment_method = 'bold'`, `payment_status <> 'paid'` y creado hace más de **2 horas**.
   - Si se cancela el pedido, el cupón se libera.
   - Si un pago de Bold se abandona, el cupón se libera solo a las 2 horas, sin ninguna tarea programada.
   - Un pedido pagado después de cancelado (`paid_after_cancel`) sigue contando, porque sí se cobró con descuento.
   - Riesgo aceptado: si alguien paga un pedido de Bold después de las 2 horas y otra persona ya usó el mismo cupón, ese cupón terminaría usado dos veces. Es poco probable.
8. **Rechazo de Bold:** dentro de las 2 horas, un pedido con el pago rechazado sigue ocupando el cupón, porque el cliente puede reintentar o pasar a pago por QR sobre el mismo pedido.

## Enfoques considerados

- **A: usos calculados desde los pedidos (elegido).** La cuenta nunca se descuadra, y cancelar un pedido libera el cupón sin hacer nada más. A cambio, hay que modificar `create_order_v2` para que bloquee el cupón y cuente sus usos en la misma operación.
- **B: contador en el cupón.** Obliga a sumar y restar en cada camino (admin, webhook de Bold, caducidad). Si se olvida uno, la cuenta se descuadra. Descartado.
- **Cupones en el código o en variables de entorno.** No permitirían crearlos desde el admin. Descartado.

## Modelo de datos (migración nueva)

Tabla `coupons`:
- `id uuid pk`
- `code text unique not null`: se guarda en mayúsculas y sin espacios. Formato `^[A-Z0-9-]{4,32}$`.
- `percent int not null default 0 check (percent between 0 and 100)`
- `free_shipping boolean not null default false`
- `check (percent > 0 or free_shipping)`: un cupón siempre da algo.
- `max_uses int null check (max_uses is null or max_uses >= 1)`: null significa sin límite.
- `active boolean not null default true`
- `expires_at timestamptz null`
- `note text null`: para quién es; solo visible en el admin.
- `created_at timestamptz default now()`
- RLS: ninguna política para `anon`. Políticas de select, insert y update para `authenticated` con `is_admin()`, como el resto de tablas del admin (ver `20261104000200_admin_allowlist.sql`). El checkout lee la tabla con el service role.

Columnas nuevas en `orders`:
- `coupon_id uuid null references coupons(id)`
- `coupon_code text null`: copia del código, para mostrarlo aunque el cupón cambie después.
- `discount int not null default 0 check (discount >= 0)`: pesos descontados de los productos.
- Índice en `orders(coupon_id)`.
- Con envío gratis, `delivery_fee` se guarda en 0. La zona elegida queda guardada en `delivery_zone`, como hoy.

Cambios en `create_order_v2` (se redefine en la migración nueva; `p_order` incluye además `coupon_id`, `coupon_code` y `discount`):
- Si llega `coupon_id`: bloquea el cupón con `FOR UPDATE` y vuelve a comprobar que esté activo, que no haya vencido y que sus usos, según la regla 7, sean menores que `max_uses`. Si algo falla, lanza la excepción `coupon_unavailable`, y la ruta responde 409 con el error genérico.
- Si el cupón tiene envío gratis, exige `delivery_fee = 0`.
- Verificación nueva (hoy solo revisa `total >= 0`):
  - `0 <= discount <= suma de las líneas`
  - `total = suma de las líneas − discount + delivery_fee`
  - Si llega `coupon_id`: `discount = round(suma de las líneas × percent / 100)`. Esta cuenta se puede rehacer en la base, porque el porcentaje aplica a todas las líneas.

## Cálculo en el servidor

- `schema.ts`: campo opcional `couponCode`, que se normaliza a mayúsculas, con un máximo de 32 caracteres.
- `/api/checkout`: si llega un código, carga el cupón con el service client. Si no es válido, responde 409 `{ error, coupon: true }` antes de crear el pedido.
- `price-cart.ts` recibe `{ percent, freeShipping }` o nada, y calcula:
  - `discount = round(subtotal × percent / 100)`
  - `deliveryFee = freeShipping ? 0 : tarifa de la zona`
  - `total = subtotal − discount + deliveryFee`
  - Las reglas de zona y de tipo de entrega no cambian: el envío gratis solo pone la tarifa en $0, no permite zonas o entregas que hoy no están permitidas.
- El mínimo de Bold (`BOLD_MIN_AMOUNT`) se compara con el total ya rebajado. Si el total queda en $0, solo se permite el pago por QR (WhatsApp), con el mensaje que ya existe.
- El mensaje de WhatsApp y el correo al cliente muestran "Cupón CODIGO: −$X" y, si aplica, "Envío gratis".
- `retry` y `switch-to-qr` leen `orders.total` y no recalculan nada. El revisor lo verificó.

## Pantalla de pago (`CheckoutClient`)

- Un enlace discreto, "¿Tienes un cupón?", abre un campo y el botón "Aplicar".
- "Aplicar" llama a `POST /api/coupon/check`, que solo devuelve `{ valid, percent, freeShipping }`.
- Ese endpoint exige un token de Turnstile, igual que el checkout, y usa además el limitador en memoria de `order-lookup/route.ts` como refuerzo. No se agrega una tabla ni un servicio nuevo para limitar peticiones.
- El resumen del pedido muestra la línea de descuento y el domicilio en $0 cuando aplica.
- La validación definitiva la hace `/api/checkout`. Si ahí el cupón ya no vale, se muestra el error genérico, se quita el cupón y el cliente decide si sigue sin él.
- Todos los textos van en ES y EN (`es.json` y `en.json`).

## Admin

- **/admin/cupones** muestra una lista con código, beneficio (por ejemplo "25 %", "Envío gratis" o "10 % + envío gratis"), usos sobre el máximo, vencimiento, estado e interruptor de activo.
- Formulario "Nuevo cupón":
  - código, con un botón "Generar" que crea uno aleatorio de 8 caracteres
  - porcentaje (0–100)
  - casilla "Envío gratis"
  - usos máximos (1 por defecto, con casilla "Sin límite")
  - vencimiento opcional
  - nota
- La sección se agrega al menú de `AdminShell`.
- Las Server Actions usan la misma verificación de admin que las demás (`getAdminSession` y la lista blanca).
- **/admin/pedidos** muestra "Cupón CODIGO −$X" y "Envío gratis" en los pedidos que los tengan.
- Ningún cupón real va en la migración ni en el repo. Cesar los crea desde el admin.

## Seguridad

- Turnstile y un error genérico en `/api/coupon/check` para impedir que se adivinen códigos.
- Los códigos generados tienen 8 caracteres. Los escritos a mano necesitan al menos 4, a criterio de Cesar.
- La tabla `coupons` nunca se expone a `anon`.
- Antes de publicar, correr `/auditoria-seguridad` o al menos `security-review`, porque el cambio toca pagos.

## Pruebas

- Unitarias (`node:test`, como `price-cart.test.ts`):
  - porcentaje sobre el subtotal, sin tocar el domicilio
  - envío gratis solo
  - porcentaje con envío gratis
  - redondeo
  - 100 %
  - total en $0 rechazado para Bold
  - sin cupón, el resultado es igual al de hoy
  - reglas de zona intactas con envío gratis
- `schema.test.ts`: normalización y formato de `couponCode`.
- SQL, en local o staging:
  - dos pedidos simultáneos con un cupón de 1 uso: solo pasa uno
  - un pedido cancelado libera el cupón
  - un pedido de Bold sin pagar libera el cupón después de 2 horas
  - un `discount` que no cuadra con el porcentaje hace fallar la creación del pedido
- Prueba manual en local: aplicar un cupón, crear un pedido con QR y ver el descuento en el admin.

## Queda a criterio de quien implemente

- Los nombres de archivos y componentes.
- Si el conteo de usos se hace con una función SQL compartida (recomendado: la misma regla en `create_order_v2`, en el check y en la lista del admin) o con consultas separadas.
- El diseño visual del campo y del admin, usando los componentes existentes (`PageHeader`, `Switch`, etc.).

## Después

- `vault/Decisions.md` no existe en este PC (ver memoria). Registrar la decisión en `docs/decisions.md` y avisar.
