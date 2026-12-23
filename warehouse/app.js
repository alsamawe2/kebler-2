// التفاعل: النوافذ والأوامر والأحداث
const DAY = 864e5;

function online() {
  const last = load('backup', 0), old = !conf.url && db.moves.length && Date.now() - last > 7 * DAY;
  $('#st').textContent = conf.url ? `مربوط بالشيت · ${syncedAt}` : 'محفوظ على هذا الجهاز فقط' + (old ? (last ? ' · آخر نسخة Excel قبل أكثر من أسبوع' : ' · ما مصدّر نسخة Excel بعد') : '');
  $('#st').className = old ? 'bad' : '';
}
async function refresh() {
  try { await send(); online(); }
  catch (e) { $('#st').textContent = e.message + (syncedAt ? ` المعروض من ${syncedAt}` : ''); $('#st').className = 'bad'; }
  render();
}
let toastTimer;
function toast(msg) {
  $('#toast').textContent = msg; $('#toast').className = 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').className = ''; }, 2500);
}

// نافذة وحدة لكل النماذج. op يرجّع العملية، done رسالة النجاح
function ask({ title, body = '', ok = '', op, done = 'انحفظ', extra = '' }) {
  const id = crypto.randomUUID();
  $('#frm').innerHTML = `<h2 id="dt">${title}</h2>${body}<div class="err" role="alert"></div><menu>${ok ? `<button class="p">${ok}</button>` : ''}${btn('close', ok ? 'رجوع' : 'إغلاق')}${extra}</menu>`;
  $('#frm').onsubmit = async e => {
    e.preventDefault();
    if (!op) return;
    const b = $('#frm .p'); b.disabled = true; $('#frm .err').textContent = '';
    try {
      const o = op(new FormData(e.target));
      if (o) { await send({ ...o, op: id }); if (o.a === 'count') setDraft({}); online(); }
      $('#dlg').close(); render(); toast(done);
    } catch (err) { $('#frm .err').textContent = err.message; b.disabled = false; }
  };
  if (!$('#dlg').open) $('#dlg').showModal();
}
const setDraft = d => { draft = d; save('draft', d); };

const qtyField = max => `<label>الكمية<input name="qty" type="number" inputmode="numeric" min="1" max="${max}" value="1" required></label>`;
const noteField = '<label>ملاحظة<input name="note"></label>';
const badField = '<label class="c"><input type="checkbox" name="bad">القطعة الراجعة تالفة (ما ترجع للرصيد)</label>';
const sizeOptions = (key, sel) => db.stock.filter(r => r.type === key).map(r => `<option value="${esc(r.code)}"${r.size === sel ? ' selected' : ''}>${esc(r.size)} (متوفر ${r.qty})</option>`).join('');

// مكتبات Excel تتحمل عند أول استخدام
const excel = name => window[name + 'XlsxFile'] || new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: `lib/${name}-excel-file.min.js`, onload: () => ok(window[name + 'XlsxFile']), onerror: () => no(Error('ما تحملت مكتبة Excel')) });
  document.head.append(s);
});
async function download(name, sheets) {
  const write = await excel('write');
  await write(sheets.map(([sheet, rows]) => ({ sheet, rightToLeft: true, stickyRowsCount: 1, columns: rows[0].map(() => ({ width: 20 })),
    data: rows.map((r, j) => r.map(v => ({ value: v, type: typeof v === 'number' ? Number : String, fontWeight: j ? undefined : 'bold' }))) }))).toFile(`${name}-${nowText().slice(0, 10)}.xlsx`);
}

const actions = {
  close: () => $('#dlg').close(),
  more: () => { shown += PAGE; drawList(); },

  receive: id => { const rows = db.stock.filter(r => r.type === id);
    ask({ title: `إدخال شحنة: ${esc(type(id).name)}`, ok: 'إدخال', done: 'دخلت الشحنة للمخزن',
      body: `<div class="g">${rows.map(r => `<label><bdi>${esc(r.size)}</bdi><input type="number" inputmode="numeric" min="0" name="${esc(r.code)}" placeholder="0"></label>`).join('')}</div>${noteField}`,
      op: f => ({ a: 'in', note: f.get('note'), lines: rows.map(r => ({ code: r.code, qty: f.get(r.code) })) }) }); },

  item: id => ask({ title: `${label(id)}: الرصيد ${item(id).qty}`, ok: 'حفظ',
    body: `<label>حد الطلب (تنبيه أحمر عنده)<input name="min" type="number" inputmode="numeric" min="0" value="${item(id).min}" required></label>`,
    op: f => ({ a: 'min', code: id, min: f.get('min') }), extra: btn('scrap', 'إتلاف من الرصيد', id, 'class="bad"') }),
  scrap: id => ask({ title: `إتلاف ${label(id)}`, ok: 'إتلاف', done: 'تسجل الإتلاف', body: qtyField(item(id).qty) + noteField,
    op: f => ({ a: 'scrap', code: id, qty: f.get('qty'), note: f.get('note') }) }),

  shortages: () => ask({ title: 'قائمة النواقص', body: '<p class="mut">الكمية تكفي لإكمال حصص الموظفين ويبقى حد الطلب بالمخزن.</p>'
    + table(['الصنف', 'الرصيد', 'مطلوب', 'للشراء'], [...need.values()].filter(s => s.buy).map(s => [label(s.code), item(s.code).qty, s.need, `<b>${s.buy}</b>`])), extra: btn('exportShortages', 'تصدير Excel') }),
  exportShortages: () => download('shortages', [['النواقص', [['الكود', 'الصنف', 'القياس', 'الرصيد', 'مطلوب للموظفين', 'حد الطلب', 'للشراء'],
    ...[...need.values()].filter(s => s.buy).map(s => { const r = item(s.code); return [r.code, type(r.type).name, r.size, r.qty, s.need, r.min, s.buy]; })]]]),

  person: id => { const p = person(id) || { sizes: {} }, cols = sized();
    ask({ title: id ? 'تعديل موظف' : 'موظف جديد', ok: 'حفظ',
      body: `<label>الآيدي<input name="id" autocomplete="off" value="${esc(p.id)}" required></label><label>الاسم الثلاثي<input name="name" autocomplete="off" value="${esc(p.name)}" required></label>
        <div class="g">${cols.map(t => `<label>قياس ${esc(t.name)}<select name="s.${esc(t.key)}"><option value="">غير محدد</option>${t.sizes.map(s => `<option${s === p.sizes[t.key] ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`).join('')}</div><label>ملاحظة<input name="note" value="${esc(p.note)}"></label>`,
      op: f => ({ a: 'person', old: id, id: f.get('id'), name: f.get('name'), note: f.get('note'), sizes: Object.fromEntries(cols.map(t => [t.key, f.get('s.' + t.key)])) }),
      extra: id ? btn('delPerson', 'حذف', id, 'class="bad"') : '' }); },
  delPerson: id => ask({ title: `حذف ${esc(person(id).name)}؟`, body: '<p>تبقى حركاته السابقة بالسجل باسمه.</p>', ok: 'حذف الموظف', done: 'انحذف الموظف', op: () => ({ a: 'delPerson', person: id }) }),

  card: id => { const p = person(id), h = has(id);
    ask({ title: esc(p.name), body: `<p class="mut">الآيدي <bdi>${esc(p.id)}</bdi>${p.note ? ' · ' + esc(p.note) : ''}</p>
      ${db.types.map(t => `<div class="row"><span>${esc(t.name)} <b><bdi>${esc(p.sizes[t.key] || 'بدون قياس')}</bdi></b></span><span class="mut">مستلم ${got(id, t.key)} من ${t.kit}</span></div>`).join('')}
      <h2 class="gap">العهدة الحالية</h2>${h.map(([c, n]) => `<div class="row"><span>${label(c)} × ${n}</span>${btn('swap', 'تبديل', id, `data-code="${esc(c)}"`)}${btn('giveBack', 'إرجاع', id, `data-code="${esc(c)}"`)}</div>`).join('') || '<p class="mut">ما مستلم شي.</p>'}`,
      extra: btn('issue', 'صرف', id) + btn('person', 'تعديل البيانات', id) + (h.length ? btn('print', 'طباعة سند', id) : '') }); },
  print: id => { $('#print').innerHTML = receipt(person(id)); print(); },

  issue: id => { const p = person(id);
    ask({ title: `صرف إلى ${esc(p.name)}`, ok: 'صرف', done: 'انصرف للموظف',
      body: db.types.map(t => `<div class="g"><label>${esc(t.name)}<select name="s.${esc(t.key)}"><option value="">بدون</option>${sizeOptions(t.key, p.sizes[t.key])}</select></label><label>الكمية<input type="number" inputmode="numeric" min="0" name="q.${esc(t.key)}" value="${p.sizes[t.key] ? left(id, t) : 0}"></label></div>`).join('') + noteField,
      op: f => ({ a: 'issue', person: id, note: f.get('note'), lines: db.types.filter(t => f.get('s.' + t.key)).map(t => ({ code: f.get('s.' + t.key), qty: f.get('q.' + t.key) })) }) }); },

  swap: (id, code) => { const t = type(item(code).type), one = t.sizes.length === 1;
    ask({ title: `تبديل ${label(code)}`, ok: 'تبديل', done: 'تم التبديل',
      body: `<p class="mut">${esc(person(id).name)}</p><label>القياس الجديد<select name="to" required>${one ? '' : '<option value="">اختار</option>'}${sizeOptions(t.key)}</select></label>${qtyField(custody.get(id).items.get(code))}${badField}${one ? '' : '<label class="c"><input type="checkbox" name="save" checked>تحديث قياسه بملفه</label>'}${noteField}`,
      op: f => ({ a: 'swap', person: id, code, to: f.get('to'), qty: f.get('qty'), bad: !!f.get('bad'), save: !!f.get('save'), note: f.get('note') }) }); },
  giveBack: (id, code) => ask({ title: `إرجاع ${label(code)}`, ok: 'إرجاع', done: 'تسجل الإرجاع',
    body: `<p class="mut">${esc(person(id).name)}</p>${qtyField(custody.get(id).items.get(code))}${badField}${noteField}`,
    op: f => ({ a: 'return', person: id, code, qty: f.get('qty'), bad: !!f.get('bad'), note: f.get('note') }) }),

  approve: () => { const lines = Object.entries(draft).map(([code, d]) => ({ code, ...d })), diff = lines.filter(l => l.counted !== l.system);
    ask({ title: 'اعتماد الجرد', ok: 'اعتماد', done: 'انعتمد الجرد',
      body: `<p>${lines.length} قياس معدود، ${diff.length} بيه فرق.</p>${diff.map(l => `<div class="row"><span>${label(l.code)}</span>${signed(l.counted - l.system)}</div>`).join('')}${noteField}`,
      op: f => ({ a: 'count', lines, note: f.get('note') }) }); },
  clearCount: () => ask({ title: 'تفريغ الأعداد المدخلة؟', body: '<p>الرصيد ما يتغير.</p>', ok: 'تفريغ', done: 'تفرغت الأعداد', op: () => setDraft({}) }),
  countDetail: op => { const c = db.counts.filter(x => x.op === op);
    ask({ title: `جرد <bdi>${esc(c[0].date)}</bdi>`, body: (c[0].note ? `<p class="mut">${esc(c[0].note)}</p>` : '') + table(['الصنف', 'النظام', 'المعدود', 'الفرق'], c.map(x => [label(x.code), x.system, x.counted, signed(x.counted - x.system)])) }); },

  undo: op => ask({ title: 'إلغاء هذه العملية؟', ok: 'إلغاء العملية', done: 'انلغت العملية',
    body: `${db.moves.filter(m => m.op === op).map(m => `<div class="row"><span>${esc(m.type)}: ${label(m.code)}</span>${signed(m.stock)}</div>`).join('')}<p class="mut">تتسجل حركة عكسية، والأصلية تبقى بالسجل.</p>`, op: () => ({ a: 'undo', target: op }) }),

  type: id => { const t = type(id) || { sizes: [] };
    ask({ title: id ? 'تعديل صنف' : 'صنف جديد', ok: 'حفظ',
      body: `${id ? '' : '<label>الرمز (إنكليزي، ثابت بعد الحفظ)<input name="key" dir="ltr" placeholder="SHO" required></label>'}<label>اسم الصنف<input name="name" value="${esc(t.name)}" required></label><label>القياسات، مفصولة بفارزة<input name="sizes" dir="ltr" value="${esc(t.sizes.join(', '))}" required></label><label>حصة كل موظف<input name="kit" type="number" inputmode="numeric" min="0" value="${t.kit || 0}" required></label>`,
      op: f => ({ a: 'type', isNew: !id, key: id || f.get('key'), name: f.get('name'), kit: f.get('kit'), sizes: f.get('sizes').split(/[,،]/) }),
      extra: id ? btn('delType', 'حذف', id, 'class="bad"') : '' }); },
  delType: id => ask({ title: `حذف ${esc(type(id).name)}؟`, body: '<p>ينحذف الصنف وقياساته من ملفات الموظفين.</p>', ok: 'حذف الصنف', done: 'انحذف الصنف', op: () => ({ a: 'delType', key: id }) }),

  conf: () => ask({ title: 'الربط بالشيت', ok: 'حفظ',
    body: `<label>اسم المسؤول (يظهر بالحركات)<input name="by" value="${esc(conf.by)}"></label><label>رابط Apps Script (فارغ = حفظ على هذا الجهاز)<input name="url" type="url" dir="ltr" value="${esc(conf.url)}"></label><label>المفتاح<input name="key" type="password" dir="ltr" autocomplete="off" value="${esc(conf.key)}"></label>`,
    op: f => {
      const next = Object.fromEntries([...f].map(([k, v]) => [k, v.trim()]));
      if (next.url && !EXEC_URL.test(next.url)) throw Error('الرابط لازم يكون من script.google.com وينتهي بـ /exec');
      if (next.url !== (conf.url || '')) { localStorage.removeItem('wh.cache'); setDraft({}); }
      save('conf', next); conf = next; openStore(); refresh();
    } }),

  export: async () => { await download('warehouse', toSheets(db).map((rows, i) => [SHEETS[i], rows])); save('backup', Date.now()); online(); },
  import: () => $('#file').click()
};

async function importFile(file) {
  const read = await excel('read'), book = await read(file), byName = SHEETS.map(n => book.find(s => s.sheet === n)?.data);
  if (byName.every(Boolean) && !conf.url) {
    const next = fromSheets(byName);
    return ask({ title: 'استرجاع نسخة كاملة؟', ok: 'استبدال', done: 'رجعت النسخة', body: `<p>الملف بيه ${next.people.length} موظف و${next.moves.length} حركة. يستبدل كل البيانات الحالية على هذا الجهاز.</p>`,
      op: () => { save('db', next); setDraft({}); setDb(next); } });
  }
  const { good, bad } = checkPeople(db, peopleRows(db, byName[2] || book[0].data));
  ask({ title: 'استيراد موظفين', ok: good.length ? 'استيراد' : '', done: `انضاف أو تحدث ${good.length} موظف`,
    body: `<p>${good.length} جاهز للاستيراد. الآيدي الموجود تتحدث بياناته.</p>${bad.length ? `<p class="neg">${bad.length} ما راح ينضاف (رقم الصف بالملف):</p><div class="err">${bad.map(esc).join('\n')}</div>` : ''}`,
    op: () => ({ a: 'people', rows: good }) });
}

const failed = e => ask({ title: 'ما كملت العملية', body: `<p>${esc(e.message)}</p>` });
$('#file').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file).catch(failed); };

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.view) { view = b.dataset.view; q = filter = ''; shown = PAGE; render(); scrollTo(0, 0); }
  else if (b.dataset.do) Promise.resolve(b.dataset.id).then(id => actions[b.dataset.do](id, b.dataset.code)).catch(failed);
});
$('#main').addEventListener('input', e => {
  if (e.target.id === 'q') q = e.target.value; else if (e.target.id === 'filter') filter = e.target.value; else return;
  shown = PAGE; drawList();
});
$('#main').addEventListener('change', e => {
  const c = e.target.dataset.count; if (!c) return;
  const v = e.target.value, next = { ...draft };
  if (v === '' || !Number.isInteger(+v) || +v < 0) { delete next[c]; e.target.value = ''; } else next[c] = { system: item(c).qty, counted: +v };
  try { setDraft(next); } catch (err) { failed(err); }
  // تحديث الصف والعداد فقط حتى ما يضيع التركيز
  const cells = e.target.closest('tr').cells, d = draft[c], n = Object.keys(draft).length, ok = $('[data-do=approve]');
  cells[1].textContent = d ? d.system : item(c).qty; cells[3].innerHTML = d ? signed(d.counted - d.system) : '';
  ok.disabled = $('[data-do=clearCount]').disabled = !n; ok.textContent = `اعتماد الجرد (${n} من ${db.stock.length})`;
});
const idle = () => !$('#dlg').open && !$('#main').contains(document.activeElement);
document.addEventListener('visibilitychange', () => { if (!document.hidden && conf.url && idle()) refresh(); });
addEventListener('storage', e => { if (e.key === 'wh.db' && !conf.url && idle()) refresh(); }); // تبويب ثاني عدّل

openStore(); render(); refresh();
navigator.storage?.persist?.();
if (location.protocol.startsWith('http')) navigator.serviceWorker?.register('sw.js');
