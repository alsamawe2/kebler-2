import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { PRODUCTS, LENSES, CATEGORIES, unitPrice } from "../assets/js/catalog.js";

test("كل منتج مكتمل وصوره موجودة", () => {
  for (const p of PRODUCTS) {
    assert.ok(p.name && p.desc && p.imgs.length && CATEGORIES.includes(p.category), `product ${p.id}`);
    for (const k of p.imgs) assert.ok(existsSync(new URL(`../images/${k}.webp`, import.meta.url)), `missing images/${k}.webp`);
  }
});
test("الأرقام غير مكررة والأسعار موجبة", () => {
  const all = [...PRODUCTS, ...LENSES];
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  for (const x of all) for (const v of ["", ...(x.variants || []).map((y) => y.name)]) assert.ok(unitPrice(x, v) > 0, `price ${x.id}`);
});
