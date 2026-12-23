/* حالة المتجر: السلة والمستخدم والكود. ما بيها أي DOM؛ الواجهة تسمع حدث التغيير. */
import { getItem, unitPrice, SUN, COSMETIC } from "./catalog.js";
import { storage } from "./utils.js";

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn());

// ── السلة: [{ id, variant, qty }] والسعر دائماً من الكتالوج ──
const MAX_QTY = 20;
const validLine = (l) => getItem(l?.id)?.category && Number.isInteger(l.qty) && l.qty > 0;
let cart = storage.get("keplCart", []);
cart = Array.isArray(cart) ? cart.filter(validLine).map(({ id, variant, qty }) => ({ id, variant: String(variant || ""), qty: Math.min(qty, MAX_QTY) })) : [];

const commit = () => { storage.set("keplCart", cart); emit(); };
const lineKey = (l) => `${l.id}|${l.variant}`;

export const cartLines = () => cart.map((l) => {
  const item = getItem(l.id), unit = unitPrice(item, l.variant);
  return { ...l, key: lineKey(l), item, unit, total: unit * l.qty };
});
export const cartCount = () => cart.reduce((s, l) => s + l.qty, 0);
export const cartTotal = () => cartLines().reduce((s, l) => s + l.total, 0);
export const inCart = (id, variant) => cart.some((l) => l.id === id && (variant === undefined || l.variant === variant));
export const sunglassesQty = () => cartLines().reduce((s, l) => s + (l.item.category === SUN ? l.qty : 0), 0);
export const hasContactLenses = () => cartLines().some((l) => l.item.category === COSMETIC);

export function addToCart(id, variant = "", qty = 1) {
  const line = cart.find((l) => l.id === id && l.variant === variant);
  if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
  else cart.push({ id, variant, qty });
  commit();
}
export function changeQty(key, delta) {
  const line = cart.find((l) => lineKey(l) === key);
  if (line) { line.qty = Math.min(MAX_QTY, Math.max(1, line.qty + delta)); commit(); }
}
export function removeLine(key) { cart = cart.filter((l) => lineKey(l) !== key); commit(); }
export function clearCart() { cart = []; commit(); }

// ── المستخدم ──
/* توكن Google يبقى بالذاكرة فقط: صلاحيته ساعة، وحفظه بالجهاز خطر بدون فائدة. */
let user = storage.get("keplUser");
if (!user?.name || !(user.email || user.phone)) user = null;
if (user && "token" in user) { delete user.token; storage.set("keplUser", user); }
let session = { token: "", exp: 0 };

export const getUser = () => user;
export const googleToken = () => (session.exp > Date.now() + 30_000 ? session.token : "");
const accountKey = () => (user ? user.email || `ph:${user.phone || ""}` : "guest");

export function signIn(profile, newSession) {
  const before = accountKey();
  user = { name: "", phone: "", email: null, picture: "", ...user, ...profile };
  if (newSession) session = newSession;
  storage.set("keplUser", user);
  moveAccountData(before, accountKey());
  emit();
}
export function signOut() {
  user = null; session = { token: "", exp: 0 };
  storage.remove("keplUser"); storage.remove("keplDelivery");
  emit();
}
/** الطلبات والفحص ينتقلون مع الزبون لما يربط حسابه. */
function moveAccountData(from, to) {
  if (from === to) return;
  storage.set("keplOrders", allOrders().map((o) => (o.acct === from ? { ...o, acct: to } : o)));
  const rx = storage.get(`keplRx:${from}`);
  if (rx && !storage.get(`keplRx:${to}`)) { storage.set(`keplRx:${to}`, rx); storage.remove(`keplRx:${from}`); }
}

// ── الفحص والطلبات السابقة وبيانات التوصيل (على هذا الجهاز فقط) ──
export const getRx = () => storage.get(`keplRx:${accountKey()}`);
export const saveRx = (rx) => storage.set(`keplRx:${accountKey()}`, rx);

function allOrders() { const o = storage.get("keplOrders", []); return Array.isArray(o) ? o : []; }
export const myOrders = () => allOrders().filter((o) => o.acct === accountKey() || o.acct === "guest");
export const recordOrder = (order) =>
  storage.set("keplOrders", [{ acct: accountKey(), ts: Date.now(), ...order }, ...allOrders()].slice(0, 60));

export const getDelivery = () => storage.get("keplDelivery", {}) || {};
export const saveDelivery = (d) => storage.set("keplDelivery", d);
