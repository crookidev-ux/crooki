import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCustomerOrderEmail, buildPaidOrderEmail, buildPaymentAlertEmail, parseRecipients } from "./notify.ts";

const order = {
  id: "3f2a9c1e-aaaa-bbbb-cccc-000000000000",
  customer_name: "PRUEBA",
  customer_email: "prueba@example.com",
  customer_phone: "3001234567",
  customer_address: "Calle 36 # 5-70",
  notes: "Sin nueces",
  total: 45400,
  fulfillment: "delivery" as const,
  delivery_zone: "Bocagrande",
  delivery_fee: 6000,
  recipient_phone: "3009876543",
  order_items: [
    { product_name: "Galleta Red Velvet", quantity: 2, unit_price: 12000 },
    { product_name: "Caja x4", quantity: 1, unit_price: 15400 },
  ],
};

test("subject has the short order id and the total", () => {
  const { subject } = buildPaidOrderEmail(order, "BOLD-TX-1");
  assert.equal(subject, `Pedido pagado #3F2A9C1E — $${(45400).toLocaleString("es-CO")}`);
});

test("text carries delivery, zone, address, phones, items, fee, total and Bold ref", () => {
  const { text } = buildPaidOrderEmail(order, "BOLD-TX-1");
  for (const part of [
    "Domicilio",
    "Bocagrande",
    "Calle 36 # 5-70",
    "3001234567",
    "3009876543",
    "Galleta Red Velvet x2",
    `$${(24000).toLocaleString("es-CO")}`,
    `$${(6000).toLocaleString("es-CO")}`,
    `$${(45400).toLocaleString("es-CO")}`,
    "BOLD-TX-1",
    "Sin nueces",
    "PRUEBA",
  ]) {
    assert.ok(text.includes(part), `missing: ${part}\n${text}`);
  }
});

test("pickup: no address or zone lines; numeric strings from the DB are formatted", () => {
  const { subject, text } = buildPaidOrderEmail({
    ...order,
    fulfillment: "pickup",
    delivery_zone: null,
    delivery_fee: "0",
    customer_address: "",
    recipient_phone: null,
    notes: "",
    total: "39400",
    order_items: [{ product_name: "Caja x4", quantity: 1, unit_price: "39400" }],
  });
  assert.ok(subject.endsWith(`$${(39400).toLocaleString("es-CO")}`));
  assert.ok(text.includes("Recoger en tienda"));
  assert.ok(!text.includes("Barrio"));
  assert.ok(!text.includes("Dirección"));
  assert.ok(!text.includes("Notas"));
  assert.ok(text.includes("Ref. Bold: (sin referencia)"));
});

test("parseRecipients splits a comma list and drops blanks", () => {
  assert.deepEqual(parseRecipients(" a@x.co, b@y.co ,,"), ["a@x.co", "b@y.co"]);
  assert.deepEqual(parseRecipients(""), []);
});

test("buildCustomerOrderEmail links the order page in both languages", () => {
  const id = "a7d97215-c8fb-44a4-a7bd-0c80882d3219";
  const paid = buildCustomerOrderEmail({ id, customer_name: "Silvia Mantilla", total: "65000" }, "paid");
  assert.equal(paid.subject, "Pago recibido · Pedido #A7D97215 — Crooki");
  assert.ok(paid.text.includes(`https://www.crookibakebar.com/pedido/${id}`));
  assert.ok(paid.text.includes("¡Hola Silvia!"));
  assert.ok(paid.text.includes("Hi Silvia!"));
  assert.ok(paid.text.includes("$65.000"));
  const received = buildCustomerOrderEmail({ id, customer_name: "", total: 38000 }, "received");
  assert.equal(received.subject, "Pedido recibido #A7D97215 — Crooki");
  assert.ok(received.text.includes("¡Hola! Recibimos tu pedido #A7D97215"));
});

test("payment alert: invalid signature says it was rejected", () => {
  const { subject, text } = buildPaymentAlertEmail({ kind: "invalid_signature", ip: "1.2.3.4", userAgent: "curl", at: "2026-11-04T20:00:00Z" });
  assert.match(subject, /firma inválida/);
  assert.match(text, /rechazó/);
  assert.match(text, /1\.2\.3\.4/);
});

test("payment alert: amount mismatch shows both amounts and the order code", () => {
  const { subject, text } = buildPaymentAlertEmail({
    kind: "amount_mismatch", orderId: "3f2a9c1e-aaaa-bbbb-cccc-000000000000", boldOrderId: "CRK-3F2A9C1E-X",
    expected: 29900, received: 1000, at: "2026-11-04T20:00:00Z",
  });
  assert.match(subject, /#3F2A9C1E/);
  assert.match(text, /\$29\.900/);
  assert.match(text, /\$1\.000/);
  assert.match(text, /NO se marcó como pagado/);
});

test("paid-after-cancel alert asks for a refund", () => {
  const { subject, text } = buildPaymentAlertEmail({
    kind: "paid_after_cancel",
    orderId: "3f2a9c1e-0000-0000-0000-000000000000",
    boldOrderId: "CRK-1",
    amount: 29900,
    at: "2026-11-24T20:00:00Z",
  });
  assert.match(subject, /cancelado #3F2A9C1E/);
  assert.match(text, /\$29\.900/);
  assert.match(text, /devolución/);
});

test("a coupon order shows the coupon and its discount before the total", () => {
  const { text } = buildPaidOrderEmail({ ...order, coupon_code: "X", discount: 2500 }, "BOLD-TX-1");
  const l = text.split("\n");
  assert.ok(l.includes("Cupón X: −$2.500"), text);
  assert.ok(l.indexOf("Cupón X: −$2.500") < l.findIndex((x) => x.startsWith("Total pagado")));
  assert.ok(!buildPaidOrderEmail(order).text.includes("Cupón"));
});

test("a free-shipping order tells the shop the delivery is free", () => {
  const { text } = buildPaidOrderEmail({ ...order, delivery_fee: 0, coupon_code: "X", discount: 0, free_shipping: true });
  const l = text.split("\n");
  assert.ok(l.includes("Cupón X"), text);
  assert.ok(l.includes("Domicilio: Envío gratis"), text);
  assert.ok(buildPaidOrderEmail(order).text.includes(`Domicilio: $${(6000).toLocaleString("es-CO")}`));
});

test("free shipping to a «Consultar» zone is not announced as free", () => {
  const { text } = buildPaidOrderEmail({ ...order, delivery_fee: 0, delivery_zone: "Tierra Bomba", coupon_code: "X", discount: 0, free_shipping: true });
  assert.ok(!text.includes("Envío gratis"), text);
  assert.ok(text.includes("Domicilio: $0"), text);
});
