// Products with liquor. Selling them online requires checking the buyer's age
// (Ley 1480 de 2011, art. 52) and never selling to minors (Ley 124 de 1994).
// shortcut: fixed list, move it to a product column in the admin if more drinks with liquor are added.
const ALCOHOL_PRODUCTS: ReadonlySet<string> = new Set([
  "9db31b0b-4ca7-44b2-b479-8cb3d284fa14", // Baileys cloud latte
]);

export const hasAlcohol = (productId: string) => ALCOHOL_PRODUCTS.has(productId);

/** Written by the server in the order notes; the admin highlights it. */
export const ALCOHOL_NOTE = "⚠ Lleva licor: pedir documento al entregar (el cliente confirmó ser mayor de edad)";
