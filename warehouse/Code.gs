// يحتاج ملف ثاني بنفس المشروع اسمه Core.gs يحتوي core.js كما هو

function setup() { // شغّلها مرة وحدة: تنشئ الأوراق وتطبع المفتاح
  const ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
  const found = SHEETS.filter(n => ss.getSheetByName(n)).length;
  if (found && found < SHEETS.length) throw new Error('بعض الأوراق ناقصة أو متغير اسمها، المطلوب: ' + SHEETS.join('، '));
  if (!found) save_(emptyDb(), SHEETS.map(() => []));
  if (!props.getProperty('KEY')) props.setProperty('KEY', Utilities.getUuid());
  console.log('المفتاح: ' + props.getProperty('KEY'));
}

function read_() {
  const ss = SpreadsheetApp.getActive();
  return SHEETS.map(n => ss.getSheetByName(n).getDataRange().getValues());
}

// يكتب فقط من أول صف تغيّر
function save_(db, before) {
  const ss = SpreadsheetApp.getActive();
  toSheets(db).forEach((rows, i) => {
    const old = before[i];
    let from = rows.findIndex((r, j) => !old[j] || r.map(String).join('\t') !== old[j].slice(0, r.length).map(String).join('\t'));
    if (from < 0) from = rows.length;
    if (from === rows.length && old.length <= rows.length) return;
    const sheet = ss.getSheetByName(SHEETS[i]) || ss.insertSheet(SHEETS[i]).setRightToLeft(true), width = rows[0].length;
    if (old.length > from) sheet.getRange(from + 1, 1, old.length - from, sheet.getLastColumn()).clearContent();
    if (from === rows.length) return;
    const part = rows.slice(from), missing = rows.length - sheet.getMaxRows();
    if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
    sheet.getRange(from + 1, 1, part.length, width)
      .setNumberFormats(part.map(r => r.map(v => typeof v === 'number' ? '0' : '@'))) // نص: يحفظ أصفار الآيدي ويمنع المعادلات
      .setValues(part);
    sheet.setFrozenRows(1);
  });
}

function doPost(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const o = JSON.parse(e.postData.contents), key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || o.key !== key) return out({ error: 'المفتاح غير صحيح' });
    lock.waitLock(20000);
    const before = read_();
    let db = fromSheets(before);
    // عملية وصلت ونجحت بس الرد ضاع: ما تتنفذ مرتين
    const cache = CacheService.getScriptCache();
    if (o.op && !cache.get(String(o.op.op))) {
      db = apply(db, o.op, Utilities.formatDate(new Date(), 'Asia/Baghdad', 'yyyy-MM-dd HH:mm'));
      save_(db, before);
      SpreadsheetApp.flush();
      cache.put(String(o.op.op), '1', 21600);
    }
    return out({ db: db });
  } catch (err) {
    return out({ error: err.message });
  } finally { lock.releaseLock(); }
}
