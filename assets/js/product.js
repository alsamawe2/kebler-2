/* عارض المنتج (صور + تفاصيل + مشاركة) وكتالوج ألوان العدسات. */
import { getItem } from "./catalog.js";
import { $, esc, icon, imgUrl, toast } from "./utils.js";
import { addToCart, onChange } from "./store.js";
import { openLayer, closeLayer, isOpen } from "./layers.js";
import { addButton, addProduct, cardQty, offerHtml, priceHtml, variantsHtml } from "./shop.js";

let current = null, index = 0;

export function openViewer(id) {
  current = getItem(id);
  if (!current?.imgs) return;
  index = 0;
  renderImage(); renderInfo();
  openLayer("viewer");
}
function renderImage() {
  const many = current.imgs.length > 1, el = $("vwImg");
  el.src = imgUrl(current.imgs[index]);
  el.alt = `${current.name} — صورة ${index + 1}`;
  $("vwCount").textContent = `${index + 1} / ${current.imgs.length}`;
  $("vwCount").hidden = !many;
  document.querySelectorAll(".vw-arr").forEach((b) => { b.hidden = !many; });
  $("vwThumbs").hidden = !many;
  $("vwThumbs").innerHTML = current.imgs.map((k, i) => `<button class="${i === index ? "on" : ""}" data-act="vw-go" data-i="${i}" aria-label="صورة ${i + 1}"><img src="${imgUrl(k)}" alt="" loading="lazy" decoding="async"></button>`).join("");
  $("vwThumbs").children[index]?.scrollIntoView({ block: "nearest", inline: "center" });
}
function renderInfo() {
  $("vwInfo").innerHTML = `
    <div class="vw-head"><div><h2><bdi>${esc(current.name)}</bdi></h2>
      <div class="pmeta">${[current.category, current.size && `عرض العدسة <bdi>${current.size}</bdi>`].filter(Boolean).join(" · ")}</div></div>
      <div class="p-price">${priceHtml(current)}</div></div>
    <p class="vw-desc">${esc(current.desc)}</p>${variantsHtml(current)}${offerHtml(current)}
    <ul class="perks"><li>${icon("truck")} توصيل مجاني</li><li>${icon("cash")} الدفع عند الاستلام</li></ul>
    <div class="vw-act"><button class="btn-soft" data-act="share">${icon("share")} مشاركة</button>${addButton(current, "btn-main")}</div>`;
}
const step = (d) => { index = (index + d + current.imgs.length) % current.imgs.length; renderImage(); };

async function share() {
  const url = `${location.origin}${location.pathname}?p=${current.id}`;
  if (navigator.share) { try { await navigator.share({ title: `${current.name} — كيبلر`, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(url); toast("انتسخ رابط المنتج 🔗"); } catch { prompt("رابط المنتج:", url); }
}

// ── ألوان العدسات ──
let palette = null, picked = -1;
function openColors(p) {
  palette = p; picked = -1;
  $("colTitle").textContent = p.name;
  $("colNote").textContent = p.colorsNote;
  renderColors();
  openLayer("colors");
}
function renderColors() {
  $("colGrid").innerHTML = palette.colors.map((c, i) => `<button class="col-item${i === picked ? " sel" : ""}" data-act="color" data-i="${i}" aria-pressed="${i === picked}">
    <span class="col-lens" style="background:radial-gradient(circle,#111 16%,${c.c1} 22%,${c.c2} 64%,${c.ring})"></span>${esc(c.name)}</button>`).join("");
  const btn = $("colBtn");
  btn.disabled = picked < 0;
  btn.textContent = picked < 0 ? "اختار لوناً أولاً" : `أضف لون ${palette.colors[picked].name}`;
}

export const actions = {
  view: ({ id }) => openViewer(id),
  "vw-go": ({ i }) => { index = +i; renderImage(); },
  "vw-step": ({ d }) => step(+d),
  share,
  add({ id }) {
    const p = getItem(id);
    closeLayer("viewer");
    if (p.colors) openColors(p); else addProduct(p.id);
  },
  color({ i }) {
    picked = +i; renderColors();
    $("colGrid").children[picked].focus({ preventScroll: true });
  },
  "color-confirm"() {
    const name = palette.colors[picked].name;
    addToCart(palette.id, name, cardQty(palette.id));
    closeLayer("colors");
    toast(`انضاف لون ${name} لطلبك ✓`);
  },
};

export function initProduct() {
  onChange(() => { if (isOpen("viewer")) renderInfo(); });
  $("viewer").addEventListener("click", (e) => { if (e.target.closest('[data-act="variant"]')) setTimeout(renderInfo); });
  document.addEventListener("keydown", (e) => {
    if (!isOpen("viewer")) return;
    if (e.key === "ArrowLeft") step(1);
    if (e.key === "ArrowRight") step(-1);
  });
  // السحب بالإصبع: بالعربي الصورة التالية على اليسار
  let x = null, y = 0;
  const stage = $("vwStage");
  stage.addEventListener("touchstart", (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener("touchend", (e) => {
    if (x === null || current.imgs.length < 2) return;
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) step(dx > 0 ? 1 : -1);
    x = null;
  }, { passive: true });
  const id = new URLSearchParams(location.search).get("p");
  if (id && getItem(id)?.category) openViewer(id);
}
