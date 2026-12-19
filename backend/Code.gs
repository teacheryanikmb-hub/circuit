/**
 * CIRCUIT backend · CSC 1314 · Kolej MARA Banting × UTP
 * Developed by Digitalization in Teaching & Learning Unit
 *
 * Google Apps Script, container-bound to the CIRCUIT Google Sheet.
 * Pasang: lihat PANDUAN-PEMASANGAN.md. Jalankan setup() sekali selepas paste.
 *
 * Aliran log masuk:
 *  1. Kali pertama: emel KMB + College ID (pelajar) / no. gaji (pensyarah) -> kod 6 digit dihantar ke emel
 *     -> pengguna masukkan kod dan tetapkan kata laluan sendiri.
 *  2. Kali seterusnya: emel + kata laluan.
 * Kata laluan tidak pernah sampai ke server dalam bentuk asal (pelayar hantar "proof" PBKDF2),
 * dan server simpan hash proof itu sahaja.
 */

const CFG = {
  VERSION: 2,
  DOMAINS: ['@banting.km.edu.my', '@mara.gov.my'],
  OTP_MINUTES: 10,
  OTP_TRIES: 5,
  OTP_PER_HOUR: 3,
  LOGIN_TRIES: 5,
  LOCK_MINUTES: 15,
  SESSION_SECONDS: 21600,   // 6 jam (had CacheService); dilanjutkan setiap kali digunakan
  MAX_WORK_CHARS: 45000,    // had sel Google Sheets ialah 50,000 aksara
  MISSIONS: 7,
  MAIL_NAME: 'CIRCUIT · Kolej MARA Banting'
};

const TABS = {
  Students:  ['Email', 'Name', 'Group', 'CollegeID'],
  Lecturers: ['Email', 'Name', 'StaffNo'],
  Links:     ['Group', 'Week', 'Key', 'URL'],
  Accounts:  ['Email', 'Role', 'Salt', 'Hash', 'ActivatedAt'],
  Work:      ['Email', 'Rev', 'SaveId', 'UpdatedAt', 'Checks', 'Visits', 'Orders', 'Drafts', 'Passed', 'Last', 'WorkJSON'],
  Log:       ['Time', 'Action', 'Email', 'Result']
};

const KNOWN_ERRORS = ['setup', 'login', 'quota', 'busy', 'expired', 'size', 'conflict', 'server', 'mail'];

/* ------------------------------------------------------------------ */
/* Titik masuk                                                          */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, service: 'CIRCUIT', version: CFG.VERSION });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = route_(req);
  } catch (err) {
    const code = String((err && err.message) || 'server');
    if (KNOWN_ERRORS.indexOf(code) >= 0) {
      out = { error: code };
    } else {
      out = { error: 'server' };
      log_('error', '', code.slice(0, 200));
    }
  }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  switch (req.action) {
    case 'config':    return { version: CFG.VERSION };
    case 'request':   return requestCode_(req);
    case 'activate':  return activate_(req);
    case 'login':     return login_(req);
    case 'load':      return load_(req);
    case 'save':      return save_(req);
    case 'dashboard': return dashboard_(req);
    case 'logout':    return logout_(req);
    default:          throw new Error('server');
  }
}

/* ------------------------------------------------------------------ */
/* Pengesahan                                                           */
/* ------------------------------------------------------------------ */

function requestCode_(req) {
  const email = normEmail_(req.email);
  const id = normId_(req.first);
  assertDomain_(email);
  assertNotLocked_(email);

  const p = person_(email);
  if (!p || !id || normId_(p.secret) !== id) {
    countFail_(email);
    log_('request', email, 'ditolak: emel/ID tidak sepadan');
    throw new Error('login');
  }
  if (!throttle_('otpreq:' + email, CFG.OTP_PER_HOUR, 3600)) {
    log_('request', email, 'terlalu banyak permintaan kod');
    throw new Error('quota');
  }
  if (MailApp.getRemainingDailyQuota() < 1) {
    log_('request', email, 'kuota emel harian habis');
    throw new Error('quota');
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  CacheService.getScriptCache().put('otp:' + email,
    JSON.stringify({ h: hash_(otp + '|' + email), t: 0 }), CFG.OTP_MINUTES * 60);

  try {
    MailApp.sendEmail({
      to: email,
      subject: 'Kod pengesahan CIRCUIT: ' + otp,
      body: 'Kod pengesahan CIRCUIT anda ialah ' + otp + '\n\n' +
            'Kod ini sah selama ' + CFG.OTP_MINUTES + ' minit. Jangan kongsi kod ini dengan sesiapa.\n' +
            'Jika anda tidak membuat permintaan ini, abaikan emel ini.\n\n' +
            'Your CIRCUIT verification code is ' + otp + '. It is valid for ' + CFG.OTP_MINUTES + ' minutes.\n\n' +
            'Kolej MARA Banting · CSC 1314',
      name: CFG.MAIL_NAME,
      noReply: true
    });
  } catch (err) {
    CacheService.getScriptCache().remove('otp:' + email);
    log_('request', email, 'GAGAL hantar emel: ' + String(err.message).slice(0, 160));
    throw new Error('mail');
  }
  log_('request', email, 'kod dihantar');
  return { ok: true };
}

function activate_(req) {
  const email = normEmail_(req.email);
  const id = normId_(req.first);
  const proof = cleanProof_(req.proof);
  assertDomain_(email);
  assertNotLocked_(email);

  const p = person_(email);
  if (!p || !id || normId_(p.secret) !== id) { countFail_(email); throw new Error('login'); }

  const cache = CacheService.getScriptCache();
  const raw = cache.get('otp:' + email);
  const rec = raw ? JSON.parse(raw) : null;
  if (!rec) { countFail_(email); throw new Error('login'); }
  if (rec.t >= CFG.OTP_TRIES) { cache.remove('otp:' + email); countFail_(email); throw new Error('login'); }
  if (rec.h !== hash_(String(req.otp || '').trim() + '|' + email)) {
    rec.t++;
    cache.put('otp:' + email, JSON.stringify(rec), CFG.OTP_MINUTES * 60);
    countFail_(email);
    log_('activate', email, 'kod salah');
    throw new Error('login');
  }
  cache.remove('otp:' + email);

  withLock_(function () { setPassword_(p, proof); });
  clearFails_(email);
  log_('activate', email, 'akaun diaktifkan');
  return payload_(p, newSession_(email));
}

function login_(req) {
  const email = normEmail_(req.email);
  const proof = cleanProof_(req.proof);
  assertDomain_(email);
  assertNotLocked_(email);

  const p = person_(email);
  const acc = p ? account_(email) : null;
  if (!p || !acc || acc.hash !== passHash_(proof, acc.salt)) {
    countFail_(email);
    log_('login', email, 'gagal');
    throw new Error('login');
  }
  clearFails_(email);
  return payload_(p, newSession_(email));
}

function load_(req) {
  const s = session_(req.token);
  return payload_(s.person, req.token);
}

function logout_(req) {
  if (req.token) CacheService.getScriptCache().remove('sid:' + req.token);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Simpan kerja pelajar                                                 */
/* ------------------------------------------------------------------ */

function save_(req) {
  const s = session_(req.token);
  if (s.person.role !== 'student') throw new Error('login');
  const work = req.work;
  if (!work || typeof work !== 'object' || Array.isArray(work)) throw new Error('server');
  const text = JSON.stringify(work);
  if (text.length > CFG.MAX_WORK_CHARS) throw new Error('size');
  const sent = Number(req.rev);
  if (!isFinite(sent) || sent < 0) throw new Error('server');
  const saveId = String(req.saveId || '').slice(0, 60);

  return withLock_(function () {
    const sh = sheet_('Work');
    const row = findRow_(sh, 1, s.person.email);
    const cur = row ? Number(sh.getRange(row, 2).getValue()) || 0 : 0;
    const lastId = row ? String(sh.getRange(row, 3).getValue()) : '';

    if (row && lastId && lastId === saveId && cur === sent + 1) return { rev: cur };  // ulangan permintaan yang sama
    if (cur !== sent) throw new Error('conflict');

    const sm = summarize_(work);
    const values = [[
      s.person.email, cur + 1, saveId, new Date().toISOString(),
      sm.passed.length, sm.visits, sm.orders, sm.drafts, sm.passed.join(','), sm.last, text
    ]];
    if (row) sh.getRange(row, 1, 1, values[0].length).setValues(values);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, values[0].length).setValues(values);
    return { rev: cur + 1 };
  });
}

function summarize_(w) {
  const passed = [];
  let visits = 0, orders = 0, drafts = 0;
  for (let i = 0; i < CFG.MISSIONS; i++) {
    if (w['q' + i]) passed.push(i);
    if (w['visit' + i]) visits++;
    if (w['a' + i]) orders++;
    if (String(w['draft' + i] || '').trim()) drafts++;
  }
  return { passed: passed, visits: visits, orders: orders, drafts: drafts, last: String(w.last || '').slice(0, 40) };
}

/* ------------------------------------------------------------------ */
/* Papan pemuka pensyarah                                               */
/* ------------------------------------------------------------------ */

function dashboard_(req) {
  const s = session_(req.token);
  if (s.person.role !== 'lecturer') throw new Error('login');

  const students = table_('Students');
  const wsh = sheet_('Work');
  const n = Math.max(0, wsh.getLastRow() - 1);
  const wrows = n ? wsh.getRange(2, 1, n, 10).getValues() : [];
  const byEmail = {};
  wrows.forEach(function (r) { byEmail[normEmail_(r[0])] = r; });

  const rows = students.map(function (st) {
    const r = byEmail[normEmail_(st.Email)];
    return {
      name: String(st.Name),
      group: normGroup_(st.Group),
      saved: r ? String(r[3] || '') : '',
      checks: r ? Number(r[4]) || 0 : 0,
      visits: r ? Number(r[5]) || 0 : 0,
      orders: r ? Number(r[6]) || 0 : 0,
      drafts: r ? Number(r[7]) || 0 : 0,
      passed: r ? String(r[8]).split(',').filter(function (x) { return x !== ''; }).map(Number) : [],
      last: r ? String(r[9] || '') : ''
    };
  }).filter(function (r) { return r.name; });
  rows.sort(function (a, b) { return a.group.localeCompare(b.group) || a.name.localeCompare(b.name); });
  return { rows: rows };
}

/* ------------------------------------------------------------------ */
/* Muatan yang dihantar ke pelayar selepas log masuk                    */
/* ------------------------------------------------------------------ */

function payload_(p, token) {
  let rev = 0, work = {};
  if (p.role === 'student') {
    const sh = sheet_('Work');
    const row = findRow_(sh, 1, p.email);
    if (row) {
      rev = Number(sh.getRange(row, 2).getValue()) || 0;
      try { work = JSON.parse(String(sh.getRange(row, 11).getValue() || '{}')) || {}; } catch (e) { work = {}; }
    }
  }
  return {
    account: p.email,
    role: p.role,
    name: p.name,
    group: p.group,
    rev: rev,
    work: work,
    links: links_(),
    token: token
  };
}

/** Links: { A: [umum, minggu1, ... minggu15], B: [...] } — index 0 = pautan umum kelas. */
function links_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('links');
  if (hit) return JSON.parse(hit);
  const out = { A: [{}], B: [{}] };
  table_('Links').forEach(function (r) {
    const g = normGroup_(r.Group);
    const w = Math.max(0, Math.min(15, Number(r.Week) || 0));
    const key = String(r.Key || '').trim().toLowerCase();
    const url = String(r.URL || '').trim();
    if (!out[g] || !key || !/^https:\/\//i.test(url)) return;
    while (out[g].length <= w) out[g].push({});
    out[g][w][key] = url;
  });
  cache.put('links', JSON.stringify(out), 300);
  return out;
}

/* ------------------------------------------------------------------ */
/* Sesi, kata laluan, had percubaan                                     */
/* ------------------------------------------------------------------ */

function newSession_(email) {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('sid:' + token, email, CFG.SESSION_SECONDS);
  return token;
}

function session_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('expired');
  const cache = CacheService.getScriptCache();
  const email = cache.get('sid:' + token);
  if (!email) throw new Error('expired');
  const p = person_(email);
  if (!p) throw new Error('expired');
  cache.put('sid:' + token, email, CFG.SESSION_SECONDS);   // lanjutkan sesi
  return { email: email, person: p };
}

function cleanProof_(proof) {
  proof = String(proof || '');
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(proof)) throw new Error('login');
  return proof;
}

function setPassword_(p, proof) {
  const sh = sheet_('Accounts');
  const salt = Utilities.getUuid();
  const values = [[p.email, p.role, salt, passHash_(proof, salt), new Date().toISOString()]];
  const row = findRow_(sh, 1, p.email);
  if (row) sh.getRange(row, 1, 1, 5).setValues(values);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues(values);
}

function account_(email) {
  const sh = sheet_('Accounts');
  const row = findRow_(sh, 1, email);
  if (!row) return null;
  const v = sh.getRange(row, 1, 1, 5).getValues()[0];
  return { salt: String(v[2]), hash: String(v[3]) };
}

function pepper_() {
  const props = PropertiesService.getScriptProperties();
  let v = props.getProperty('PEPPER');
  if (!v) throw new Error('setup');
  return v;
}

function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s + '|' + pepper_()));
}

function passHash_(proof, salt) {
  return hash_('pw|' + salt + '|' + proof);
}

function countFail_(email) {
  const cache = CacheService.getScriptCache();
  const k = 'fail:' + email;
  const n = (Number(cache.get(k)) || 0) + 1;
  cache.put(k, String(n), CFG.LOCK_MINUTES * 60);
}
function clearFails_(email) { CacheService.getScriptCache().remove('fail:' + email); }
function assertNotLocked_(email) {
  if ((Number(CacheService.getScriptCache().get('fail:' + email)) || 0) >= CFG.LOGIN_TRIES) throw new Error('login');
}

/** Benarkan paling banyak `max` kali dalam `seconds`; pulangkan false jika melebihi. */
function throttle_(key, max, seconds) {
  const cache = CacheService.getScriptCache();
  const n = (Number(cache.get(key)) || 0) + 1;
  if (n > max) return false;
  cache.put(key, String(n), seconds);
  return true;
}

/* ------------------------------------------------------------------ */
/* Helper lembaran                                                      */
/* ------------------------------------------------------------------ */

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('setup');
  return sh;
}

/** Baca satu tab sebagai senarai objek (baris 1 = pengepala). */
function table_(name) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const head = TABS[name];
  return sh.getRange(2, 1, last - 1, head.length).getValues().map(function (r) {
    const o = {};
    head.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

function findRow_(sh, col, value) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, col, last - 1, 1).getValues();
  const target = normEmail_(value);
  for (let i = 0; i < vals.length; i++) if (normEmail_(vals[i][0]) === target) return i + 2;
  return 0;
}

function person_(email) {
  email = normEmail_(email);
  let r = table_('Students').filter(function (x) { return normEmail_(x.Email) === email; })[0];
  if (r) return { email: email, role: 'student', name: String(r.Name).trim(), group: normGroup_(r.Group), secret: r.CollegeID };
  r = table_('Lecturers').filter(function (x) { return normEmail_(x.Email) === email; })[0];
  if (r) return { email: email, role: 'lecturer', name: String(r.Name).trim(), group: 'A', secret: r.StaffNo };
  return null;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('busy');
  try { return fn(); } finally { lock.releaseLock(); }
}

function normEmail_(s) { return String(s || '').trim().toLowerCase(); }
function normId_(s) { return String(s || '').trim().toUpperCase().replace(/\s+/g, ''); }
function normGroup_(s) { return String(s || '').trim().toUpperCase() === 'B' ? 'B' : 'A'; }

function assertDomain_(email) {
  const ok = CFG.DOMAINS.some(function (d) { return email.length > d.length && email.slice(-d.length) === d; });
  if (!ok) throw new Error('login');
}

function log_(action, email, result) {
  try {
    const sh = sheet_('Log');
    const masked = email ? email.replace(/^(.{2}).*(@.*)$/, '$1***$2') : '';
    sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss'), action, masked, result]);
    if (sh.getLastRow() > 1500) sh.deleteRows(2, 500);
  } catch (e) { /* log tidak boleh menjatuhkan permintaan */ }
}

/* ------------------------------------------------------------------ */
/* Pemasangan dan alat pentadbir (jalankan dari editor / menu Sheet)    */
/* ------------------------------------------------------------------ */

/** JALANKAN SEKALI: cipta tab, pengepala, format teks, kunci rahsia. Minta kebenaran emel. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const head = TABS[name];
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#1b3b6f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  // ID dan no. gaji MESTI teks supaya angka sifar di depan tidak hilang
  ss.getSheetByName('Students').getRange('D:D').setNumberFormat('@');
  ss.getSheetByName('Lecturers').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Work').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Work').getRange('I:J').setNumberFormat('@');
  ['Accounts', 'Work'].forEach(function (n) { ss.getSheetByName(n).setTabColor('#999999'); });

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', Utilities.getUuid() + Utilities.getUuid());

  const quota = MailApp.getRemainingDailyQuota();   // baris ini juga memicu kebenaran emel
  SpreadsheetApp.getUi().alert('CIRCUIT sedia.\n\nKuota emel hari ini: ' + quota +
    '\n\nSeterusnya: isi tab Students, Lecturers dan Links, kemudian Deploy sebagai Web app.');
}

/** Hantar emel ujian kepada pemilik skrip supaya boleh sahkan emel tidak masuk junk. */
function testEmail() {
  const me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: me, subject: 'Ujian emel CIRCUIT', body: 'Jika anda menerima emel ini, penghantaran kod CIRCUIT berfungsi.', name: CFG.MAIL_NAME });
  SpreadsheetApp.getUi().alert('Emel ujian dihantar ke ' + me + '. Semak Inbox dan Junk.\nKuota baki: ' + MailApp.getRemainingDailyQuota());
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('CIRCUIT')
    .addItem('Reset kata laluan (baris dipilih)', 'resetSelected')
    .addItem('Hantar emel ujian', 'testEmail')
    .addToUi();
}

/** Pilih satu baris pelajar/pensyarah, kemudian menu CIRCUIT > Reset. Kerja tersimpan kekal. */
function resetSelected() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (['Students', 'Lecturers'].indexOf(sh.getName()) < 0) return ui.alert('Pilih satu baris dalam tab Students atau Lecturers dahulu.');
  const row = sh.getActiveRange().getRow();
  if (row < 2) return ui.alert('Pilih baris pengguna, bukan pengepala.');
  const email = normEmail_(sh.getRange(row, 1).getValue());
  const acc = findRow_(sheet_('Accounts'), 1, email);
  if (!acc) return ui.alert(email + ' belum mengaktifkan akaun.');
  sheet_('Accounts').deleteRow(acc);
  CacheService.getScriptCache().remove('fail:' + email);
  ui.alert('Kata laluan ' + email + ' telah direset. Pengguna boleh log masuk semula melalui "First time? Activate account". Kerja tersimpan kekal.');
}
