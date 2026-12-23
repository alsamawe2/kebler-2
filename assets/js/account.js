/* الحساب: تسجيل بالاسم والهاتف، ربط Google، الفحص المحفوظ، والطلبات السابقة.
   ماكو قاعدة بيانات للزبائن: كلشي ينحفظ على جهاز الزبون فقط. */
import { G_CLIENT_ID } from "./config.js";
import { $, esc, iqd, cleanPhone, isIraqiPhone, today, toast } from "./utils.js";
import * as store from "./store.js";
import { openLayer, closeLayer, isOpen } from "./layers.js";
import { rxTable, readRxTable, rxFilled } from "./rx.js";

const RECHECK_MONTHS = 6;
const PAY = { cash: "عند الاستلام", zain: "زين كاش" };

export function openAccount({ needGoogle = false } = {}) {
  if (!store.getUser()) { openLayer("auth"); showGoogleButton("gSignin"); return; }
  renderAccount();
  openLayer("account");
  if (needGoogle) $("accLink").scrollIntoView({ block: "center" });
}

// ── Google (ينحمّل بس لما نحتاجه) ──
let gsi;
const loadGsi = () => (gsi ||= new Promise((resolve, reject) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client";
  s.onload = () => { google.accounts.id.initialize({ client_id: G_CLIENT_ID, callback: onGoogle }); resolve(); };
  s.onerror = () => { gsi = null; s.remove(); reject(new Error("gsi")); };
  document.head.append(s);
}));
async function showGoogleButton(id) {
  const box = $(id);
  if (/Instagram|FBAN|FBAV|FB_IAB/.test(navigator.userAgent)) {
    box.innerHTML = `<p class="hint">دخول Google ما يشتغل داخل تطبيق إنستغرام. افتح الموقع من Chrome أو Safari.</p>`;
    return;
  }
  try {
    await loadGsi();
    box.replaceChildren();
    google.accounts.id.renderButton(box, { theme: "filled_black", shape: "pill", size: "large", locale: "ar", width: 240 });
  } catch { box.innerHTML = `<p class="hint">تعذّر تحميل دخول Google، تأكد من الإنترنت.</p>`; }
}

/** يفك الجزء الأوسط من JWT. مشفّر base64url وبيه حروف عربية، فلازم تحويل قبل atob. */
export function decodeJwt(token) {
  const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
function onGoogle({ credential }) {
  try {
    const p = decodeJwt(credential);
    store.signIn({ name: store.getUser()?.name || p.name || p.given_name || "زبون كيبلر", email: p.email, picture: p.picture || "" }, { token: credential, exp: p.exp * 1000 });
    closeLayer("auth");
    toast(`أهلاً ${store.getUser().name.split(" ")[0]}`);
  } catch (e) { console.error(e); toast("ما نجح الدخول، حاول مرة ثانية", "err"); }
}

function register(e) {
  e.preventDefault();
  const name = $("regName").value.trim(), phone = cleanPhone($("regPhone").value);
  if (name.length < 2) { toast("اكتب اسمك", "err"); $("regName").focus(); return; }
  if (!isIraqiPhone(phone)) { toast("الرقم لازم 11 رقم ويبدأ بـ 07", "err"); $("regPhone").focus(); return; }
  store.signIn({ name, phone });
  closeLayer("auth");
  toast(`تم إنشاء حسابك، أهلاً ${name.split(" ")[0]}`);
  openAccount();
}

// ── العرض ──
function avatar(el, user) {
  el.textContent = (user?.name || "؟").charAt(0).toUpperCase();
  if (!user?.picture?.startsWith("https://")) return;
  const pic = new Image();
  pic.referrerPolicy = "no-referrer"; pic.alt = "";
  pic.onload = () => el.replaceChildren(pic);
  pic.src = user.picture;
}
function renderNav() {
  const u = store.getUser();
  avatar($("userAv"), u);
  $("userName").textContent = u ? u.name.split(" ")[0] : "دخول";
}
function renderAccount() {
  const u = store.getUser(), rx = store.getRx();
  avatar($("accAv"), u);
  $("accName").textContent = u.name;
  $("accMail").textContent = u.email || u.phone;
  const live = Boolean(store.googleToken());
  $("accLink").hidden = live;
  $("accLinkText").textContent = u.email ? "جدّد الدخول بـ Google لاستخدام أكواد الخصم" : "اربط حسابك بـ Google لاستخدام أكواد الخصم";
  if (!live) showGoogleButton("gLink");
  $("accRx").innerHTML = rxTable("rx", rx);
  $("rxDate").value = rx?.date || today(); $("rxDate").max = today();
  renderRecheck(); renderOrders();
}
function renderRecheck() {
  const rx = store.getRx(), box = $("rxCount");
  if (!rx?.date) { box.innerHTML = ""; return; }
  const from = new Date(`${rx.date}T00:00:00`), due = new Date(from);
  due.setMonth(due.getMonth() + RECHECK_MONTHS);
  const days = Math.ceil((due - Date.now()) / 86_400_000);
  if (Number.isNaN(days)) { box.innerHTML = ""; return; }
  box.innerHTML = days > 0
    ? `<div class="rx-cd">باقي <b>${days}</b> يوم على موعد إعادة الفحص <span>(${due.toLocaleDateString("ar-IQ")})</span><progress max="${due - from}" value="${Math.max(0, Date.now() - from)}"></progress></div>`
    : `<div class="rx-cd over">فحصك صار له أكثر من ${RECHECK_MONTHS} أشهر — ننصح بإعادته قبل طلب عدسات طبية</div>`;
}
function renderOrders() {
  const orders = store.myOrders();
  $("ordHist").innerHTML = !orders.length ? `<p class="ord-empty">ماكو طلبات سابقة بعد</p>` : orders.map((o) => `<div class="oh-row">
    <div class="oh-top"><b><bdi>#${esc(o.num)}</bdi></b><span>${new Date(o.ts).toLocaleDateString("ar-IQ")}</span></div>
    <div class="oh-items">${(o.items || []).map((i) => `${esc(i.n)}${i.v ? ` (${esc(i.v)})` : ""} ×${esc(i.q)}`).join("، ")}</div>
    <div class="oh-bot"><span>${PAY[o.pay] || ""}</span><b>${iqd(o.total)}</b></div></div>`).join("");
}
function saveRx() {
  const rx = readRxTable("rx");
  if (!rxFilled(rx)) return toast("أدخل قياسات الفحص أولاً", "err");
  store.saveRx({ ...rx, date: $("rxDate").value || today() });
  renderRecheck();
  toast("انحفظ فحصك ✓");
}

export const actions = {
  account: () => openAccount(),
  "save-rx": saveRx,
  logout() { store.signOut(); closeLayer("account"); toast("تم تسجيل الخروج", "info"); },
};
export function initAccount() {
  renderNav();
  $("regForm").addEventListener("submit", register);
  store.onChange(() => { renderNav(); if (isOpen("account") && store.getUser()) renderAccount(); });
}
