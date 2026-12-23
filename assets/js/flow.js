/* خطوات الطلب: 1 المنتجات ← 2 العدسات ← 3 التوصيل ← تم. */
import { LENSES, SUN, SOLUTION, PRODUCTS, getItem, unitPrice } from "./catalog.js";
import { ORDER_API, GOVERNORATES } from "./config.js";
import { $, esc, iqd, icon, img, cleanPhone, isIraqiPhone, today, toast, hideToast, postJson } from "./utils.js";
import * as store from "./store.js";
import { openLayer, closeLayer, isOpen } from "./layers.js";
import { refreshBasketBar, scrollToShop } from "./shop.js";
import { rxTable, readRxTable, rxFilled } from "./rx.js";
import { openAccount } from "./account.js";

const STEPS = ["المنتجات", "العدسات", "التوصيل"];
const SOLUTION_ITEM = PRODUCTS.find((p) => p.category === SOLUTION);

let step = 1, lensId = 0, rx = null, promo = null, promoText = "", pay = "cash", done = null, sending = false;
let form = { name: "", phone: "", gov: "", addr: "", notes: "" };
let orderRef = "";           // ثابت لنفس الطلب حتى لو انعاد الإرسال

const needsLensStep = () => store.sunglassesQty() > 0 || store.hasContactLenses();
const lens = () => (store.sunglassesQty() ? getItem(lensId) : null);
const subtotal = () => store.cartTotal() + (lens() ? lens().price * store.sunglassesQty() : 0);
const newRef = () => crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function openFlow(at = 1) {
  if (!store.cartCount()) { toast("اختار نظارتك أولاً", "info"); scrollToShop(); return; }
  hideToast();
  const u = store.getUser();
  form = { ...form, ...store.getDelivery(), ...Object.fromEntries(Object.entries(form).filter(([, v]) => v)) };
  form.name ||= u?.name || "";
  form.phone ||= u?.phone || "";
  done = null; orderRef ||= newRef();
  openLayer("flow", { onClose: () => { saveInputs(); done = null; refreshBasketBar(); } });
  refreshBasketBar();
  goTo(at === 2 && !needsLensStep() ? 3 : at);
}

function goTo(n) {
  saveInputs();
  const dir = n < step ? "back" : "fwd";
  step = n;
  render(dir);
  $("flBody").scrollTop = 0;
}
function next() {
  if (done) return closeLayer("flow");
  if (step === 1) goTo(needsLensStep() ? 2 : 3);
  else if (step === 2) goTo(3);
  else submit();
}
function back() {
  if (done || step === 1) closeLayer("flow");
  else goTo(step === 3 && needsLensStep() ? 2 : 1);
}

/** يحفظ المكتوب قبل أي إعادة رسم. */
function saveInputs() {
  if ($("flrx_od_sph")) rx = { ...readRxTable("flrx"), date: rx?.date };
  if ($("flName")) {
    form = { name: $("flName").value.trim(), phone: cleanPhone($("flPhone").value), gov: $("flGov").value, addr: $("flAddr").value.trim(), notes: $("flNotes").value.trim() };
    promoText = $("promoInput").value.trim();
  }
}
/** إعادة رسم بنفس الخطوة بدون حركة وبدون فقدان مكان التمرير أو التركيز. */
function refresh() {
  saveInputs();
  const body = $("flBody"), y = body.scrollTop, focus = document.activeElement?.dataset?.fk;
  render();
  body.scrollTop = y;
  if (focus) body.querySelector(`[data-fk="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

function render(dir = "") {
  $("flSteps").innerHTML = STEPS.map((label, i) => {
    const n = i + 1, state = done || n < step ? "done" : n === step ? "act" : "";
    const clickable = state === "done" && !done && !(n === 2 && !needsLensStep());
    return `${i ? `<li class="fl-line${done || n <= step ? " done" : ""}" aria-hidden="true"></li>` : ""}
      <li class="fl-st ${state}"${state === "act" ? ' aria-current="step"' : ""}><button ${clickable ? `data-act="flow-step" data-n="${n}"` : "disabled"}><i>${state === "done" ? icon("check") : n}</i>${label}</button></li>`;
  }).join("");
  const view = done ? viewDone : [viewItems, viewLenses, viewDelivery][step - 1];
  $("flBody").innerHTML = `<div class="fl-wrap ${dir}">${view()}</div>`;
  if (step === 3 && !done) renderSummary();
  $("flBack").hidden = Boolean(done);
  const btn = $("flNext");
  btn.disabled = sending;
  btn.textContent = sending ? "جاري إرسال طلبك..." : done ? "رجوع للمتجر" : step === 3 ? "تأكيد الطلب ✓" : step === 1 && needsLensStep() ? "التالي: اختار العدسات ←" : "التالي: بيانات التوصيل ←";
}

// ── 1: المنتجات ──
const viewItems = () => `<h2 class="fl-h">المنتجات اللي اخترتها</h2>
  ${store.cartLines().map((l) => `<div class="fl-item">${img(l.item.imgs[0])}
    <div class="fl-item-info"><b><bdi>${esc(l.item.name)}</bdi></b>${l.variant ? `<small><bdi>${esc(l.variant)}</bdi></small>` : ""}
      <div class="fl-item-row">
        <div class="fl-qty"><button data-act="line-qty" data-key="${esc(l.key)}" data-d="1" data-fk="+${esc(l.key)}" aria-label="زيد">+</button><span>${l.qty}</span><button data-act="line-qty" data-key="${esc(l.key)}" data-d="-1" data-fk="-${esc(l.key)}" aria-label="نقص">−</button></div>
        <div class="fl-item-end"><div class="fl-price">${l.unit < l.item.price && !l.item.variants ? `<s>${iqd(l.item.price * l.qty)}</s>` : ""}${iqd(l.total)}</div>
        <button class="fl-rm" data-act="line-remove" data-key="${esc(l.key)}">${icon("trash")} حذف</button></div>
      </div></div></div>`).join("")}
  <button class="fl-more" data-act="add-more">+ أضف منتج ثاني</button>`;

// ── 2: العدسات ──
const option = ({ act, value, on, title, badge = "", tone = "g", desc, price }) =>
  `<button class="fl-opt${on ? " sel" : ""}" data-act="${act}" data-v="${esc(value)}" data-fk="${act}${esc(value)}" aria-pressed="${on}"><span class="fl-ck">${icon("check")}</span>
   <span class="fl-opt-t">${esc(title)} ${badge ? `<span class="fl-bdg ${tone}">${esc(badge)}</span>` : ""}</span><span class="fl-opt-d">${esc(desc)}</span>${price}</button>`;

function viewLenses() {
  const lines = store.cartLines(), glasses = lines.filter((l) => l.item.category === SUN), shown = glasses.length ? glasses : lines;
  let h = `<div class="fl-picked"><div class="fl-picked-imgs">${shown.slice(0, 3).map((l) => img(l.item.imgs[0])).join("")}</div>
    <div class="fl-picked-txt"><small>اللي اخترته</small><b><bdi>${esc(shown.map((l) => l.item.name).join(" · "))}</bdi></b></div>
    <button class="fl-chg" data-act="flow-step" data-n="1">تغيير</button></div>`;
  if (glasses.length) {
    h += `<h2 class="fl-h">اختار العدسات</h2>${option({ act: "lens", value: 0, on: !lens(), title: "شمسية كما هي", badge: "بدون إضافة", desc: "النظارة تجيك بعدساتها الشمسية مثل الصور.", price: `<span class="fl-opt-p free">مشمولة بالسعر</span>` })}
      <h2 class="fl-h sm">أو حوّلها لنظارة طبية</h2><p class="fl-sub">اختار نوع العدسة وانركّبها على نفس الإطار حسب فحص عيونك${store.sunglassesQty() > 1 ? " (السعر لكل نظارة)" : ""}.</p>`;
    for (const l of LENSES) {
      const on = lens() === l;
      h += option({ act: "lens", value: l.id, on, title: l.name, badge: l.badge, tone: l.tone, desc: l.desc, price: `<span class="fl-opt-p">+ ${iqd(l.price)}</span>` });
      if (on) h += `<div class="fl-rx"><b>قياسات الفحص <small>(اختياري)</small></b><p>${store.getRx() ? "عبّيناها من فحصك المحفوظ." : "ما عندك فحص؟ عادي، نتواصل وياك ونرتّبها."}</p>${rxTable("flrx", rx)}</div>`;
    }
  }
  if (store.hasContactLenses() && SOLUTION_ITEM) {
    h += `<h2 class="fl-h">مستلزمات العدسات اللاصقة</h2><p class="fl-sub">المحلول ضروري لتنظيف العدسات وتعقيمها يومياً.</p>`;
    h += SOLUTION_ITEM.variants.map((v) => option({ act: "solution", value: v.name, on: store.inCart(SOLUTION_ITEM.id, v.name), title: `${SOLUTION_ITEM.name} · ${v.name}`, desc: "تنظيف وتعقيم وترطيب العدسات.", price: `<span class="fl-opt-p">+ ${iqd(unitPrice(SOLUTION_ITEM, v.name))}</span>` })).join("");
  }
  return h;
}

// ── 3: التوصيل ──
const field = (id, label, value, attrs = "", required = false) =>
  `<div class="fl-f"><label for="${id}">${label}${required ? " <em>*</em>" : ""}</label><input class="fl-in" id="${id}" value="${esc(value)}" ${attrs}><p class="fl-err" id="${id}Err" hidden></p></div>`;
const payOption = (id, ic, title, note) =>
  `<button class="fl-pay${pay === id ? " sel" : ""}" data-act="pay" data-v="${id}" data-fk="pay${id}" aria-pressed="${pay === id}"><span class="fl-ck">${icon("check")}</span><b>${icon(ic)} ${title}</b><small>${note}</small></button>`;

const viewDelivery = () => `<h2 class="fl-h">بيانات التوصيل</h2>
  <div class="fl-card">
    ${field("flName", "الاسم الكامل", form.name, 'placeholder="اسمك الثنائي أو الثلاثي" autocomplete="name" maxlength="80"', true)}
    ${field("flPhone", "رقم الهاتف", form.phone, 'type="tel" inputmode="tel" dir="ltr" placeholder="07XXXXXXXXX" autocomplete="tel-national" maxlength="18" data-phone', true)}
    <div class="fl-f"><label for="flGov">المحافظة <em>*</em></label><select class="fl-in" id="flGov"><option value="">اختار المحافظة...</option>${GOVERNORATES.map((g) => `<option${g === form.gov ? " selected" : ""}>${g}</option>`).join("")}</select><p class="fl-err" id="flGovErr" hidden></p></div>
    ${field("flAddr", "العنوان التفصيلي", form.addr, 'placeholder="المنطقة، الشارع، أقرب نقطة دالة" autocomplete="street-address" maxlength="150"')}
    ${field("flNotes", "ملاحظات للمندوب <small>(اختياري)</small>", form.notes, 'placeholder="مثال: اتصل قبل الوصول" maxlength="200"')}
  </div>
  <div class="fl-card"><h3 class="fl-sum-h">طريقة الدفع</h3><div class="fl-pays">${payOption("cash", "cash", "عند الاستلام", "تفحص طلبك قبل ما تدفع")}${payOption("zain", "phone", "زين كاش", "تحويل مسبق للمحفظة")}</div></div>
  <div class="fl-card"><h3 class="fl-sum-h">كود الخصم <small>(اختياري)</small></h3>
    <div class="fl-promo"><input class="fl-in" id="promoInput" aria-label="كود الخصم" placeholder="أدخل الكود هنا" autocapitalize="off" value="${esc(promo?.code || promoText)}"><button data-act="promo" id="promoBtn">تطبيق</button></div>
    <p class="fl-promo-msg${promo ? " ok" : ""}" id="promoMsg" role="status">${promo ? `خصم ${promo.discount}% مفعّل ✓` : ""}</p></div>
  <div class="fl-card" id="flSum"></div>
  <p class="fl-note">${icon("shield")} نتصل بيك لتأكيد الطلب قبل الشحن</p>`;

function renderSummary() {
  const row = (label, value, cls = "") => `<div class="fl-row"><span>${label}</span><span class="${cls}">${value}</span></div>`;
  const qty = store.sunglassesQty(), l = lens(), sum = subtotal(), off = promo ? Math.round((sum * promo.discount) / 100) : 0;
  $("flSum").innerHTML = `<h3 class="fl-sum-h">ملخص الطلب</h3>
    ${store.cartLines().map((c) => row(`<bdi>${esc(c.item.name)}</bdi>${c.variant ? ` (<bdi>${esc(c.variant)}</bdi>)` : ""}${c.qty > 1 ? ` ×${c.qty}` : ""}`, iqd(c.total))).join("")}
    ${qty ? (l ? row(`${esc(l.name)}${qty > 1 ? ` ×${qty}` : ""}`, `+ ${iqd(l.price * qty)}`) : row("العدسات (شمسية كما هي)", "مشمولة", "free")) : ""}
    ${row("التوصيل", "مجاني", "free")}${promo ? row(`خصم الكود (${promo.discount}%)`, `- ${iqd(off)}`, "free") : ""}
    <div class="fl-tot"><span>الإجمالي <small>${pay === "zain" ? "زين كاش" : "الدفع عند الاستلام"}</small></span><span>${iqd(sum - off)}</span></div>
    ${l ? `<p class="fl-note">نتواصل وياك لتأكيد الفحص قبل تجهيز العدسات</p>` : ""}`;
}

async function applyPromo() {
  const code = $("promoInput").value.trim().toLowerCase();
  const say = (text, cls = "err") => { const m = $("promoMsg"); if (m) { m.textContent = text; m.className = `fl-promo-msg ${cls}`; } };
  if (!code) return say("أدخل الكود أولاً");
  if (!store.googleToken()) { say("سجّل الدخول بحساب Google حتى تستخدم الكود"); return openAccount({ needGoogle: true }); }
  say("جاري التحقق...", ""); $("promoBtn").disabled = true;
  promo = null;
  try {
    const d = await postJson(`${ORDER_API}/promo`, { code, token: store.googleToken() });
    if (d.ok) { promo = { code, discount: d.discount }; say(`تم تطبيق خصم ${d.discount}% ✓`, "ok"); }
    else say({ login: "انتهت جلسة الدخول، سجّل من جديد", used: "هذا الكود مستخدم مسبقاً بحسابك", rate: "محاولات كثيرة، جرّب بعد دقيقة" }[d.error] || "الكود غير صحيح أو منتهي");
  } catch { say("تعذّر التحقق، تأكد من الإنترنت"); }
  if ($("promoBtn")) { $("promoBtn").disabled = false; renderSummary(); }
}

function validate() {
  saveInputs();
  const errors = {
    flName: form.name.length < 2 && "اكتب اسمك الكامل",
    flPhone: !isIraqiPhone(form.phone) && "الرقم لازم 11 رقم ويبدأ بـ 07",
    flGov: !form.gov && "اختار محافظتك",
  };
  let first = null;
  for (const [id, msg] of Object.entries(errors)) {
    const el = $(id), err = $(`${id}Err`);
    el.classList.toggle("bad", Boolean(msg)); el.setAttribute("aria-invalid", Boolean(msg));
    if (msg) { el.setAttribute("aria-describedby", `${id}Err`); first ||= el; }
    err.hidden = !msg; err.textContent = msg || "";
  }
  if (first) { first.focus({ preventScroll: true }); first.scrollIntoView({ behavior: "smooth", block: "center" }); }
  return !first;
}

const ORDER_ERRORS = {
  login: "سجّل الدخول من جديد حتى تستخدم كود الخصم", used: "كود الخصم مستخدم مسبقاً بحسابك", rate: "محاولات كثيرة، جرّب بعد دقيقة",
  phone: "رقم الهاتف غير صحيح",
};
async function submit() {
  if (sending || !validate()) return;
  const l = lens(), lines = store.cartLines();
  const items = lines.map((c) => ({ id: c.id, qty: c.qty, variant: c.variant, name: c.item.name, price: c.unit }));
  if (l) items.push({ id: l.id, qty: store.sunglassesQty(), variant: "", name: l.name, price: l.price });
  const rxData = l && rxFilled(rx) ? { od: rx.od, os: rx.os, date: rx.date || today() } : undefined;
  if (rxData) store.saveRx(rxData);
  store.saveDelivery({ name: form.name, phone: form.phone, gov: form.gov, addr: form.addr });

  hideToast();
  sending = true; refresh();
  let d;
  try {
    d = await postJson(`${ORDER_API}/order`, {
      ref: orderRef, items, promo: promo?.code || "", token: promo ? store.googleToken() : "", name: form.name, phone: form.phone,
      addr: [form.gov, form.addr].filter(Boolean).join(" — "), notes: form.notes, payMethod: pay, rx: Boolean(l), rxData,
    });
  } catch { d = { error: "network" }; }
  sending = false;

  if (!d.ok) {
    if (d.error === "used" || d.error === "login") promo = null;
    if (isOpen("flow")) refresh();
    toast(ORDER_ERRORS[d.error] || d.detail || (d.error === "network" ? "ما وصل الطلب — تأكد من الإنترنت واضغط تأكيد مرة ثانية" : "صار خلل بإرسال الطلب، حاول مرة ثانية"), "err");
    return;
  }
  store.recordOrder({ num: d.orderNum, total: d.total, pay, items: items.map((i) => ({ n: i.name, q: i.qty, v: i.variant })) });
  done = { num: d.orderNum, total: d.total, zain: d.zain };
  promo = null; promoText = ""; lensId = 0; orderRef = ""; form.notes = "";
  store.clearCart();
  if (isOpen("flow")) { render("fwd"); $("flBody").scrollTop = 0; }
}

const viewDone = () => `<div class="fl-done"><div class="fl-done-ic">${icon("check")}</div><h2>تم استلام طلبك</h2>
  <div class="num">رقم الطلب <bdi>#${esc(done.num)}</bdi></div>
  ${done.zain ? `<div class="fl-zain">حوّل المبلغ <strong>${iqd(done.total)}</strong> إلى محفظة زين كاش<b>${esc(done.zain)}</b><button class="btn-soft" data-act="copy" data-v="${esc(done.zain)}">نسخ الرقم</button><br>وأرسل صورة الإيصال على نفس الرقم لتأكيد طلبك</div>` : ""}
  <p>شكراً لثقتك بكيبلر. راح نتصل بيك لتأكيد الطلب، وبعدها نشحنه لباب بيتك.</p></div>`;

export const actions = {
  "open-order": () => { closeLayer("viewer"); openFlow(1); },
  "flow-start": () => openFlow(2),
  "flow-next": next,
  "flow-back": back,
  "flow-step": ({ n }) => goTo(+n),
  "line-qty": ({ key, d }) => store.changeQty(key, +d),
  "line-remove"({ key }) {
    store.removeLine(key);
    if (!store.cartCount()) { closeLayer("flow"); toast("الطلب صار فارغ", "info"); }
  },
  "add-more"() { closeLayer("flow"); setTimeout(scrollToShop, 80); },
  lens({ v }) {
    saveInputs();
    lensId = +v;
    if (lensId && !rx) rx = store.getRx();
    refresh();
  },
  solution({ v }) {
    if (store.inCart(SOLUTION_ITEM.id, v)) store.removeLine(`${SOLUTION_ITEM.id}|${v}`);
    else store.addToCart(SOLUTION_ITEM.id, v);
  },
  pay({ v }) { pay = v; refresh(); },
  promo: applyPromo,
  async copy({ v }) { try { await navigator.clipboard.writeText(v); toast("انتسخ الرقم ✓"); } catch { toast(v, "info"); } },
};
export const initFlow = () => store.onChange(() => { if (isOpen("flow") && !done && !sending && store.cartCount()) refresh(); });
