/* أدوات عامة: DOM، تنسيق، تخزين، تنبيهات. */
import { IMG_CDN } from "./config.js";

export const $ = (id) => document.getElementById(id);

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** لازم يمر بيه أي نص يدخل على innerHTML. */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const iqd = (n) => `${Number(n || 0).toLocaleString("en-US")} د.ع`;
export const icon = (name, cls = "") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const imgUrl = (key) => `${IMG_CDN}${key}.webp`;
export const img = (key, alt = "", attrs = 'loading="lazy"') =>
  `<img src="${imgUrl(key)}" alt="${esc(alt)}" decoding="async" ${attrs}>`;

// ── أرقام وهواتف ──
/** ٠١٢ و ۰۱۲ ← 012 */
export const latinDigits = (s) =>
  String(s ?? "").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);

/** يقبل 0780… و ٠٧٨٠… و ‎+964 780… ويرجع الصيغة المحلية. */
export function cleanPhone(raw) {
  let d = latinDigits(raw).replace(/\D/g, "");
  if (d.startsWith("00964")) d = d.slice(5);
  else if (d.startsWith("964")) d = d.slice(3);
  if (d.startsWith("7")) d = "0" + d;
  return d.slice(0, 11);
}
export const isIraqiPhone = (p) => /^07\d{9}$/.test(p);

/** نص موحّد للبحث: بدون تشكيل أو فروقات همزات. */
export const normalize = (s) =>
  latinDigits(s).toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0300-\u036f]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();

// ── تواريخ ──
/** تاريخ الجهاز المحلي بصيغة YYYY-MM-DD (toISOString يرجع يوم أمس بعد نص الليل). */
export function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
export const daysUntil = (ts) => Math.ceil((ts - Date.now()) / 86_400_000);

// ── تخزين محلي (قد يكون ممنوع بالتصفح الخاص) ──
export const storage = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* نكمل بدون حفظ */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* نكمل */ } },
};

// ── تنبيه سريع ──
let toastTimer;
export function toast(message, type = "ok") {
  const el = $("toast");
  el.textContent = message;
  el.dataset.type = type;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2800);
}
export const hideToast = () => $("toast").classList.remove("on");

/** POST بمهلة، حتى ما يبقى الزبون ينتظر للأبد إذا النت ضعيف. */
export async function postJson(url, body, timeout = 25_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal,
    });
    return await r.json();
  } finally { clearTimeout(timer); }
}
