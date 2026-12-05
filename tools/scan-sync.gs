/* Scan sync for the Classroom app.
   Paste into the Sheet ID Map spreadsheet: Extensions › Apps Script › replace Code.gs › Save.
   1. Change TOKEN below to a long random phrase (the Scan page asks for the same phrase).
   2. Deploy › New deployment › Web app · Execute as: Me · Who has access: Anyone › Deploy.
   3. Copy the Web app URL into Scan › Sync settings on each device.
   Only student codes are stored here, never names. Anyone with the URL AND the token can read or add records. */

const TOKEN = 'CHANGE-ME-to-a-long-random-phrase';
const REC_SHEET = 'Records', CODE_SHEET = 'Students';
const REC_HEAD = ['Sheet ID', 'Date', 'Lesson', 'Student code', 'Score', 'Out of', 'Notes', 'Entered by', 'Class', 'Worksheet', 'Key', 'Updated'];
const CODE_HEAD = ['Student code', 'Group', 'Notes (no names)', 'Class'];

function doGet(e) { return handle_((e && e.parameter) || {}); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return out_({ ok: false, error: 'bad json' }); }
  return handle_(body);
}

function handle_(req) {
  if (TOKEN.indexOf('CHANGE-ME') === 0) return out_({ ok: false, error: 'Set TOKEN in the script first' });
  if (String(req.token || '') !== TOKEN) return out_({ ok: false, error: 'wrong token' });
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActive();
    const rs = sheet_(ss, REC_SHEET, REC_HEAD), cs = sheet_(ss, CODE_SHEET, CODE_HEAD);
    let pushed = 0;
    if (Array.isArray(req.records)) pushed = upsertRecords_(rs, req.records.slice(0, 500));
    if (Array.isArray(req.codes)) upsertCodes_(cs, req.codes.slice(0, 200));
    return out_({ ok: true, pushed: pushed, records: readRecords_(rs), codes: readCodes_(cs), at: Date.now() });
  } finally { lock.releaseLock(); }
}

function sheet_(ss, name, head) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const have = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
  head.forEach((h, i) => { if (have[i] !== h) sh.getRange(1, i + 1).setValue(h); });
  return sh;
}
const str_ = (v, n) => String(v == null ? '' : v).slice(0, n);
const safe_ = v => { const s = String(v == null ? '' : v); return /^[=+\-@]/.test(s) ? "'" + s : s; }; // no formulas from outside

function upsertRecords_(sh, list) {
  const last = sh.getLastRow(), keys = last > 1 ? sh.getRange(2, 11, last - 1, 2).getValues() : [];
  const at = {}; keys.forEach((r, i) => { if (r[0]) at[r[0]] = { row: i + 2, updated: +r[1] || 0 }; });
  let n = 0;
  list.forEach(r => {
    const key = str_(r.key, 80); if (!/^[A-Za-z0-9][A-Za-z0-9_\-]{2,79}$/.test(key)) return;
    const updated = +r.updated || Date.now();
    const row = [str_(r.sheetId, 40), str_(r.date, 10), str_(r.lesson, 60), str_(r.code, 12), str_(r.score, 8), str_(r.outOf, 8),
      str_(r.notes, 300), str_(r.by, 24) || 'scan', str_(r.cls, 12), str_(r.worksheet, 40), key, updated].map(safe_);
    row[11] = updated;
    const hit = at[key];
    if (hit) { if (updated > hit.updated) { sh.getRange(hit.row, 1, 1, row.length).setValues([row]); n++; } }
    else { sh.appendRow(row); at[key] = { row: sh.getLastRow(), updated: updated }; n++; }
  });
  return n;
}
function readRecords_(sh) {
  const last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 12).getValues().filter(r => r[10]).map(r => ({
    sheetId: String(r[0]), date: r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[1]),
    lesson: String(r[2]), code: String(r[3]), score: String(r[4]), outOf: String(r[5]), notes: String(r[6]), by: String(r[7]),
    cls: String(r[8]), worksheet: String(r[9]), key: String(r[10]), updated: +r[11] || 0 }));
}
function upsertCodes_(sh, list) {
  const last = sh.getLastRow(), rows = last > 1 ? sh.getRange(2, 1, last - 1, 4).getValues() : [];
  const have = new Set(rows.map(r => String(r[3]) + '|' + String(r[0])));
  list.forEach(c => {
    const code = str_(c.code, 12), cls = str_(c.cls, 12);
    if (!/^[A-Za-z0-9\-]{1,12}$/.test(code) || !/^[A-Za-z0-9\-]{1,12}$/.test(cls)) return;
    if (!have.has(cls + '|' + code)) { sh.appendRow([code, '', '', cls]); have.add(cls + '|' + code); }
  });
}
function readCodes_(sh) {
  const last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 4).getValues().filter(r => r[0]).map(r => ({ code: String(r[0]), group: String(r[1]), cls: String(r[3]) }));
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
