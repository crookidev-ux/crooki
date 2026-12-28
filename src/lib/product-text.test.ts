import { test } from "node:test";
import assert from "node:assert/strict";
import { productDescription, productName } from "./product-text.ts";

test("uses English when it exists and Spanish when it is missing or blank", () => {
  const p = { name_es: "Fresas navideñas ", name_en: "Christmas strawberries" };
  assert.equal(productName(p, "en"), "Christmas strawberries");
  assert.equal(productName(p, "es"), "Fresas navideñas");
  for (const name_en of ["", "  ", null, undefined]) {
    assert.equal(productName({ ...p, name_en }, "en"), "Fresas navideñas");
  }
  assert.equal(productDescription({ description_es: "Con chocolate", description_en: "" }, "en"), "Con chocolate");
  assert.equal(productDescription({ description_es: null }, "en"), "");
});
