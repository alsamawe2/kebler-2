/* إدارة النوافذ (حساب، ألوان، عارض، خطوات الطلب، الأقسام):
   ترتيب الظهور، قفل التمرير، Esc، زر الرجوع بالموبايل، والتركيز لقارئات الشاشة. */
import { $ } from "./utils.js";

const stack = [];            // { el, onClose, opener }
let hasHistoryEntry = false; // خطوة وهمية بسجل المتصفح حتى زر الرجوع يسد النافذة بدل ما يطلع من الموقع
let goingBack = false;

function sync() {
  const top = stack[stack.length - 1]?.el;
  document.body.classList.toggle("locked", stack.length > 0);
  $("app").inert = stack.length > 0;
  document.querySelectorAll(".layer").forEach((el) => { el.inert = el !== top; });
}

export const isOpen = (id) => stack.some((l) => l.el.id === id);

export function openLayer(id, { onClose } = {}) {
  if (isOpen(id)) return;
  const el = $(id);
  stack.push({ el, onClose, opener: document.activeElement });
  el.style.zIndex = 200 + stack.length * 10;
  el.classList.add("on");
  sync();
  if (!hasHistoryEntry) {
    hasHistoryEntry = true;
    history.scrollRestoration = "manual";
    history.pushState({ layer: true }, "");
  }
  requestAnimationFrame(() => el.querySelector("[data-autofocus]")?.focus({ preventScroll: true }));
}

function dismiss(index) {
  const [layer] = stack.splice(index, 1);
  layer.el.classList.remove("on");
  sync();
  if (layer.opener?.isConnected) layer.opener.focus({ preventScroll: true });
  layer.onClose?.();
}

export function closeLayer(id) {
  const index = stack.findIndex((l) => l.el.id === id);
  if (index < 0) return;
  dismiss(index);
  // ننتظر لحظة: أحياناً نافذة تنسد وتفتح غيرها مباشرة
  setTimeout(() => { if (!stack.length && hasHistoryEntry && !goingBack) { goingBack = true; history.back(); } });
}
export const closeTop = () => { if (stack.length) closeLayer(stack[stack.length - 1].el.id); };

window.addEventListener("popstate", () => {
  if (!hasHistoryEntry) return;
  hasHistoryEntry = false;
  if (!goingBack && stack.length) dismiss(stack.length - 1);
  goingBack = false;
  if (stack.length) { hasHistoryEntry = true; history.pushState({ layer: true }, ""); }
  else history.scrollRestoration = "auto";
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeTop(); });
