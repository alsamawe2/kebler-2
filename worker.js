/* ============================================================
   Kepler Optics — Order Backend (Cloudflare Worker)
   يخفي توكن تيليجرام + أكواد الخصم + يتحقق من الأسعار (منع التلاعب)
   + تسجيل دخول Google مطلوب للكود + كود لمرة واحدة لكل حساب (عبر KV)
   ------------------------------------------------------------
   الأسرار (Secrets في Cloudflare):
     TG_TOKEN      = توكن البوت
     TG_CHAT       = 209943943
     PROMO_CODES   = {"yourcode":{"discount":15,"active":true}}
     ZAIN_NUMBER   = رقم محفظة زين كاش (يظهر بعد الطلب فقط)
   ربط (في wrangler.jsonc):
     USED_PROMOS   = KV namespace لتسجيل استخدام الأكواد (اختياري — لو غير مربوط يبقى الموقع يعمل)
   ============================================================ */

const ALLOWED_ORIGINS = [
  "https://kepler-iq.com",
  "https://www.kepler-iq.com",
  "https://alsamawe2.github.io",
];

// معرّف تطبيق Google (علني — للتحقق من جمهور التوكن)
const G_CLIENT_ID = "998769763298-s0f5ef138c9jora947qsn2tkrq671iud.apps.googleusercontent.com";

const PRICES = { 1:15000, 2:90000, 3:6000, 4:15000, 5:15000, 6:15000, 7:15000, 8:15000, 10:15000, 11:15000, 12:15000, 13:15000, 14:15000, 15:15000, 16:15000, 17:15000, 18:48000, 19:15000, 20:15000, 21:15000, 22:15000, 23:15000, 24:15000, 25:15000, 26:15000, 27:15000, 28:15000, 29:15000, 30:15000, 101:20000, 102:30000, 103:80000, 104:200000, 105:220000 };
// عرض عدسات HD: 55,000 لغاية 15 كانون الثاني 2027 (بتوقيت بغداد)، بعدها يرجع 90,000 تلقائياً
const HD_OFFER = { id: 2, price: 55000, end: Date.parse("2027-01-15T00:00:00+03:00") };
function unitPrice(id) {
  if (id === HD_OFFER.id && Date.now() < HD_OFFER.end) return HD_OFFER.price;
  return PRICES[id];
}
const VARIANTS = { 3: { "60 ml": 6000, "130 ml": 10500 }, 24: { "ذهبي / عدسة وردية": 15000, "أسود / عدسة داكنة": 15000 } };

// السعر من هنا فقط؛ منتج أو خيار غير معروف = null ويُرفض الطلب
function priceOf(it) {
  const id = parseInt(it && it.id, 10), variant = String((it && it.variant) || "");
  if (VARIANTS[id] && variant) return Object.hasOwn(VARIANTS[id], variant) ? VARIANTS[id][variant] : null;
  return PRICES[id] == null ? null : unitPrice(id);
}

function getPromos(env) { try { return JSON.parse(env.PROMO_CODES || "{}"); } catch { return {}; } }
function cors(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Vary": "Origin", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type",
           "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
}

// ── حماية من الإغراق (spam) ──
// 1) ربط Cloudflare Rate Limiting (ORDER_LIMIT) إن وُجد في wrangler.jsonc
// 2) وإلا حدّ بسيط داخل الذاكرة لكل IP (أفضل جهد)
const _hits = new Map();
async function limited(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (env.ORDER_LIMIT) { try { const { success } = await env.ORDER_LIMIT.limit({ key: ip }); return !success; } catch {} }
  const now = Date.now(), arr = (_hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); _hits.set(ip, arr);
  if (_hits.size > 5000) _hits.clear();
  return arr.length > 8;                                   // 8 طلبات/دقيقة لكل IP
}
function json(data, origin, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors(origin) } });
}
const fmt = (n) => Number(n).toLocaleString("en-US");

// التحقق من توكن Google وإرجاع البريد الموثّق (أو null)
async function verifyGoogle(idToken) {
  if (!idToken) return null;
  try {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken));
    if (!r.ok) return null;
    const d = await r.json();
    if (d.aud !== G_CLIENT_ID) return null;                    // التوكن لتطبيق آخر
    if (d.email_verified !== "true" && d.email_verified !== true) return null;
    return d.email ? String(d.email).toLowerCase() : null;
  } catch { return null; }
}
const usedKey = (code, email) => "used:" + code + ":" + email;

// تنسيق فحص النظر المرفق مع الطلب (SPH/CYL/AXIS لكل عين)
function rxVal(v) { const s = String(v == null ? "" : v).slice(0, 10).trim(); return s || "—"; }
function fmtRx(rx) {
  if (!rx || (!rx.od && !rx.os)) return "";
  const od = rx.od || {}, os = rx.os || {};
  return "📋 فحص النظر المرفق:\n"
    + "  العين اليمنى OD: SPH " + rxVal(od.sph) + " | CYL " + rxVal(od.cyl) + " | AXIS " + rxVal(od.axis) + "\n"
    + "  العين اليسرى OS: SPH " + rxVal(os.sph) + " | CYL " + rxVal(os.cyl) + " | AXIS " + rxVal(os.axis) + "\n"
    + (rx.date ? "  تاريخ الفحص: " + String(rx.date).slice(0, 12) + "\n" : "");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    const url = new URL(request.url);
    if (request.method === "GET") return new Response("Kepler order API ✓", { headers: { "Content-Type": "text/plain" } });
    if (request.method !== "POST") return json({ ok: false, error: "method" }, origin, 405);

    if (await limited(env, request)) return json({ ok:false, error:"rate" }, origin, 429);
    if (Number(request.headers.get("Content-Length") || 0) > 20000) return json({ ok:false, error:"too large" }, origin, 413);
    let body;
    try { body = await request.json(); } catch { return json({ ok:false, error:"bad json" }, origin, 400); }
    if (!body || typeof body !== "object") return json({ ok:false, error:"bad json" }, origin, 400);
    const PROMO_CODES = getPromos(env);

    // ── التحقق من كود خصم (يتطلب تسجيل دخول) ──
    if (url.pathname.endsWith("/promo")) {
      const code = String(body.code || "").trim().toLowerCase();
      const p = PROMO_CODES[code];
      if (!p || !p.active) return json({ ok:false }, origin);
      const email = await verifyGoogle(body.token);
      if (!email) return json({ ok:false, error:"login" }, origin);          // لازم دخول
      if (env.USED_PROMOS) {
        const used = await env.USED_PROMOS.get(usedKey(code, email));
        if (used) return json({ ok:false, error:"used" }, origin);           // مستخدم مسبقاً
      }
      return json({ ok:true, discount: p.discount }, origin);
    }

    // ── استلام طلب ──
    if (url.pathname.endsWith("/order")) {
      const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
      const name  = String(body.name  || "").trim().slice(0,80);
      const phone = String(body.phone || "").trim().slice(0,30);
      const addr  = String(body.addr  || "").trim().slice(0,200);
      const promoCode = String(body.promo || "").trim().toLowerCase();
      if (!items.length || !name || !phone) return json({ ok:false, error:"missing" }, origin, 400);
      if (items.some(it => priceOf(it) == null)) return json({ ok:false, error:"unknown item", detail:"منتج غير متوفر بالسلة، حدّث الصفحة وأضفه من جديد" }, origin, 400);

      // التحقق من الخصم (دخول + لمرة واحدة) قبل أي شيء
      let email = null, applyPromo = false;
      const p = PROMO_CODES[promoCode];
      if (promoCode && p && p.active) {
        email = await verifyGoogle(body.token);
        if (!email) return json({ ok:false, error:"login" }, origin);
        if (env.USED_PROMOS) {
          const used = await env.USED_PROMOS.get(usedKey(promoCode, email));
          if (used) return json({ ok:false, error:"used" }, origin);
        }
        applyPromo = true;
      }

      let total = 0;
      const lineTexts = items.map((it, i) => {
        const id = parseInt(it.id, 10);
        const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
        const variant = it.variant ? String(it.variant).slice(0, 60) : "";
        const unit = priceOf(it);
        const sum = unit * qty; total += sum;
        const nm = String(it.name || ("#"+id)).slice(0,60);
        return (i+1)+". "+nm+(variant?" - "+variant:"")+" × "+qty+"  ➜  "+fmt(sum)+" د.ع";
      });

      let discountLine = "💰 المجموع: "+fmt(total)+" د.ع";
      if (applyPromo) {
        const disc = Math.round(total * p.discount / 100);
        discountLine = "💰 المجموع الأصلي: "+fmt(total)+" د.ع\n"
          + "🏷️ كود الخصم: "+promoCode+" (-"+p.discount+"%)  [حساب: "+email+"]\n"
          + "✅ الإجمالي بعد الخصم: "+fmt(total-disc)+" د.ع";
        total = total - disc;
      }

      const orderNum = Date.now().toString().slice(-6);
      const PAY_LABELS = { cash: "الدفع عند الاستلام", zain: "زين كاش (تحويل مسبق — بانتظار الإيصال)" };
      const payLabel = PAY_LABELS[body.payMethod] || String(body.payMethod || "—").slice(0, 30);
      let msg = "🛍 طلب جديد #"+orderNum+" — كيبلر للبصريات\n━━━━━━━━━━━━━━━\n"
        + lineTexts.join("\n") + "\n━━━━━━━━━━━━━━━\n"
        + discountLine + "\n"
        + "💳 الدفع: "+payLabel+"\n"
        + (body.rx ? "🩺 يرغب بتحويلها إلى نظارة طبية — تواصل معه بخصوص العدسات\n" + fmtRx(body.rxData) : "")
        + "━━━━━━━━━━━━━━━\n"
        + "👤 الاسم: "+name+"\n📞 الهاتف: "+phone
        + (addr ? "\n📍 العنوان: "+addr : "")
        + (body.notes ? "\n📝 ملاحظات: "+String(body.notes).slice(0,200) : "")
        + "\n━━━━━━━━━━━━━━━\n⏰ "+new Date().toLocaleString("ar-IQ");
      if (!env.TG_TOKEN || !env.TG_CHAT) return json({ ok:false, error:"config", detail:"TG_TOKEN/TG_CHAT غير مضبوطة" }, origin, 500);
      const tgUrl = "https://api.telegram.org/bot" + env.TG_TOKEN + "/sendMessage";
      const r = await fetch(tgUrl, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ chat_id: env.TG_CHAT, text: msg }) });
      const d = await r.json().catch(() => ({}));
      if (!d.ok) { console.log("Telegram error:", JSON.stringify(d)); return json({ ok:false, error:"telegram", detail: d.description || "" }, origin, 502); }

      // تسجيل الكود كمستخدم (بعد نجاح الطلب فقط)
      if (applyPromo && email && env.USED_PROMOS) {
        try { await env.USED_PROMOS.put(usedKey(promoCode, email), Date.now().toString()); } catch {}
      }

      const resp = { ok:true, orderNum, total };
      if (body.payMethod === "zain") resp.zain = env.ZAIN_NUMBER || "";
      return json(resp, origin);
    }

    return json({ ok:false, error:"not found" }, origin, 404);
  },
};
