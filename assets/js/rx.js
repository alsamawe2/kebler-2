/* جدول فحص النظر (SPH/CYL/AXIS) — يستخدمه الطلب وصفحة الحساب.
   قوائم اختيار بدل الكتابة: كيبورد أرقام الآيفون ما بيه علامة ناقص، والقيم تبقى صحيحة دائماً. */
const EYES = [["od", "اليمنى"], ["os", "اليسرى"]];
const FIELDS = [["sph", "SPH", "سفير"], ["cyl", "CYL", "سلندر"], ["axis", "AXIS", "أكسس"]];

const quarters = (max) => Array.from({ length: max * 4 }, (_, i) => ((i + 1) / 4).toFixed(2));
const option = (v, sel) => `<option value="${v}"${v === sel ? " selected" : ""}>${v}</option>`;

function options(field, raw) {
  let value = String(raw ?? "").trim();
  if (value && field !== "axis" && Number.isFinite(+value)) value = (+value > 0 ? "+" : "") + (+value).toFixed(2);
  if (field === "axis" && Number.isFinite(+value) && value) value = String(+value);
  let list, html;
  if (field === "axis") {
    list = Array.from({ length: 181 }, (_, i) => String(i));
    html = list.map((v) => option(v, value)).join("");
  } else {
    const steps = quarters(field === "sph" ? 20 : 8), minus = steps.map((v) => "-" + v), plus = steps.map((v) => "+" + v);
    list = ["0.00", ...minus, ...plus];
    html = `${option("0.00", value)}<optgroup label="ناقص −">${minus.map((v) => option(v, value)).join("")}</optgroup><optgroup label="زائد +">${plus.map((v) => option(v, value)).join("")}</optgroup>`;
  }
  // قيمة محفوظة قديمة خارج القائمة: نعرضها مثل ما هي وما نضيّعها
  const extra = value && !list.includes(value) ? option(value.replace(/[^\d.+-]/g, ""), value) : "";
  return `<option value="">—</option>${extra}${html}`;
}

export const rxTable = (prefix, rx) => `<div class="rx-table">
  <span></span>${FIELDS.map(([, en, ar]) => `<span class="rx-h">${en}<small>${ar}</small></span>`).join("")}
  ${EYES.map(([eye, label]) => `<span class="rx-eye">${label}</span>${FIELDS.map(([f, en]) =>
    `<select id="${prefix}_${eye}_${f}" aria-label="العين ${label} ${en}">${options(f, rx?.[eye]?.[f])}</select>`).join("")}`).join("")}
</div>`;

export function readRxTable(prefix) {
  const rx = {};
  for (const [eye] of EYES) { rx[eye] = {}; for (const [f] of FIELDS) rx[eye][f] = document.getElementById(`${prefix}_${eye}_${f}`)?.value || ""; }
  return rx;
}
export const rxFilled = (rx) => EYES.some(([e]) => FIELDS.some(([f]) => rx?.[e]?.[f]));
