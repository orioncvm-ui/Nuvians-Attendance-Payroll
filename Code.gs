/**
 * NUVIANS NUTRIFOODS – Attendance & Payroll – Google Sheet sync backend
 * Paste this whole file into Extensions > Apps Script of your Google Sheet,
 * then run setup() once. See the setup steps given with the app.
 */
var SUP_PUSH = {attendance: 1, advances: 1};
var SUP_PULL = {workers: 1, sites: 1, attendance: 1, advances: 1, settings: 1, deductions: 1};
var PAGE = 2000;       // records returned per response
var MAXFAIL = 5;       // wrong PIN attempts before lock
var LOCKSEC = 900;     // lock time in seconds (15 minutes)
var COLS = ['Key', 'Collection', 'Id', 'Json', 'Version', 'UpdatedBy', 'UpdatedAt', 'Deleted'];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var d = ss.getSheetByName('Data') || ss.insertSheet('Data');
  if (d.getLastRow() === 0) d.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  d.setFrozenRows(1);
  var u = ss.getSheetByName('Users') || ss.insertSheet('Users');
  if (u.getLastRow() === 0) {
    u.getRange(1, 1, 1, 5).setValues([['Name', 'PIN', 'Role', 'Code', 'Active']]).setFontWeight('bold');
    u.getRange(2, 1, 3, 5).setValues([
      ['Accountant', 'CHANGE-ME-1', 'accountant', 'ACC', 'Yes'],
      ['Supervisor 1', 'CHANGE-ME-2', 'supervisor', 'S1', 'Yes'],
      ['Supervisor 2', 'CHANGE-ME-3', 'supervisor', 'S2', 'Yes']]);
  }
  u.getRange('B:B').setNumberFormat('@');   // keep PINs as plain text
  u.setFrozenRows(1);
  var c = ss.getSheetByName('Conflicts') || ss.insertSheet('Conflicts');
  if (c.getLastRow() === 0) c.getRange(1, 1, 1, 6).setValues([['Time', 'Key', 'Saved by (won)', 'Earlier change by (overwritten)', 'Earlier value', 'Saved value']]).setFontWeight('bold');
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  PropertiesService.getScriptProperties().setProperty('lastV', String(PropertiesService.getScriptProperties().getProperty('lastV') || 0));
  SpreadsheetApp.flush();
  Logger.log('Setup done. Now edit the Users sheet (names, PINs, roles, codes) and deploy as a Web app.');
}

function doGet() { return out({ok: true, app: 'Nuvians Sync', time: Date.now()}); }

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out({ok: false, error: 'Bad request'}); }
  try { return out(handle(req)); }
  catch (err) { return out({ok: false, error: String(err && err.message || err), code: err && err.code || ''}); }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle(req) {
  var user = auth(req.user, req.pin);
  if (req.action === 'ping') {
    var d = sheet('Data'), n = Math.max(0, d.getLastRow() - 1), live = 0;
    if (n > 0) { var del = d.getRange(2, 8, n, 1).getValues(); for (var i = 0; i < n; i++) if (String(del[i][0]) !== '1') live++; }
    return {ok: true, role: user.role, name: user.name, code: user.code, count: live};
  }
  if (req.action === 'conflicts') {
    if (user.role !== 'accountant') throw new Error('Only the accountant can view conflicts.');
    var c = sheet('Conflicts'), m = c.getLastRow() - 1, rows = [];
    if (m > 0) rows = c.getRange(Math.max(2, c.getLastRow() - 49), 1, Math.min(50, m), 6).getValues();
    return {ok: true, rows: rows.reverse().map(function (r) { return [String(r[0]), r[1], r[2], r[3], String(r[4]).slice(0, 300), String(r[5]).slice(0, 300)]; })};
  }
  if (req.action === 'sync') return doSync(user, req);
  throw new Error('Unknown action');
}

function sheet(name) {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!s) throw new Error('Sheet "' + name + '" missing. Run setup() once in Apps Script.');
  return s;
}

function auth(name, pin) {
  name = String(name || '').trim().toLowerCase();
  pin = String(pin == null ? '' : pin).trim();
  if (!name || !pin) throw authErr('Enter your name and PIN.');
  var cache = CacheService.getScriptCache(), fk = 'fail_' + name;
  var fails = Number(cache.get(fk) || 0);
  if (fails >= MAXFAIL) throw authErr('Too many wrong attempts. Try again after 15 minutes.');
  var u = sheet('Users'), n = u.getLastRow() - 1;
  var rows = n > 0 ? u.getRange(2, 1, n, 5).getValues() : [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r[0]).trim().toLowerCase() === name && String(r[4]).trim().toLowerCase() !== 'no') {
      if (String(r[1]).trim() === pin) {
        var role = String(r[2]).trim().toLowerCase();
        if (role !== 'accountant' && role !== 'supervisor') throw authErr('Role for this user must be accountant or supervisor.');
        cache.remove(fk);
        return {name: String(r[0]).trim(), role: role, code: String(r[3]).trim()};
      }
      break;
    }
  }
  cache.put(fk, String(fails + 1), LOCKSEC);
  throw authErr('Wrong name or PIN.');
}
function authErr(m) { var e = new Error(m); e.code = 'AUTH'; return e; }

function colOf(key) { var i = key.indexOf('|'); return i < 0 ? key : key.slice(0, i); }

function doSync(user, req) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var props = PropertiesService.getScriptProperties();
    var lastV = Number(props.getProperty('lastV') || 0);
    var since = Number(req.since || 0);
    var push = Array.isArray(req.push) ? req.push : [];
    var sup = user.role === 'supervisor';
    if (!push.length && since >= lastV) return {ok: true, role: user.role, acks: {}, rejected: [], records: [], since: since, more: false, conflicts: 0};

    var d = sheet('Data');
    var last = d.getLastRow();
    var values = last > 1 ? d.getRange(2, 1, last - 1, 8).getValues() : [];
    var idx = {};
    for (var i = 0; i < values.length; i++) idx[values[i][0]] = i;

    var acks = {}, rejected = [], conflicts = [], appended = [], dirty = {};
    var now = new Date();

    function lockedMonth(date, wid) {
      if (!date || !wid) return false;
      var k = 'settlements|' + String(date).slice(0, 7) + '-01|' + wid;
      var j = idx[k];
      if (j === undefined || String(values[j][7]) === '1') return false;
      try { return JSON.parse(values[j][3]).approved === true; } catch (x) { return false; }
    }
    function reject(it, why) {
      var j = idx[it.key], cur = null;
      if (j !== undefined) cur = {json: String(values[j][3]), version: Number(values[j][4]), del: String(values[j][7]) === '1'};
      rejected.push({key: it.key, reason: why, server: cur});
    }

    for (var p = 0; p < push.length; p++) {
      var it = push[p];
      if (!it || typeof it.key !== 'string' || it.key.indexOf('|') < 1) continue;
      var col = colOf(it.key);
      if (sup && !SUP_PUSH[col]) { reject(it, 'Not allowed for supervisors'); continue; }
      if (col === 'settings' && it.key !== 'settings|main') continue;
      var j = idx[it.key];
      if (sup && col === 'attendance') {
        var rec = null;
        try { rec = JSON.parse(it.del ? (j !== undefined ? values[j][3] : '{}') : it.json); } catch (x) { rec = null; }
        if (rec && lockedMonth(rec.date, rec.workerId)) { reject(it, 'Month already approved by the accountant'); continue; }
      }
      var json = it.del ? '' : String(it.json || '');
      if (!it.del && json.length > 45000) { reject(it, 'Record too large'); continue; }
      var v = Math.max(Date.now(), lastV + 1); lastV = v;
      if (j !== undefined) {
        var row = values[j];
        var ver = Number(row[4]);
        if (ver > Number(it.base || 0) && String(row[3]) !== json) {
          if (String(row[7]) !== '1' || !it.del) conflicts.push([now, it.key, user.name, row[5], String(row[3]).slice(0, 2000), json.slice(0, 2000)]);
        }
        row[3] = json; row[4] = v; row[5] = user.name; row[6] = now; row[7] = it.del ? 1 : 0;
        dirty[j] = true;
      } else {
        var nr = [it.key, col, it.key.slice(it.key.indexOf('|') + 1), json, v, user.name, now, it.del ? 1 : 0];
        idx[it.key] = values.length; values.push(nr); appended.push(nr);
      }
      acks[it.key] = v;
    }

    // write back
    var nd = Object.keys(dirty).length;
    if (nd > 30) {
      d.getRange(2, 1, values.length - appended.length, 8).setValues(values.slice(0, values.length - appended.length));
    } else {
      for (var k in dirty) d.getRange(Number(k) + 2, 1, 1, 8).setValues([values[k]]);
    }
    if (appended.length) d.getRange(last + 1, 1, appended.length, 8).setValues(appended);
    if (conflicts.length) {
      var c = sheet('Conflicts');
      c.getRange(c.getLastRow() + 1, 1, conflicts.length, 6).setValues(conflicts);
    }
    props.setProperty('lastV', String(lastV));

    // pull
    var recs = [];
    for (var q = 0; q < values.length; q++) {
      var r = values[q];
      var vr = Number(r[4]);
      if (vr <= since) continue;
      if (sup) {
        var cc = String(r[1]);
        if (!SUP_PULL[cc]) continue;
        if (cc === 'deductions' && String(r[7]) !== '1' && String(r[3]).indexOf('"category":"Advance Recovery"') < 0) continue;
      }
      recs.push({key: r[0], json: String(r[3]), version: vr, del: String(r[7]) === '1'});
    }
    recs.sort(function (a, b) { return a.version - b.version; });
    var more = recs.length > PAGE;
    if (more) recs = recs.slice(0, PAGE);
    var newSince = recs.length ? recs[recs.length - 1].version : since;
    if (!more) newSince = Math.max(newSince, lastV);   // everything up to lastV has been considered
    return {ok: true, role: user.role, acks: acks, rejected: rejected, records: recs, since: newSince, more: more, conflicts: conflicts.length};
  } finally {
    lock.releaseLock();
  }
}
