// node test.js — يختبر المنطق و Code.gs على شيت وهمي
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const { emptyDb, upgrade, apply, held, shortages, checkPeople, peopleRows, toSheets, fromSheets, SHEETS } = require('./core.js');
let n = 0, db = emptyDb();
const run = o => (db = apply(db, { op: 'o' + ++n, ...o }, '2026-01-01 10:00'));
const qty = c => db.stock.find(r => r.code === c).qty;
const no = (o, re) => assert.throws(() => run(o), re);

run({ a: 'in', lines: [{ code: 'BDY-L', qty: 10 }, { code: 'BDY-XL', qty: 5 }, { code: 'HLM-M', qty: '' }] });
run({ a: 'person', id: '007', name: 'علي حسن كاظم', sizes: { BDY: 'l', HLM: 'M' } });
assert.equal(db.people[0].sizes.BDY, 'L');
no({ a: 'person', id: '8', name: 'علي حسن', sizes: {} }, /ثلاثي/);
no({ a: 'person', id: '007', name: 'عمر سعد جاسم', sizes: {} }, /مسجل/);
run({ a: 'issue', person: '007', lines: [{ code: 'BDY-L', qty: 2 }] });
no({ a: 'issue', person: '007', lines: [{ code: 'BDY-XL', qty: 1 }, { code: 'HLM-M', qty: 1 }] }, /ما يكفي/);
assert.equal(qty('BDY-XL'), 5); // فشل سطر يلغي العملية كاملة
run({ a: 'swap', person: '007', code: 'BDY-L', to: 'BDY-XL', qty: 1, bad: true, save: true });
assert.deepEqual([qty('BDY-L'), qty('BDY-XL'), held(db, 'BDY-L', '007'), held(db, 'BDY-XL', '007'), db.people[0].sizes.BDY], [8, 4, 1, 1, 'XL']);
run({ a: 'undo', target: 'o' + n });
assert.deepEqual([qty('BDY-L'), qty('BDY-XL'), held(db, 'BDY-L', '007')], [8, 5, 2]);
no({ a: 'return', person: '007', code: 'BDY-L', qty: 3 }, /عهدة/);
no({ a: 'delPerson', person: '007' }, /عهدة/);
no({ a: 'type', key: 'BDY', name: 'بدي', sizes: ['XL'] }, /رصيد/);
run({ a: 'person', old: '007', id: '0070', name: 'علي حسن كاظم', sizes: {} });
assert.equal(held(db, 'BDY-L', '0070'), 2);
run({ a: 'count', lines: [{ code: 'BDY-L', system: 8, counted: 6 }, { code: 'BDY-XL', system: 5, counted: 5 }] });
assert.equal(qty('BDY-L'), 6);
assert.deepEqual(apply(db, { op: 'o' + n, a: 'count', lines: [] }, ''), db); // إعادة الإرسال ما تتكرر
assert.deepEqual(fromSheets(toSheets(db)), db);

// إلغاء إرجاع لموظف محذوف ما يسجل عهدة وهمية، واسمه يبقى بالسجل
run({ a: 'person', id: '55', name: 'سعد كريم علي', sizes: { BDY: 'L' } });
run({ a: 'issue', person: '55', lines: [{ code: 'BDY-L', qty: 1 }] });
assert.deepEqual(shortages(db).find(x => x.code === 'BDY-L'), { code: 'BDY-L', need: 2, buy: 2 });
run({ a: 'return', person: '55', code: 'BDY-L', qty: 1 });
const ret = 'o' + n;
run({ a: 'delPerson', person: '55' });
no({ a: 'undo', target: ret }, /محذوف/);
assert(toSheets(db)[3].some(r => r[7] === 'سعد كريم علي'));
assert.deepEqual(fromSheets(toSheets(db)), db);

// الاستيراد: الصف الخطأ ينرفض برقمه والباقي يمشي، والملاحظة الموجودة ما تنمسح
const list = checkPeople(db, peopleRows(db, [['الاسم', 'الايدي', 'بدي'], ['علي حسن كاظم', '70', 'xxl'], ['علي حسن', '71', 'L'], ['عمر سعد جاسم', '70', 'L'], ['عمر سعد جاسم', '72', 'Z']]));
assert.equal(list.good.length, 1);
assert.deepEqual(list.bad.map(b => b.split('.')[0]), ['3', '4', '5']);

// الحصص، والمطارة بقياس واحد تلقائي، وترقية بيانات النسخة السابقة
assert.deepEqual(db.types.map(t => t.name + t.kit), ['بدي3', 'بجامة2', 'خوذة1', 'مطارة1', 'قمصلة1']);
assert.equal(db.people[0].sizes.BTL, 'موحد');
const old = { types: [{ key: 'UNI', name: 'زي', sizes: ['L'] }, { key: 'HLM', name: 'خوذة', sizes: ['M'] }], moves: [], counts: [],
  stock: [{ code: 'UNI-L', type: 'UNI', size: 'L', qty: 7, min: 5 }, { code: 'HLM-M', type: 'HLM', size: 'M', qty: 4, min: 5 }], people: [{ id: '1', name: 'أ ب ج', note: '', sizes: { UNI: 'L', HLM: 'M' } }] };
const oldSheets = toSheets(old).map((s, i) => i ? s : s.map(r => r.slice(0, 3)));
for (const u of [upgrade(JSON.parse(JSON.stringify(old))), fromSheets(oldSheets)]) {
  assert.deepEqual(u.types.map(t => t.key + t.kit), ['UNI0', 'HLM1', 'BDY3', 'PJM2', 'BTL1', 'JKT1']);
  assert.equal(u.stock.find(r => r.code === 'UNI-L').qty, 7);
  assert.equal(u.people[0].sizes.BTL, 'موحد');
}

// شيت وهمي
const book = {}, props = {}, cache = {};
const sheet = () => ({ cells: [], max: 20,
  setRightToLeft() { return this; }, setFrozenRows() {}, getMaxRows() { return this.max; }, insertRowsAfter(_, k) { this.max += k; },
  getLastColumn() { return Math.max(1, ...this.cells.map(r => r.length)); },
  getDataRange() { return { getValues: () => { const c = this.cells.filter(r => r.some(v => v !== '')), w = this.getLastColumn(); return c.length ? c.map(r => Array.from({ length: w }, (_, i) => r[i] ?? '')) : [['']]; } }; },
  getRange(r, c, h, w) { assert(r + h - 1 <= this.max, 'خارج حدود الشيت'); const s = this;
    return { clearContent() { for (let i = r - 1; i < r - 1 + h; i++) if (s.cells[i]) s.cells[i] = s.cells[i].map(() => ''); }, setNumberFormats() { return this; },
      setValues(v) { v.forEach((x, i) => { assert.equal(x.length, w); s.cells[r - 1 + i] = x.slice(); }); } }; } });
const g = vm.createContext({ console: { log() {} }, SpreadsheetApp: { getActive: () => ({ getSheetByName: k => book[k] || null, insertSheet: k => (book[k] = sheet()) }), flush() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, CacheService: { getScriptCache: () => ({ get: k => cache[k], put: (k, v) => { cache[k] = v; } }) }, Utilities: { getUuid: () => 'k', formatDate: () => '2026-01-01 10:00' },
  ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) } });
for (const f of ['core.js', 'Code.gs']) vm.runInContext(fs.readFileSync(__dirname + '/' + f, 'utf8'), g);
g.setup();
const post = (op, key = 'k') => g.doPost({ postData: { contents: JSON.stringify({ key, op }) } });
assert.match(post(null, 'x').error, /المفتاح/);
let mine = emptyDb();
const both = o => { const r = post(o); assert(!r.error, r.error); mine = apply(mine, o, '2026-01-01 10:00'); assert.deepEqual(r.db, mine); assert.deepEqual(post().db, mine); };
for (let i = 0; i < 30; i++) both({ op: 'a' + i, a: 'person', id: '0' + i, name: 'علي حسن ' + i, sizes: { BDY: 'L' } });
both({ op: 'b', a: 'in', lines: [{ code: 'BDY-L', qty: 9 }] });
both({ op: 'c', a: 'issue', person: '03', lines: [{ code: 'BDY-L', qty: 1 }] });
both({ op: 'd', a: 'delPerson', person: '05' });
both({ op: 'e', a: 'delType', key: 'PJM' });
both({ op: 'f', a: 'type', isNew: true, key: 'SHO', name: 'حذاء', sizes: ['41', '42'] });
both({ op: 'g', a: 'count', lines: [{ code: 'BDY-L', system: 8, counted: 7 }] });
const again = { op: 'h', a: 'person', id: '99', name: 'علي حسن كاظم', sizes: {} };
both(again);
assert(!post(again).error); // الرد ضاع وانعاد الإرسال
console.log('كل الاختبارات نجحت');
