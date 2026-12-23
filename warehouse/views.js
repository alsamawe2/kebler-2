// الشاشات: دوال ترجّع HTML فقط
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const norm = s => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const VIEWS = { stock: 'المخزون', people: 'الموظفون', count: 'الجرد', moves: 'الحركات', setup: 'الإعدادات' };
const PAGE = 100;

let view = 'stock', q = '', filter = '', shown = PAGE;

const label = c => { const r = item(c); return r ? `${esc(type(r.type).name)} <bdi>${esc(r.size)}</bdi>` : esc(c); };
const signed = n => `<bdi class="${n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</bdi>`;
const sum = list => list.reduce((a, b) => a + b, 0);
const btn = (action, text, id = '', more = '') => `<button type="button" data-do="${action}" data-id="${esc(id)}" ${more}>${text}</button>`;
const search = hint => `<input id="q" type="search" placeholder="${hint}" aria-label="${hint}" value="${esc(q)}">`;

// main = رقم العمود اللي يصير عنوان البطاقة بالهاتف؛ بدونه يبقى جدول
function table(head, rows, none = '', main) {
  const cell = (v, i) => `<td class="${head[i] ? '' : 'e'}${i === main ? ' m' : ''}"${head[i] ? ` data-l="${esc(head[i])}"` : ''}>${v}</td>`;
  return `<div class="tw${main === undefined ? '' : ' cards'}"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('') || `<tr><td class="none" colspan="${head.length}">${none}</td></tr>`}</tbody></table></div>`;
}
// يرسم دفعة دفعة حتى تبقى القوائم الكبيرة سريعة
const paged = (hits, draw) => draw(hits.slice(0, shown)) + (hits.length > shown ? `<div class="bar more">${btn('more', 'عرض المزيد')}<span class="mut">معروض ${shown} من ${hits.length}</span></div>` : '');

const incomplete = p => db.types.some(t => left(p.id, t));
const noSize = p => db.types.some(t => t.kit && !p.sizes[t.key]);

const views = {
  stock: () => {
    const buy = [...need.values()].filter(s => s.buy).length;
    return `<div class="bar sum"><span><b>${db.people.length}</b>موظف</span><span><b>${db.people.filter(incomplete).length}</b>حصته ناقصة</span><span><b>${buy}</b>قياس يحتاج شراء</span><span class="sp"></span>${buy ? btn('shortages', 'قائمة النواقص') : ''}</div>`
      + (db.types.map(t => {
        const rows = db.stock.filter(r => r.type === t.key);
        return `<section><div class="bar"><h2>${esc(t.name)}</h2><span class="mut">${sum(rows.map(r => r.qty))} بالمخزن · الحصة ${t.kit}</span><span class="sp"></span>${btn('receive', 'إدخال شحنة', t.key)}</div>
        <div class="sizes">${rows.map(r => { const n = need.get(r.code).need; return btn('item', `<bdi>${esc(r.size)}</bdi><b>${r.qty}</b><small>${n ? `مطلوب ${n}` : `الحد ${r.min}`}</small>`, r.code, r.qty <= r.min || r.qty < n ? 'class="low"' : ''); }).join('')}</div></section>`;
      }).join('') || '<p class="mut">ماكو أصناف. ضيف صنف من الإعدادات.</p>');
  },

  people: () => `<div class="bar">${search('بحث بالاسم أو الآيدي')}<select id="filter" aria-label="تصفية">${Object.entries({ '': 'كل الموظفين', incomplete: 'حصته ناقصة', noSize: 'قياساته ناقصة' }).map(([k, n]) => `<option value="${k}"${k === filter ? ' selected' : ''}>${n}</option>`).join('')}</select>${btn('person', 'موظف جديد', '', 'class="p"')}${btn('import', 'استيراد Excel')}</div><div id="list"></div>`,

  count: () => {
    const n = Object.keys(draft).length, past = [...new Set(db.counts.map(c => c.op))].reverse().map(op => [op, db.counts.filter(c => c.op === op)]);
    return `<div class="bar"><span class="mut">اكتب العدد الفعلي لكل قياس. الفروقات تتسجل عند الاعتماد، والحقل الفارغ ما يتغير.</span><span class="sp"></span>${btn('clearCount', 'تفريغ', '', n ? '' : 'disabled')}${btn('approve', `اعتماد الجرد (${n} من ${db.stock.length})`, '', 'class="p"' + (n ? '' : ' disabled'))}</div>`
      + table(['الصنف', 'النظام', 'المعدود', 'الفرق'], db.stock.map(r => { const d = draft[r.code];
        return [label(r.code), d ? d.system : r.qty, `<input type="number" min="0" inputmode="numeric" aria-label="المعدود ${esc(r.code)}" data-count="${esc(r.code)}" value="${d ? d.counted : ''}">`, d ? signed(d.counted - d.system) : '']; }), 'ماكو أصناف')
      + '<h2 class="gap">عمليات الجرد السابقة</h2>'
      + table(['التاريخ', 'المسؤول', 'قياسات معدودة', 'نقص', 'زيادة', ''], past.map(([op, c]) => { const diff = c.map(x => x.counted - x.system);
        return [`<bdi>${esc(c[0].date)}</bdi>`, esc(c[0].by), c.length, signed(sum(diff.filter(x => x < 0))), signed(sum(diff.filter(x => x > 0))), btn('countDetail', 'التفاصيل', op)]; }), 'ماكو جرد معتمد بعد', 0);
  },

  moves: () => `<div class="bar">${search('بحث بالموظف أو الصنف أو نوع الحركة')}</div><div id="list"></div>`,

  setup: () => `<section><div class="bar"><h2>الأصناف والقياسات</h2><span class="sp"></span>${btn('type', 'صنف جديد')}</div>`
    + table(['الصنف', 'الرمز', 'حصة الموظف', 'القياسات', ''], db.types.map(t => [esc(t.name), esc(t.key), t.kit, `<bdi>${t.sizes.map(esc).join(' · ')}</bdi>`, btn('type', 'تعديل', t.key)]), 'ماكو أصناف', 0)
    + `</section><section><div class="bar"><h2>ملف Excel</h2></div><div class="bar">${btn('export', 'تصدير كل البيانات')}${conf.url ? '' : btn('import', 'استيراد موظفين أو نسخة كاملة')}</div></section>
    <section><div class="bar"><h2>الربط بالشيت</h2><span class="mut">${conf.url ? 'مفعّل' : 'غير مفعّل'}</span></div><div class="bar">${btn('conf', 'الرابط والمفتاح واسم المسؤول')}</div></section>`
};

const lists = {
  people: () => {
    const key = norm(q), pass = { incomplete, noSize }[filter] || (() => true), cols = sized(), kit = sum(db.types.map(t => t.kit));
    return paged(db.people.filter(p => norm(p.name + ' ' + p.id).includes(key) && pass(p)), hits =>
      table(['الآيدي', 'الاسم الثلاثي', ...cols.map(t => t.name), 'المستلم من الحصة', ''], hits.map(p => { const rest = sum(db.types.map(t => left(p.id, t)));
        return [`<bdi>${esc(p.id)}</bdi>`, esc(p.name), ...cols.map(t => `<bdi>${esc(p.sizes[t.key] || '—')}</bdi>`), rest ? `${kit - rest} من ${kit}` : 'كاملة', btn('issue', 'صرف', p.id) + ' ' + btn('card', 'الملف', p.id)]; }),
      db.people.length ? 'ماكو نتيجة مطابقة' : 'ماكو موظفين بعد. ضيف موظف، أو استورد ملف Excel بيه أعمدة: الآيدي، الاسم الثلاثي، وعمود لكل صنف.', 1));
  },
  moves: () => {
    const key = norm(q), names = new Map(db.people.map(p => [p.id, p.name])), undone = new Set(db.moves.map(m => m.ref)), seen = new Set();
    const who = m => names.get(m.person) || m.name || m.person;
    const hits = db.moves.filter(m => norm([m.type, m.code, type(item(m.code)?.type)?.name, who(m), m.person, m.note, m.by].join(' ')).includes(key)).reverse();
    return paged(hits, page => table(['التاريخ', 'الحركة', 'الصنف', 'المخزن', 'الموظف', 'ملاحظة', 'المسؤول', ''], page.map(m => {
      const first = !seen.has(m.op); seen.add(m.op);
      return [`<bdi>${esc(m.date)}</bdi>`, esc(m.type), label(m.code), signed(m.stock), esc(who(m)), esc(m.note), esc(m.by), m.ref || !first ? '' : undone.has(m.op) ? '<span class="mut">ملغية</span>' : btn('undo', 'إلغاء', m.op)];
    }), 'ماكو حركات', 1));
  }
};

const receipt = p => `<h1>سند استلام عهدة</h1><p>مخزن توترز · <bdi>${esc(nowText())}</bdi></p><p>الاسم: <b>${esc(p.name)}</b><br>الآيدي: <b><bdi>${esc(p.id)}</bdi></b></p>`
  + table(['الصنف', 'القياس', 'العدد'], has(p.id).map(([c, n]) => { const r = item(c); return [esc(type(r.type).name), `<bdi>${esc(r.size)}</bdi>`, n]; }))
  + `<div class="sign"><p>توقيع المستلم</p><p>المسؤول: ${esc(conf.by)}</p></div>`;

function drawList() { $('#list').innerHTML = lists[view](); }
function render() {
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, n]) => `<button data-view="${k}"${k === view ? ' aria-current="page"' : ''}>${n}</button>`).join('');
  $('#main').innerHTML = ready || view === 'setup' ? views[view]() : '<p class="mut">جارٍ جلب البيانات من الشيت…</p>';
  if (ready && lists[view]) drawList();
}
