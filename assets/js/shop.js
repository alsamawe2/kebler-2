/* واجهة المتجر: السلايدر، الأقسام، البحث والترتيب، وبطاقات المنتجات. */
import { PRODUCTS, CATEGORIES, getItem, unitPrice, offerActive } from "./catalog.js";
import { $, esc, iqd, icon, img, imgUrl, normalize, daysUntil, toast } from "./utils.js";
import { addToCart, inCart, cartLines, cartCount, cartTotal, onChange } from "./store.js";
import { openLayer, closeLayer, isOpen } from "./layers.js";

const view = { category: "all", query: "", sort: "default" };
const card = new Map(PRODUCTS.map((p) => [p.id, { qty: 1, variant: p.variants?.[0].name || "", img: 0 }]));

// ── أجزاء مشتركة مع عارض المنتج ──
export const selectedVariant = (id) => card.get(id).variant;
export function priceHtml(p, variant = selectedVariant(p.id)) {
  const now = unitPrice(p, variant);
  const old = offerActive(p) ? `<s class="p-old">${iqd(p.price)}</s>` : "";
  return `${old}<span class="p-cur">${iqd(now)}</span>`;
}
export function offerHtml(p) {
  if (!offerActive(p)) return "";
  const d = daysUntil(p.offer.end);
  const label = d <= 1 ? "آخر يوم للعرض" : `العرض ينتهي بعد ${d} ${d === 2 ? "يومين" : d <= 10 ? "أيام" : "يوم"}`.replace("2 يومين", "يومين");
  return `<div class="p-offer">${icon("clock")} ${label}</div>`;
}
export const variantsHtml = (p) => !p.variants ? "" : `<div class="varw" role="group" aria-label="الخيارات">${p.variants.map((v) =>
  `<button class="vb${v.name === selectedVariant(p.id) ? " on" : ""}" data-act="variant" data-id="${p.id}" data-name="${esc(v.name)}" aria-pressed="${v.name === selectedVariant(p.id)}"><bdi>${esc(v.name)}</bdi></button>`).join("")}</div>`;

/** زر المنتج: يضيفه، أو يفتح الطلب إذا مضاف، أو يفتح ألوان العدسات. */
export function addButton(p, cls = "addbtn") {
  const added = inCart(p.id, p.colors ? undefined : selectedVariant(p.id));
  const label = p.colors ? (added ? "لون ثاني +" : "اختار اللون") : added ? "بطلبك ✓" : "اختيار";
  return `<button class="${cls}${added && !p.colors ? " is-in" : ""}" data-act="${added && !p.colors ? "open-order" : "add"}" data-id="${p.id}">${label}</button>`;
}

function cardHtml(p, eager) {
  const st = card.get(p.id);
  const badge = offerActive(p) ? { text: p.offer.badge, type: "sale" } : { text: p.badge, type: p.badgeType };
  return `<article class="pcard${inCart(p.id) ? " in-cart" : ""}${offerActive(p) ? " has-offer" : ""}" id="pcard-${p.id}">
    <div class="gal">
      <button class="gal-open" data-act="view" data-id="${p.id}" aria-label="صور وتفاصيل ${esc(p.name)}">${img(p.imgs[st.img], p.name, eager ? 'fetchpriority="high"' : 'loading="lazy"')}</button>
      <span class="pcheck" aria-hidden="true">${icon("check")}</span>
      <span class="pbadge b-${badge.type}">${esc(badge.text)}</span>
      ${p.imgs.length > 1 ? `<button class="gal-arr arr-r" data-act="slide" data-id="${p.id}" data-d="-1" aria-label="الصورة السابقة">${icon("right")}</button>
      <button class="gal-arr arr-l" data-act="slide" data-id="${p.id}" data-d="1" aria-label="الصورة التالية">${icon("left")}</button>
      <span class="gal-count">${icon("images")} ${p.imgs.length}</span>` : ""}
    </div>
    <div class="pbody">
      <h3 class="pname"><bdi>${esc(p.name)}</bdi></h3>
      <div class="pmeta">${[p.sub !== p.name && p.sub, p.size && `العدسة <bdi>${p.size}</bdi>`].filter(Boolean).join(" · ")}</div>
      ${p.reviews ? `<div class="stars" aria-label="التقييم ${p.rating} من 5">${icon("star")} ${p.rating} <span class="rev">(${p.reviews})</span></div>` : ""}
      ${variantsHtml(p)}${offerHtml(p)}
      <div class="p-action">
        <div class="p-price">${priceHtml(p)}</div>
        <div class="p-buy">
          <div class="qty-row"><button class="qb" data-act="qty" data-id="${p.id}" data-d="-1" aria-label="نقص الكمية">−</button><span class="qv">${st.qty}</span><button class="qb" data-act="qty" data-id="${p.id}" data-d="1" aria-label="زيد الكمية">+</button></div>
          ${addButton(p)}
        </div>
      </div>
    </div>
  </article>`;
}

// ── الفلترة ──
const searchText = new Map(PRODUCTS.map((p) => [p.id, normalize([p.name, p.sub, p.category, p.keywords, p.desc].join(" "))]));
function visibleProducts() {
  const words = normalize(view.query).split(" ").filter(Boolean);
  const list = PRODUCTS.filter((p) => (view.category === "all" || p.category === view.category) && words.every((w) => searchText.get(p.id).includes(w)));
  const price = (p) => unitPrice(p, selectedVariant(p.id));
  if (view.sort === "low") list.sort((a, b) => price(a) - price(b));
  if (view.sort === "high") list.sort((a, b) => price(b) - price(a));
  if (view.sort === "new") list.sort((a, b) => b.id - a.id);
  return list;
}

export function renderProducts() {
  const list = visibleProducts();
  const grid = $("pgrid");
  if (!list.length) {
    grid.innerHTML = `<div class="empty">${icon("search")}<p>ما لقينا نتيجة لـ "${esc(view.query)}"</p><button class="btn-soft" data-act="reset-filters">عرض كل المنتجات</button></div>`;
    return;
  }
  const grouped = view.category === "all" && !view.query && view.sort === "default";
  const groups = grouped ? CATEGORIES.map((c) => [c, list.filter((p) => p.category === c)]) : [[view.query ? "نتائج البحث" : view.category === "all" ? "كل المنتجات" : view.category, list]];
  let n = 0;
  grid.innerHTML = groups.filter(([, items]) => items.length).map(([title, items]) =>
    `<section class="rail-sec"><div class="rail-head"><h2>${title}</h2><span class="rail-count">${items.length} منتج</span></div>
     <div class="cat-grid">${items.map((p) => cardHtml(p, n++ < 2)).join("")}</div></section>`).join("");
}
function refreshCard(id) {
  const el = $(`pcard-${id}`);
  if (!el) return;
  const focused = el.contains(document.activeElement) ? document.activeElement.dataset : null;
  el.outerHTML = cardHtml(getItem(id));
  if (focused) $(`pcard-${id}`).querySelector(`[data-act="${focused.act}"]${focused.d ? `[data-d="${focused.d}"]` : ""}${focused.name ? `[data-name="${CSS.escape(focused.name)}"]` : ""}`)?.focus({ preventScroll: true });
}

function renderCategories() {
  const all = [["all", "الكل"], ...CATEGORIES.map((c) => [c, c])];
  $("catsBar").innerHTML = all.map(([v, l]) => `<button class="cat-btn${v === view.category ? " on" : ""}" data-act="category" data-cat="${v}" aria-pressed="${v === view.category}">${l}</button>`).join("");
  $("catSideList").innerHTML = all.map(([v, l]) => `<button class="cat-side-item${v === view.category ? " on" : ""}" data-act="category" data-cat="${v}"><span>${l}</span><span class="cat-side-badge">${v === "all" ? PRODUCTS.length : PRODUCTS.filter((p) => p.category === v).length}</span></button>`).join("")
    + `<div class="cat-side-item soon"><span>نظارات طبية</span><span class="cat-side-badge">قريباً</span></div>`;
}
export const scrollToShop = () => $("shop").scrollIntoView({ behavior: "smooth", block: "start" });

// ── شريط "التالي" وعدّاد السلة ──
function renderBasketBar() {
  const count = cartCount(), show = count > 0 && !isOpen("flow");
  document.querySelectorAll("[data-cart-count]").forEach((el) => { el.textContent = count || ""; el.classList.toggle("show", count > 0); });
  $("nextBar").classList.toggle("on", show);
  $("nextBar").inert = !show;
  document.body.classList.toggle("has-next", show);
  if (!count) return;
  $("nbThumbs").innerHTML = cartLines().slice(0, 3).map((l) => img(l.item.imgs[0])).join("");
  $("nbCount").textContent = count === 1 ? "منتج واحد بطلبك" : count === 2 ? "منتجين بطلبك" : `${count} ${count <= 10 ? "منتجات" : "منتج"} بطلبك`;
  $("nbTotal").textContent = iqd(cartTotal());
}
export const refreshBasketBar = renderBasketBar;

// ── السلايدر ──
const HERO = ["img_chanel_cc_1", "img_maybach_1", "img_lv_cream_1", "img_prada_white_1", "img_hugo_boss_1"];
let hero = 0, heroTimer;
function renderHero() {
  $("heroSlides").innerHTML = HERO.map((k, i) => `<div class="hero-slide${i ? "" : " on"}">${i ? "" : img(k, "", 'fetchpriority="high"')}</div>`).join("");
  $("heroDots").innerHTML = HERO.map((_, i) => `<button class="hero-dot${i ? "" : " on"}" data-act="hero" data-i="${i}" aria-label="الصورة ${i + 1}"></button>`).join("");
  restartHero();
}
function showHero(i) {
  hero = i;
  [...$("heroSlides").children].forEach((el, j) => {
    if (j === i && !el.firstChild) el.innerHTML = img(HERO[i], "", "");
    el.classList.toggle("on", j === i);
  });
  [...$("heroDots").children].forEach((el, j) => el.classList.toggle("on", j === i));
}
function restartHero() {
  clearInterval(heroTimer);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  heroTimer = setInterval(() => { if (!document.hidden && scrollY < innerHeight) showHero((hero + 1) % HERO.length); }, 5000);
}

// ── أحداث المتجر ──
export const actions = {
  "scroll-shop": scrollToShop,
  "scroll-top": () => scrollTo({ top: 0, behavior: "smooth" }),
  "open-categories": () => openLayer("catSide"),
  category({ cat }) {
    view.category = cat;
    renderCategories(); renderProducts(); closeLayer("catSide");
    setTimeout(scrollToShop, 60);
  },
  "reset-filters"() {
    Object.assign(view, { category: "all", query: "", sort: "default" });
    $("search").value = ""; $("sort").value = "default";
    renderCategories(); renderProducts();
  },
  hero({ i }) { showHero(+i); restartHero(); },
  slide({ id, d }) {
    const p = getItem(id), st = card.get(p.id);
    st.img = (st.img + +d + p.imgs.length) % p.imgs.length;
    $(`pcard-${id}`).querySelector(".gal-open img").src = imgUrl(p.imgs[st.img]);
  },
  qty({ id, d }) {
    const st = card.get(+id);
    st.qty = Math.min(20, Math.max(1, st.qty + +d));
    $(`pcard-${id}`).querySelector(".qv").textContent = st.qty;
  },
  variant({ id, name }) { card.get(+id).variant = name; refreshCard(+id); },
};
/** يضيف منتج بدون ألوان إلى الطلب. */
export function addProduct(id) {
  const st = card.get(id);
  addToCart(id, st.variant, st.qty);
  st.qty = 1;
  refreshCard(id);
  toast("انضاف لطلبك ✓");
}
export const cardQty = (id) => card.get(id).qty;

export function initShop() {
  renderHero(); renderCategories(); renderProducts(); renderBasketBar();
  let shown = new Set(cartLines().map((l) => l.id));
  onChange(() => {
    renderBasketBar();
    const now = new Set(cartLines().map((l) => l.id));
    for (const id of new Set([...shown, ...now])) if (shown.has(id) !== now.has(id)) refreshCard(id);
    shown = now;
  });
  let timer;
  $("search").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { view.query = e.target.value.trim(); renderProducts(); }, 160);
  });
  $("sort").addEventListener("change", (e) => { view.sort = e.target.value; renderProducts(); });
}
