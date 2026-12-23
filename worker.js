/* ============================================================
   Kepler Optics — Order API (Cloudflare Worker)

   POST /order  يستلم الطلب، يحسب السعر من الكتالوج، ويرسله إلى تيليجرام
   POST /promo  يتحقق من كود الخصم (يتطلب تسجيل دخول Google)

   الأسرار (Cloudflare ← Settings ← Variables, النوع Secret):
     TG_TOKEN, TG_CHAT, ZAIN_NUMBER
     PROMO_CODES = {"yourcode":{"discount":15,"active":true}}
   ربط اختياري:
     USED_PROMOS (KV)          كود لمرة واحدة لكل حساب
     ORDER_LIMIT (Rate limit)  حدّ أدق للطلبات من الحدّ الداخلي
   ============================================================ */

import { getItem, unitPrice, SUN } from "./assets/js/catalog.js";

const ALLOWED_ORIGINS = new Set([
  "https://kepler-iq.com",
  "https://www.kepler-iq.com",
  "https://alsamawe2.github.io",
]);
const G_CLIENT_ID = "998769763298-s0f5ef138c9jora947qsn2tkrq671iud.apps.googleusercontent.com";
const TIME_ZONE = "Asia/Baghdad";
const MAX_BODY = 20_000;
const MAX_ITEMS = 30;
const PAY_LABELS = { cash: "الدفع عند الاستلام", zain: "زين كاش (تحويل مسبق — بانتظار الإيصال)" };
const RULE = "━━━━━━━━━━━━━━━";

// ── أدوات ──
const iqd = (n) => Number(n).toLocaleString("en-US") + " د.ع";

/** نص بسطر واحد: يمنع تزوير أسطر داخل رسالة التيليجرام. */
const line = (v, max) =>
  String(v ?? "").replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]+/gu, " ").trim().slice(0, max);

function headers(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://kepler-iq.com",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  };
}
const reply = (origin, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers(origin) } });

/** خطأ متوقع يرجع للزبون برمز واضح. */
class ApiError extends Error {
  constructor(code, status = 400, detail = "") { super(code); this.code = code; this.status = status; this.detail = detail; }
}

// ── حدّ الطلبات لكل IP ──
const hits = new Map();
async function rateLimited(env, ip) {
  if (env.ORDER_LIMIT) {
    try { return !(await env.ORDER_LIMIT.limit({ key: ip })).success; } catch { /* نرجع للحدّ الداخلي */ }
  }
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
  return recent.length > 8;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ApiError("too large", 413);
  let body;
  try { body = JSON.parse(text); } catch { throw new ApiError("bad json"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError("bad json");
  return body;
}

// ── أكواد الخصم ──
async function verifyGoogle(idToken) {
  if (!idToken || typeof idToken !== "string") return null;
  try {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken));
    if (!r.ok) return null;
    const d = await r.json();
    if (d.aud !== G_CLIENT_ID || String(d.email_verified) !== "true" || !d.email) return null;
    return String(d.email).toLowerCase();
  } catch { return null; }
}

function findPromo(env, code) {
  let all = {};
  try { all = JSON.parse(env.PROMO_CODES || "{}"); } catch { console.error("PROMO_CODES is not valid JSON"); }
  const promo = Object.hasOwn(all, code) ? all[code] : null;
  const discount = Number(promo?.discount);
  return promo?.active && discount > 0 && discount <= 100 ? { code, discount } : null;
}

/** يتحقق من الدخول وأن الحساب ما استخدم الكود قبل. */
async function claimPromo(env, promo, token) {
  const email = await verifyGoogle(token);
  if (!email) throw new ApiError("login", 200);
  const key = `used:${promo.code}:${email}`;
  if (env.USED_PROMOS && (await env.USED_PROMOS.get(key))) throw new ApiError("used", 200);
  return { ...promo, email, key };
}

// ── الطلب ──
function priceItems(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new ApiError("missing");
  return raw.slice(0, MAX_ITEMS).map((it) => {
    const item = getItem(it?.id);
    // منتج مو بالكتالوج = مرفوض. ما نقبل أي سعر جاي من المتصفح.
    if (!item) throw new ApiError("item", 400, "منتج غير متوفر — حدّث الصفحة وحاول مرة ثانية");
    const qty = Math.min(99, Math.max(1, Number.parseInt(it.qty, 10) || 1));
    const variant = line(it.variant, 60);
    return { item, qty, variant, sum: unitPrice(item, variant) * qty };
  });
}

/** رقم مثل 1223-K7QM. نفس ref ينتج نفس الرقم، فالطلب المكرر ينكشف فوراً. */
async function orderNumber(ref, now) {
  const seed = /^[\w-]{8,64}$/.test(ref) ? ref : crypto.randomUUID();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed)));
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const tail = [...hash.slice(0, 4)].map((b) => abc[b % 32]).join("");
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (t) => parts.find((p) => p.type === t).value;
  return `${part("month")}${part("day")}-${tail}`;
}

function rxLines(rx) {
  if (!rx || typeof rx !== "object" || (!rx.od && !rx.os)) return [];
  const eye = (label, e) =>
    `  ${label}: SPH ${line(e?.sph, 10) || "—"} | CYL ${line(e?.cyl, 10) || "—"} | AXIS ${line(e?.axis, 10) || "—"}`;
  return ["📋 فحص النظر المرفق:", eye("العين اليمنى OD", rx.od), eye("العين اليسرى OS", rx.os),
    rx.date ? `  تاريخ الفحص: ${line(rx.date, 12)}` : ""];
}

async function sendTelegram(env, text) {
  if (!env.TG_TOKEN || !env.TG_CHAT) { console.error("TG_TOKEN/TG_CHAT missing"); throw new ApiError("config", 500); }
  let result;
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TG_CHAT, text: text.slice(0, 4000) }),
    });
    result = await r.json();
  } catch (e) { result = { ok: false, description: e.name }; }
  if (!result.ok) { console.error("Telegram:", result.description); throw new ApiError("telegram", 502); }
}

// ref ← الرد. يحمي من إرسال نفس الطلب مرتين لما النت يقطع ويعيد الزبون المحاولة (أفضل جهد).
const recentOrders = new Map();

async function handleOrder(body, env) {
  const ref = line(body.ref, 64);
  if (ref && recentOrders.has(ref)) return recentOrders.get(ref);

  const name = line(body.name, 80), phone = line(body.phone, 20);
  const addr = line(body.addr, 200), notes = line(body.notes, 200);
  if (!name || !phone) throw new ApiError("missing");
  if (!/^07\d{9}$/.test(phone)) throw new ApiError("phone");

  const lines = priceItems(body.items);
  const code = line(body.promo, 40).toLowerCase();
  const found = code ? findPromo(env, code) : null;
  const promo = found ? await claimPromo(env, found, body.token) : null;

  const subtotal = lines.reduce((s, l) => s + l.sum, 0);
  const discount = promo ? Math.round((subtotal * promo.discount) / 100) : 0;
  const total = subtotal - discount;
  const pay = Object.hasOwn(PAY_LABELS, body.payMethod) ? body.payMethod : "cash";
  const hasLens = lines.some((l) => !l.item.category);
  const wantsRx = (body.rx || hasLens) && lines.some((l) => l.item.category === SUN);

  const now = new Date();
  const orderNum = await orderNumber(ref, now);
  const message = [
    `🛍 طلب جديد #${orderNum} — كيبلر للبصريات`, RULE,
    ...lines.map((l, i) => `${i + 1}. ${l.item.name}${l.variant ? " - " + l.variant : ""} × ${l.qty}  ➜  ${iqd(l.sum)}`), RULE,
    ...(promo
      ? [`💰 المجموع الأصلي: ${iqd(subtotal)}`, `🏷️ كود الخصم: ${promo.code} (-${promo.discount}%)  [حساب: ${promo.email}]`, `✅ الإجمالي بعد الخصم: ${iqd(total)}`]
      : [`💰 المجموع: ${iqd(total)}`]),
    `💳 الدفع: ${PAY_LABELS[pay]}`,
    ...(wantsRx ? ["🩺 يرغب بتحويلها إلى نظارة طبية — تواصل معه بخصوص العدسات", ...rxLines(body.rxData)] : []), RULE,
    `👤 الاسم: ${name}`, `📞 الهاتف: ${phone}`,
    addr && `📍 العنوان: ${addr}`, notes && `📝 ملاحظات: ${notes}`, RULE,
    `⏰ ${now.toLocaleString("ar-IQ", { timeZone: TIME_ZONE })}`,
  ].filter(Boolean).join("\n");

  await sendTelegram(env, message);
  if (promo && env.USED_PROMOS) {
    try { await env.USED_PROMOS.put(promo.key, now.toISOString()); } catch (e) { console.error("KV put:", e.message); }
  }

  const result = { ok: true, orderNum, total, ...(pay === "zain" && { zain: env.ZAIN_NUMBER || "" }) };
  if (ref) {
    if (recentOrders.size > 500) recentOrders.clear();
    recentOrders.set(ref, result);
  }
  return result;
}

async function handlePromo(body, env) {
  const promo = findPromo(env, line(body.code, 40).toLowerCase());
  if (!promo) return { ok: false };
  await claimPromo(env, promo, body.token);
  return { ok: true, discount: promo.discount };
}

const ROUTES = { "/order": handleOrder, "/promo": handlePromo };

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
    if (request.method === "GET") return new Response("Kepler order API ✓", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    try {
      if (request.method !== "POST") throw new ApiError("method", 405);
      if (!ALLOWED_ORIGINS.has(origin)) throw new ApiError("origin", 403);
      const path = new URL(request.url).pathname;
      if (!Object.hasOwn(ROUTES, path)) throw new ApiError("not found", 404);
      if (await rateLimited(env, request.headers.get("CF-Connecting-IP") || "unknown")) throw new ApiError("rate", 429);
      return reply(origin, await ROUTES[path](await readBody(request), env));
    } catch (e) {
      if (e instanceof ApiError) return reply(origin, { ok: false, error: e.code, ...(e.detail && { detail: e.detail }) }, e.status);
      console.error("Unhandled:", e.stack || e);
      return reply(origin, { ok: false, error: "server" }, 500);
    }
  },
};
