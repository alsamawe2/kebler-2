// منطق المخزن — نفس الملف يشتغل بالمتصفح وداخل Apps Script (كملف Core.gs)

var WEAR = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
var DEFAULT_TYPES = [ // kit = حصة كل موظف
  { key: 'BDY', name: 'بدي', sizes: WEAR, kit: 3 },
  { key: 'PJM', name: 'بجامة', sizes: WEAR, kit: 2 },
  { key: 'HLM', name: 'خوذة', sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'], kit: 1 },
  { key: 'BTL', name: 'مطارة', sizes: ['موحد'], kit: 1 },
  { key: 'JKT', name: 'قمصلة', sizes: WEAR, kit: 1 }
];
var SHEETS = ['الأصناف', 'المخزون', 'الموظفون', 'الحركات', 'الجرد'];

function emptyDb() {
  var db = { types: [], stock: [], people: [], moves: [], counts: [] };
  DEFAULT_TYPES.forEach(function (t) { setType(db, t); });
  return db;
}

// بيانات محفوظة قبل إضافة الحصص: تنضاف الأصناف الناقصة وحصصها، والقديم يبقى
function upgrade(db) {
  if (db.types.length && db.types.every(function (t) { return t.kit === undefined; })) DEFAULT_TYPES.forEach(function (d) {
    var cur = db.types.find(function (t) { return t.key === d.key || t.name === d.name; });
    if (cur) cur.kit = d.kit; else setType(db, d);
  });
  db.types.forEach(function (t) { t.kit = t.kit || 0; });
  return db;
}

function fail(msg) { throw new Error(msg); }
function text(v) { return String(v == null ? '' : v).trim().replace(/\s+/g, ' '); }
function find(list, key, val) { return list.find(function (x) { return x[key] === val; }); }
// xl = XL و XXL = 2XL
function sizeKey(s) { return s.toUpperCase().replace(/^X{2,}(?=[LS]$)/, function (x) { return x.length + 'X'; }); }
function whole(v, min) {
  var n = Number(v);
  if (text(v) === '' || !Number.isInteger(n) || n < min) fail('الكمية لازم تكون رقم صحيح، أقل قيمة ' + min);
  return n;
}

// العهدة: كم قطعة من هذا الكود عند الموظف (بدون person = عند الكل)
function held(db, code, person) {
  return db.moves.reduce(function (n, m) {
    return m.code === code && (person === undefined || m.person === person) ? n + m.held : n;
  }, 0);
}

// المتبقي من حصة كل موظف حسب الكود، والمطلوب شراؤه حتى تكتمل الحصص ويبقى حد الطلب
function shortages(db) {
  var got = {}, need = {}, codes = {};
  db.stock.forEach(function (r) { codes[r.code] = r.type; });
  db.moves.forEach(function (m) { if (m.held) { var k = m.person + '|' + codes[m.code]; got[k] = (got[k] || 0) + m.held; } });
  db.people.forEach(function (p) {
    db.types.forEach(function (t) {
      var left = t.kit - (got[p.id + '|' + t.key] || 0), code = t.key + '-' + p.sizes[t.key];
      if (left > 0 && p.sizes[t.key]) need[code] = (need[code] || 0) + left;
    });
  });
  return db.stock.map(function (r) {
    var n = need[r.code] || 0;
    return { code: r.code, need: n, buy: Math.max(0, n + r.min - r.qty) };
  });
}

function setType(db, t) {
  var key = text(t.key).toUpperCase(), name = text(t.name);
  var sizes = t.sizes.map(text).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
  if (!/^[A-Z0-9]{2,6}$/.test(key)) fail('الرمز لازم 2 إلى 6 حروف إنكليزية أو أرقام');
  if (!name || !sizes.length) fail('اسم الصنف والقياسات مطلوبة');
  if (db.types.some(function (x) { return x.name === name && x.key !== key; })) fail('اسم الصنف مستخدم');
  var cur = find(db.types, 'key', key);
  if (cur) {
    cur.sizes.forEach(function (s) { if (sizes.indexOf(s) < 0) dropSize(db, cur, s); });
    cur.name = name; cur.sizes = sizes;
    if (t.kit !== undefined) cur.kit = whole(t.kit, 0);
  } else {
    db.types.push({ key: key, name: name, sizes: sizes, kit: whole(t.kit || 0, 0) });
    db.people.forEach(function (p) { p.sizes[key] = ''; });
  }
  if (sizes.length === 1) db.people.forEach(function (p) { p.sizes[key] = sizes[0]; });
  var rows = sizes.map(function (s) {
    var code = key + '-' + s;
    return find(db.stock, 'code', code) || { code: code, type: key, size: s, qty: 0, min: 5 };
  });
  db.stock = db.types.reduce(function (all, x) {
    return all.concat(x.key === key ? rows : db.stock.filter(function (r) { return r.type === x.key; }));
  }, []);
}

function dropSize(db, t, size) {
  var code = t.key + '-' + size, row = find(db.stock, 'code', code);
  if ((row && row.qty) || held(db, code)) fail('ما ينحذف ' + t.name + ' ' + size + ': بيه رصيد أو عهدة');
  db.people.forEach(function (p) { if (p.sizes[t.key] === size) p.sizes[t.key] = ''; });
}

function setPerson(db, r, oldId) {
  var id = text(r.id), name = text(r.name);
  if (!id) fail('الآيدي مطلوب');
  if (name.split(' ').length < 3) fail('الاسم لازم يكون ثلاثي: ' + (name || id));
  if (id !== oldId && find(db.people, 'id', id)) fail('الآيدي ' + id + ' مسجل لموظف ثاني');
  var p = oldId ? find(db.people, 'id', oldId) : { sizes: {} };
  if (!p) fail('الموظف غير موجود');
  var sizes = {};
  db.types.forEach(function (t) {
    if (t.sizes.length === 1) { sizes[t.key] = t.sizes[0]; return; }
    if (r.sizes[t.key] === undefined) { sizes[t.key] = p.sizes[t.key] || ''; return; }
    var s = text(r.sizes[t.key]);
    var match = t.sizes.find(function (x) { return sizeKey(x) === sizeKey(s); });
    if (s && !match) fail('قياس ' + s + ' غير معرّف لـ' + t.name);
    sizes[t.key] = match || '';
  });
  if (!oldId) db.people.push(p);
  else if (oldId !== id) db.moves.forEach(function (m) { if (m.person === oldId) m.person = id; });
  p.id = id; p.name = name; p.sizes = sizes;
  if (r.note !== undefined || !oldId) p.note = text(r.note);
}

// فحص قائمة استيراد: الصحيح جاهز، والخطأ مع رقم صفه بالملف
function checkPeople(source, rows) {
  var db = JSON.parse(JSON.stringify(source)), seen = {}, out = { good: [], bad: [] };
  rows.forEach(function (r) {
    try {
      if (seen['#' + r.id]) fail('الآيدي مكرر بالملف: ' + r.id);
      setPerson(db, r, find(db.people, 'id', r.id) ? r.id : '');
      seen['#' + r.id] = true; out.good.push(r);
    } catch (e) { out.bad.push(r.row + '. ' + e.message); }
  });
  return out;
}

// ينفذ عملية وحدة ويرجع نسخة جديدة؛ أي خطأ يلغي العملية كاملة
function apply(source, o, now) {
  var db = JSON.parse(JSON.stringify(source));
  if (!o.op) fail('عملية بدون رقم');
  // إعادة إرسال نفس العملية بعد انقطاع الشبكة ما تتكرر
  if (find(db.moves, 'op', o.op) || find(db.counts, 'op', o.op)) return db;
  var by = text(o.by), note = text(o.note);

  function post(type, code, stock, inHand, person, ref) {
    var row = find(db.stock, 'code', code) || fail('الصنف ' + code + ' غير موجود');
    if (inHand > 0 && !find(db.people, 'id', person)) fail('الموظف ' + person + ' محذوف، ما تنسجل عليه عهدة');
    if (row.qty + stock < 0) fail('رصيد ' + code + ' ما يكفي، المتوفر ' + row.qty);
    if (inHand < 0 && held(db, code, person) + inHand < 0) fail('الكمية أكبر من عهدة الموظف من ' + code);
    row.qty += stock;
    db.moves.push({ op: o.op, date: now, type: type, code: code, stock: stock, held: inHand, person: person || '', name: person ? (find(db.people, 'id', person) || { name: '' }).name : '', note: note, by: by, ref: ref || '' });
  }
  function needPerson() { return find(db.people, 'id', o.person) || fail('الموظف غير موجود'); }
  function lines() {
    var l = (o.lines || []).filter(function (x) { return text(x.qty) !== '' && Number(x.qty) !== 0; });
    return l.length ? l : fail('ما محدد أي كمية');
  }

  switch (o.a) {
    case 'type':
      if (o.isNew && find(db.types, 'key', text(o.key).toUpperCase())) fail('الرمز مستخدم');
      setType(db, o); break;
    case 'delType':
      var t = find(db.types, 'key', o.key) || fail('الصنف غير موجود');
      t.sizes.forEach(function (s) { dropSize(db, t, s); });
      db.types = db.types.filter(function (x) { return x !== t; });
      db.stock = db.stock.filter(function (r) { return r.type !== t.key; });
      db.people.forEach(function (p) { delete p.sizes[t.key]; });
      break;
    case 'min':
      (find(db.stock, 'code', o.code) || fail('الصنف غير موجود')).min = whole(o.min, 0); break;
    case 'person': setPerson(db, o, o.old); break;
    case 'people': // استيراد: الآيدي الموجود يتحدث والجديد ينضاف
      o.rows.forEach(function (r) { setPerson(db, r, find(db.people, 'id', text(r.id)) ? text(r.id) : ''); }); break;
    case 'delPerson':
      if (db.stock.some(function (r) { return held(db, r.code, o.person); })) fail('عنده عهدة، رجّعها أولاً');
      db.people = db.people.filter(function (p) { return p.id !== o.person; }); break;
    case 'in':
      lines().forEach(function (l) { post('إدخال', l.code, whole(l.qty, 1), 0); }); break;
    case 'scrap': post('إتلاف', o.code, -whole(o.qty, 1), 0); break;
    case 'issue':
      needPerson(); lines().forEach(function (l) { var q = whole(l.qty, 1); post('صرف', l.code, -q, q, o.person); }); break;
    case 'return':
    case 'swap':
      var p = needPerson(), q = whole(o.qty, 1);
      post((o.a === 'swap' ? 'تبديل' : 'إرجاع') + (o.bad ? ' (تالف)' : ''), o.code, o.bad ? 0 : q, -q, o.person);
      if (o.a === 'swap') {
        var to = find(db.stock, 'code', o.to) || fail('اختار القياس الجديد');
        post('تبديل', o.to, -q, q, o.person);
        if (o.save) p.sizes[to.type] = to.size;
      }
      break;
    case 'count':
      if (!o.lines.length) fail('ما مدخل أي عدد');
      o.lines.forEach(function (l) {
        var n = whole(l.counted, 0), s = whole(l.system, 0);
        db.counts.push({ op: o.op, date: now, code: l.code, system: s, counted: n, note: note, by: by });
        // الفرق محسوب على رصيد لحظة العد، فالحركات اللي صارت بعدها تبقى محسوبة
        if (n !== s) post('جرد', l.code, n - s, 0);
      }); break;
    case 'undo':
      var old = db.moves.filter(function (m) { return m.op === o.target; });
      if (!old.length || old[0].ref) fail('هاي الحركة ما تنلغي');
      if (find(db.moves, 'ref', o.target)) fail('الحركة ملغية من قبل');
      old.reverse().forEach(function (m) { post('إلغاء ' + m.type, m.code, -m.stock, -m.held, m.person, m.op); });
      break;
    default: fail('عملية غير معروفة');
  }
  return db;
}

// ---- تحويل من وإلى أوراق الإكسل (نفس الشكل للشيت وللملف المصدّر) ----
function toSheets(db) {
  function typeName(key) { return (find(db.types, 'key', key) || { name: key }).name; }
  var names = {};
  db.people.forEach(function (p) { names[p.id] = p.name; });
  return [
    [['الرمز', 'الصنف', 'القياسات', 'حصة الموظف']].concat(db.types.map(function (t) { return [t.key, t.name, t.sizes.join(', '), t.kit]; })),
    [['الكود', 'الصنف', 'القياس', 'الرصيد', 'حد الطلب']].concat(db.stock.map(function (r) { return [r.code, typeName(r.type), r.size, r.qty, r.min]; })),
    [['الآيدي', 'الاسم الثلاثي', 'ملاحظة'].concat(db.types.map(function (t) { return t.name + ' [' + t.key + ']'; }))]
      .concat(db.people.map(function (p) { return [p.id, p.name, p.note].concat(db.types.map(function (t) { return p.sizes[t.key] || ''; })); })),
    [['رقم العملية', 'التاريخ', 'الحركة', 'الكود', 'أثر المخزن', 'أثر العهدة', 'آيدي الموظف', 'اسم الموظف', 'ملاحظة', 'المسؤول', 'إلغاء للعملية']]
      .concat(db.moves.map(function (m) { return [m.op, m.date, m.type, m.code, m.stock, m.held, m.person, names[m.person] || m.name || '', m.note, m.by, m.ref]; })),
    [['رقم العملية', 'التاريخ', 'الكود', 'رصيد النظام', 'المعدود', 'الفرق', 'ملاحظة', 'المسؤول']]
      .concat(db.counts.map(function (c) { return [c.op, c.date, c.code, c.system, c.counted, c.counted - c.system, c.note, c.by]; }))
  ];
}

function fromSheets(s) {
  function body(i) { return s[i].slice(1).filter(function (r) { return text(r[0]); }); }
  var db = { types: [], stock: [], people: [], moves: [], counts: [] };
  db.types = body(0).map(function (r) { return { key: text(r[0]), name: text(r[1]), sizes: text(r[2]).split(/[,،]/).map(text).filter(Boolean), kit: text(r[3]) === '' ? undefined : Number(r[3]) || 0 }; });
  db.stock = body(1).map(function (r) {
    var code = text(r[0]);
    return { code: code, type: code.split('-')[0], size: text(r[2]), qty: Number(r[3]) || 0, min: Number(r[4]) || 0 };
  });
  // قياس انضاف يدوياً بورقة وحدة ينكمل بالثانية
  db.stock.forEach(function (r) {
    var t = find(db.types, 'key', r.type);
    if (t && t.sizes.indexOf(r.size) < 0) t.sizes.push(r.size);
  });
  db.types.slice().forEach(function (t) { setType(db, t); });
  db.people = peopleRows(db, s[2]).map(function (p) { delete p.row; return p; });
  db.moves = body(3).map(function (r) {
    return { op: text(r[0]), date: text(r[1]), type: text(r[2]), code: text(r[3]), stock: Number(r[4]) || 0, held: Number(r[5]) || 0, person: text(r[6]), name: text(r[7]), note: text(r[8]), by: text(r[9]), ref: text(r[10]) };
  });
  db.counts = body(4).map(function (r) {
    return { op: text(r[0]), date: text(r[1]), code: text(r[2]), system: Number(r[3]) || 0, counted: Number(r[4]) || 0, note: text(r[6]), by: text(r[7]) };
  });
  return upgrade(db);
}

// يقرأ جدول موظفين حسب عناوين الأعمدة، بأي ترتيب
function peopleRows(db, rows) {
  var head = (rows[0] || []).map(text);
  function col(re) { return head.findIndex(function (h) { return re.test(h); }); }
  var id = col(/^(ال)?([آأا]يدي|رقم|معرف)|^id$/i), name = col(/^(ال)?اسم|name/i), note = col(/ملاحظ|note/i);
  if (id < 0 || name < 0) fail('لازم الجدول يحتوي عمود "الآيدي" وعمود "الاسم الثلاثي"');
  var cols = db.types.map(function (t) {
    return head.findIndex(function (h) { return h === t.name || h.toUpperCase() === t.key || h.indexOf('[' + t.key + ']') >= 0; });
  });
  return rows.map(function (r, i) { return { cells: r, row: i + 1 }; }).slice(1).filter(function (x) { return text(x.cells[id]) || text(x.cells[name]); }).map(function (x) {
    var r = x.cells, p = { row: x.row, id: text(r[id]), name: text(r[name]), sizes: {} };
    if (note >= 0) p.note = text(r[note]);
    db.types.forEach(function (t, i) { if (cols[i] >= 0) p.sizes[t.key] = text(r[cols[i]]); });
    return p;
  });
}

if (typeof module !== 'undefined') module.exports = { emptyDb: emptyDb, upgrade: upgrade, apply: apply, held: held, shortages: shortages, checkPeople: checkPeople, toSheets: toSheets, fromSheets: fromSheets, peopleRows: peopleRows, SHEETS: SHEETS };
