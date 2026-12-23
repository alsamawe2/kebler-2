// البيانات: الحفظ المحلي، المزامنة مع الشيت، وفهرس العهدة
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('wh.' + k)) ?? d; } catch { return d; } };
const save = (k, v) => {
  try { localStorage.setItem('wh.' + k, JSON.stringify(v)); }
  catch { throw Error('ذاكرة المتصفح ممتلئة أو ممنوعة. صدّر نسخة واربط التطبيق بالشيت.'); }
};
const EXEC_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/;

let conf = load('conf', {}), draft = load('draft', {});
let db, ready, syncedAt, custody, need, started = 0, applied = 0;

const nowText = () => new Date().toLocaleString('sv-SE').slice(0, 16);

function setDb(next) {
  db = upgrade(next);
  const types = new Map(db.stock.map(r => [r.code, r.type]));
  custody = new Map(); // آيدي ← { items: كود ← عدد، types: صنف ← عدد }
  for (const m of db.moves) if (m.held) {
    let c = custody.get(m.person);
    if (!c) custody.set(m.person, c = { items: new Map(), types: new Map() });
    c.items.set(m.code, (c.items.get(m.code) || 0) + m.held);
    c.types.set(types.get(m.code), (c.types.get(types.get(m.code)) || 0) + m.held);
  }
  need = new Map(shortages(db).map(s => [s.code, s]));
  for (const c in draft) if (!types.has(c)) delete draft[c];
}

// يبدأ بآخر بيانات معروفة، حتى ما تظهر أرصدة صفر قبل الاتصال
function openStore() {
  const last = conf.url ? load('cache', null) : { db: load('db', emptyDb()) };
  ready = !!last; syncedAt = last?.at;
  setDb(last ? last.db : emptyDb());
}

async function callSheet(op) {
  let res;
  try { res = await fetch(conf.url, { method: 'POST', body: JSON.stringify({ key: conf.key, op }), signal: AbortSignal.timeout(40000) }); }
  catch { throw Error('ماكو اتصال بالشيت. حاول مرة ثانية، العملية ما تتكرر.'); }
  const out = await res.json().catch(() => { throw Error('الرابط ما رجّع بيانات. تأكد من النشر وصلاحية Anyone.'); });
  if (out.error) throw Error(out.error);
  return out.db;
}

async function send(op) {
  if (op) op = { ...op, by: conf.by };
  if (!conf.url) {
    const cur = load('db', db), next = op ? apply(cur, op, nowText()) : cur;
    if (op) save('db', next);
    return setDb(next);
  }
  const turn = ++started, next = await callSheet(op);
  if (turn < applied) return; // رد قديم وصل بعد رد أحدث
  applied = turn; ready = true; syncedAt = nowText();
  setDb(next);
  try { save('cache', { db: next, at: syncedAt }); } catch { /* النسخة المؤقتة اختيارية */ }
}

const type = k => db.types.find(t => t.key === k);
const item = c => db.stock.find(r => r.code === c);
const person = id => db.people.find(p => p.id === id);
const has = id => [...(custody.get(id)?.items || [])].filter(([, n]) => n);
const got = (id, k) => custody.get(id)?.types.get(k) || 0;
const left = (id, t) => Math.max(0, t.kit - got(id, t.key));
const sized = () => db.types.filter(t => t.sizes.length > 1);
