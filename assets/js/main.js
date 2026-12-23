/* نقطة البداية: يربط كل data-act="..." بالـ HTML مع الدالة المناسبة. */
import { $, cleanPhone, latinDigits } from "./utils.js";
import { IMG_CDN } from "./config.js";
import { closeLayer, closeTop } from "./layers.js";
import * as shop from "./shop.js";
import * as product from "./product.js";
import * as flow from "./flow.js";
import * as account from "./account.js";

const actions = { close: closeTop, ...shop.actions, ...product.actions, ...flow.actions, ...account.actions };

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el) { actions[el.dataset.act]?.(el.dataset, e); return; }
  // ضغطة على الخلفية المعتمة تسد النافذة
  if (e.target.matches(".layer[data-dismiss]")) closeLayer(e.target.id);
});

// الهاتف: أرقام عربية و ‎+964 تتحول للصيغة المحلية
document.addEventListener("input", (e) => {
  if (e.target.classList.contains("bad")) { e.target.classList.remove("bad"); const err = $(`${e.target.id}Err`); if (err) err.hidden = true; }
  if (e.target.matches("[data-phone]")) e.target.value = latinDigits(e.target.value).replace(/[^\d+]/g, "");
});
document.addEventListener("focusout", (e) => { if (e.target.matches("[data-phone]") && e.target.value) e.target.value = cleanPhone(e.target.value); });

// إذا الـ CDN واگع، نجيب الصورة من الموقع نفسه
document.addEventListener("error", (e) => {
  const el = e.target;
  if (el.tagName === "IMG" && el.src.startsWith(IMG_CDN)) el.src = `images/${el.src.slice(IMG_CDN.length)}`;
}, true);

shop.initShop();
account.initAccount();
flow.initFlow();
product.initProduct();
document.documentElement.classList.add("ready");
