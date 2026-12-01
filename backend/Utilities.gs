/**
 * ============================================================================
 * File: Utilities.gs
 * Fungsi: Helper umum (ID unik, format tanggal WITA, nama bulan, slug, JSON response, logging)
 */

var NAMA_BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

/**
 * Menghasilkan respons JSON standar untuk Web App GAS
 */
function jsonResponse(success, message, data, statusCode) {
  var payload = {
    success: Boolean(success),
    status: statusCode || (success ? 200 : 400),
    message: message || '',
    data: data !== undefined ? data : null,
    timestamp: getNowWita()
  };
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Parsing body POST dari e.postData.contents
 */
function parsePostBody(e) {
  if (!e || !e.postData || !e.postData.contents) {
    return null;
  }
  try {
    return JSON.parse(e.postData.contents);
  } catch (err) {
    return null;
  }
}

/**
 * Membuat ID unik berbasis prefix + timestamp + random hex
 * Contoh: KEG-20261201-A3F9B2C1
 */
function generateId(prefix) {
  var datePart = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyyMMdd');
  var randPart = Utilities.getUuid().replace(/-/g, '').substring(0, 8).toUpperCase();
  return String(prefix || 'ID').toUpperCase() + '-' + datePart + '-' + randPart;
}

/**
 * Waktu sekarang dalam format ISO-like WITA (Asia/Makassar)
 */
function getNowWita() {
  return Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

/**
 * Format tanggal kegiatan menjadi YYYY-MM-DD yang valid
 */
function normalizeDateString(dateVal) {
  if (!dateVal) return '';
  if (dateVal instanceof Date) {
    return Utilities.formatDate(dateVal, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(dateVal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s;
  }
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  return '';
}

/**
 * Mengambil nama folder bulan: "01_Januari", "02_Februari", dst.
 */
function getMonthFolderName(monthIndex1Based) {
  var m = parseInt(monthIndex1Based, 10);
  if (isNaN(m) || m < 1 || m > 12) m = 1;
  var pad = (m < 10 ? '0' : '') + m;
  return pad + '_' + NAMA_BULAN_ID[m - 1];
}

/**
 * Membuat slug aman untuk nama folder/file
 */
function slugifyName(text, maxLen) {
  var limit = maxLen || 60;
  var clean = String(text || 'kegiatan')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  if (!clean) clean = 'kegiatan';
  return clean.substring(0, limit);
}

/**
 * Menghapus tag HTML untuk membuat cuplikan teks polos
 */
function stripHtmlTags(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pencatatan aktivitas ke Sheet LOG_AKTIVITAS
 */
function logAktivitas(idAdmin, aktivitas, keterangan, status) {
  try {
    var sheet = getSheetByNameSafe('LOG_AKTIVITAS');
    if (!sheet) return;
    sheet.appendRow([
      generateId('LOG'),
      String(idAdmin || 'SYSTEM'),
      String(aktivitas || ''),
      String(keterangan || '').substring(0, 500),
      getNowWita(),
      String(status || 'BERHASIL')
    ]);
  } catch (err) {
    Logger.log('Gagal mencatat log aktivitas: ' + err.message);
  }
}
