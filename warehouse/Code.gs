// Google Apps Script — الصقه في Extensions > Apps Script داخل الشيت، ثم Deploy > Web app
const KEY = 'غيّر-هذا-المفتاح';
const sh = n => SpreadsheetApp.getActive().getSheetByName(n);
const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function setup() { // شغّلها مرة وحدة لإنشاء الورقتين
  const ss = SpreadsheetApp.getActive();
  const a = ss.getSheetByName('Items') || ss.insertSheet('Items');
  a.getRange(1, 1, 1, 6).setValues([['الكود', 'الصنف', 'النوع', 'المقاس', 'الكمية', 'حد الطلب']]);
  a.getRange(2, 1, 3, 6).setValues([
    ['UNI-M', 'زي موحد', 'زي', 'M', 40, 10],
    ['HLM-01', 'خوذة سلامة', 'خوذة', 'موحد', 25, 5],
    ['PJM-L', 'بجامة', 'بجامة', 'L', 30, 8]]);
  (ss.getSheetByName('Moves') || ss.insertSheet('Moves'))
    .getRange(1, 1, 1, 5).setValues([['التاريخ', 'الكود', 'الحركة', 'الكمية', 'ملاحظة']]);
}

function items() {
  const v = sh('Items').getDataRange().getValues(); v.shift();
  return v.filter(r => r[0]).map(r => ({ code: r[0], name: r[1], cat: r[2], size: r[3], qty: r[4], min: r[5] }));
}

function doGet(e) {
  return e.parameter.key === KEY ? out({ items: items() }) : out({ error: 'key' });
}

function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  if (d.key !== KEY) return out({ error: 'key' });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const s = sh('Items');
    if (d.action === 'add') {
      s.appendRow([d.code, d.name, d.cat, d.size, +d.qty || 0, +d.min || 0]);
    } else if (d.action === 'move') {
      const rows = s.getDataRange().getValues();
      const i = rows.findIndex((r, j) => j && r[0] == d.code);
      if (i < 0) return out({ error: 'notfound' });
      const q = +d.qty * (d.type === 'out' ? -1 : 1);
      if (rows[i][4] + q < 0) return out({ error: 'insufficient' });
      s.getRange(i + 1, 5).setValue(rows[i][4] + q);
      sh('Moves').appendRow([new Date(), d.code, d.type === 'out' ? 'صرف' : 'إدخال', +d.qty, d.note || '']);
    }
    return out({ items: items() });
  } finally { lock.releaseLock(); }
}
