/* Scan sync for the Classroom app (version 2: student IDs, editable codes).
   Paste into the Sheet ID Map spreadsheet: Extensions › Apps Script › replace Code.gs › Save.
   1. Set TOKEN below to your phrase (the Scan page asks for the same phrase).
   2. Deploy › Manage deployments › ✏️ › Version: New version › Deploy (Who has access: Anyone). The URL stays the same.
   Only student IDs (random) and codes are stored here, never names. */

const TOKEN = 'CHANGE-ME-to-a-long-random-phrase';
const REC_SHEET = 'Records', CODE_SHEET = 'Students';
const REC_HEAD = ['Sheet ID', 'Date', 'Lesson', 'Student code', 'Score', 'Out of', 'Notes', 'Entered by', 'Class', 'Worksheet', 'Key', 'Updated', 'Student ID', 'Deleted'];
const CODE_HEAD = ['Student code', 'Group', 'Notes (no names)', 'Class', 'Student ID', 'Updated', 'Deleted'];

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
    if (Array.isArray(req.students)) upsertStudents_(cs, req.students.slice(0, 300));
    if (Array.isArray(req.records)) pushed = upsertRecords_(rs, req.records.slice(0, 500));
    return out_({ ok: true, pushed: pushed, records: readRecords_(rs), students: readStudents_(cs), at: Date.now() });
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
const ID_ = /^[A-Za-z0-9_\-]{3,40}$/;

function upsertRecords_(sh, list) {
  const last = sh.getLastRow(), keys = last > 1 ? sh.getRange(2, 11, last - 1, 2).getValues() : [];
  const at = {}; keys.forEach((r, i) => { if (r[0]) at[r[0]] = { row: i + 2, updated: +r[1] || 0 }; });
  let n = 0;
  list.forEach(r => {
    const key = str_(r.key, 80); if (!/^[A-Za-z0-9][A-Za-z0-9_\-]{2,79}$/.test(key)) return;
    const updated = +r.updated || Date.now();
    const row = [str_(r.sheetId, 40), str_(r.date, 10), str_(r.lesson, 60), str_(r.code, 12), str_(r.score, 8), str_(r.outOf, 8),
      str_(r.notes, 300), str_(r.by, 24) || 'scan', str_(r.cls, 12), str_(r.worksheet, 40), key, updated, ID_.test(r.sid || '') ? r.sid : '', ''].map(safe_);
    // a deleted sheet keeps only its key and a mark, so every device drops it
    if (r.deleted) { for (let i = 0; i < row.length; i++) if (i < 10) row[i] = ''; row[13] = 'yes'; }
    row[11] = updated;
    const hit = at[key];
    if (hit) { if (updated > hit.updated) { sh.getRange(hit.row, 1, 1, row.length).setValues([row]); n++; } }
    else { sh.appendRow(row); at[key] = { row: sh.getLastRow(), updated: updated }; n++; }
  });
  return n;
}
function readRecords_(sh) {
  const last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 14).getValues().filter(r => r[10]).map(r => ({
    sheetId: String(r[0]), date: r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[1]),
    lesson: String(r[2]), code: String(r[3]), score: String(r[4]), outOf: String(r[5]), notes: String(r[6]), by: String(r[7]),
    cls: String(r[8]), worksheet: String(r[9]), key: String(r[10]), updated: +r[11] || 0, sid: String(r[12] || ''), deleted: String(r[13]) === 'yes' }));
}
// one row per student ID; newest update wins; deletions are kept as a mark so every device removes the student
function upsertStudents_(sh, list) {
  const last = sh.getLastRow(), rows = last > 1 ? sh.getRange(2, 1, last - 1, 7).getValues() : [];
  const at = {}; rows.forEach((r, i) => { if (r[4]) at[String(r[4])] = { row: i + 2, updated: +r[5] || 0 }; });
  list.forEach(s => {
    const id = str_(s.id, 40); if (!ID_.test(id)) return;
    const updated = +s.updated || 0, del = !!s.deleted;
    const code = str_(s.code, 12), cls = str_(s.cls, 80);
    if (!del && (!/^[A-Za-z0-9\-]{1,12}$/.test(code) || !/^[A-Za-z0-9\-]{1,12}(,[A-Za-z0-9\-]{1,12}){0,5}$/.test(cls))) return;
    const hit = at[id];
    if (hit && updated <= hit.updated) return;
    if (hit) {
      if (del) sh.getRange(hit.row, 6, 1, 2).setValues([[updated, 'yes']]);
      else { sh.getRange(hit.row, 1).setValue(code); sh.getRange(hit.row, 4, 1, 4).setValues([[cls, id, updated, '']]); }
      hit.updated = updated;
    } else {
      sh.appendRow([del ? '' : code, '', '', del ? '' : cls, id, updated, del ? 'yes' : '']);
      at[id] = { row: sh.getLastRow(), updated: updated };
    }
  });
}
function readStudents_(sh) {
  const last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 7).getValues().filter(r => r[4]).map(r => ({
    id: String(r[4]), code: String(r[0]), cls: String(r[3]), updated: +r[5] || 0, deleted: String(r[6]) === 'yes' }));
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
