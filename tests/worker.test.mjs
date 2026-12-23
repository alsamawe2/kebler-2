// تشغيل: node --test "tests/*.test.mjs"   (بدون أي مكتبات)
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const env = { TG_TOKEN: "t", TG_CHAT: "1", ZAIN_NUMBER: "07000000000", PROMO_CODES: '{"save10":{"discount":10,"active":true},"old":{"discount":50,"active":false}}' };
const customer = { name: "علي", phone: "07801234567", addr: "بغداد", payMethod: "cash" };
const AUD = "998769763298-s0f5ef138c9jora947qsn2tkrq671iud.apps.googleusercontent.com";
let sent = [], ip = 0;

globalThis.fetch = async (url, opt) => {
  if (String(url).includes("tokeninfo")) {
    return String(url).endsWith("good") ? Response.json({ aud: AUD, email: "A@b.c", email_verified: "true" }) : new Response("", { status: 400 });
  }
  sent.push(JSON.parse(opt.body).text);
  return Response.json({ ok: true });
};
async function post(path, body, { origin = "https://kepler-iq.com", from = `10.0.0.${++ip}`, env: e = env } = {}) {
  const r = await worker.fetch(new Request("https://api" + path, {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { Origin: origin, "CF-Connecting-IP": from },
  }), e);
  return { status: r.status, ...(await r.json()) };
}
const order = (extra, opt) => post("/order", { ...customer, ...extra }, opt);

test("السعر من الكتالوج، وسعر المتصفح يُهمل", async () => {
  const r = await order({ items: [{ id: 30, qty: 2, price: 1 }, { id: 103, qty: 1, price: 1 }] });
  assert.equal(r.total, 15000 * 2 + 80000);
});
test("سعر الحجم (variant)", async () => {
  assert.equal((await order({ items: [{ id: 3, variant: "130 ml" }] })).total, 10500);
});
test("عرض HD ينتهي بتاريخه", async () => {
  const real = Date.now;
  Date.now = () => Date.parse("2027-01-14T23:59:00+03:00");
  assert.equal((await order({ items: [{ id: 2 }] })).total, 55000);
  Date.now = () => Date.parse("2027-01-15T00:00:01+03:00");
  assert.equal((await order({ items: [{ id: 2 }] })).total, 90000);
  Date.now = real;
});
test("منتج مجهول أو سعر سالب مرفوض", async () => {
  sent = [];
  const r = await order({ items: [{ id: 105 }, { id: 999, price: -219000 }] });
  assert.deepEqual([r.ok, r.error, sent.length], [false, "item", 0]);
});
test("variant باسم خاصية داخلية ما يخرب السعر", async () => {
  assert.equal((await order({ items: [{ id: 3, variant: "constructor" }] })).total, 6000);
});
test("ما يصير تزوير سطر بالرسالة", async () => {
  sent = [];
  await order({ name: "علي\n✅ تم الدفع", notes: "a\u2028b\r\nc", items: [{ id: 1, name: "وهمي" }] });
  assert.ok(!sent[0].includes("\n✅ تم الدفع") && sent[0].includes("Chanel 4244") && !sent[0].includes("وهمي"));
});
test("موقع غريب مرفوض", async () => {
  assert.equal((await order({ items: [{ id: 1 }] }, { origin: "https://evil.example" })).status, 403);
});
test("رقم هاتف خطأ مرفوض", async () => {
  assert.equal((await order({ phone: "12345678901", items: [{ id: 1 }] })).error, "phone");
});
test("إعادة نفس الطلب ما ترسل رسالة ثانية", async () => {
  sent = [];
  const body = { ref: "abc-12345678", items: [{ id: 1 }] };
  const a = await order(body), b = await order(body);
  assert.equal(sent.length, 1);
  assert.equal(a.orderNum, b.orderNum);
  assert.match(a.orderNum, /^\d{4}-[2-9A-Z]{4}$/);
});
test("الخصم: يحتاج دخول، ومرة وحدة لكل حساب", async () => {
  const kv = new Map();
  const e = { ...env, USED_PROMOS: { get: async (k) => kv.get(k), put: async (k, v) => void kv.set(k, v) } };
  const items = [{ id: 1 }];
  assert.equal((await post("/promo", { code: "save10", token: "bad" })).error, "login");
  assert.equal((await post("/promo", { code: "SAVE10 ", token: "good" }, { env: e })).discount, 10);
  assert.equal((await post("/promo", { code: "old", token: "good" })).ok, false);
  assert.equal((await post("/promo", { code: "constructor", token: "good" })).ok, false);
  assert.equal((await order({ items, promo: "save10", token: "good" }, { env: e })).total, 13500);
  assert.equal((await order({ items, promo: "save10", token: "good" }, { env: e })).error, "used");
});
test("زين كاش يرجّع رقم المحفظة، والكاش لا", async () => {
  assert.equal((await order({ items: [{ id: 1 }], payMethod: "zain" })).zain, "07000000000");
  assert.equal((await order({ items: [{ id: 1 }] })).zain, undefined);
});
test("حجم كبير / JSON خربان / إغراق", async () => {
  assert.equal((await post("/order", "x".repeat(20001))).status, 413);
  assert.equal((await post("/order", "{")).error, "bad json");
  let last;
  for (let i = 0; i < 9; i++) last = await order({ items: [{ id: 1 }] }, { from: "9.9.9.9" });
  assert.equal(last.status, 429);
});
test("تعطل تيليجرام ما يكشف تفاصيل", async () => {
  const r = await order({ items: [{ id: 1 }] }, { env: {} });
  assert.deepEqual([r.status, r.error, r.detail], [500, "config", undefined]);
});
test("وقت الطلب بتوقيت بغداد", async () => {
  const real = globalThis.Date;
  sent = [];
  globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : ["2026-12-31T22:30:00Z"])); } };
  try { assert.match((await order({ items: [{ id: 1 }] })).orderNum, /^0101-/); } finally { globalThis.Date = real; }
});
