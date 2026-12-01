/**
 * ============================================================================
 * File: SpreadsheetService.gs
 * Fungsi: Akses database Google Spreadsheet (4 sheet terpisah) berbasis ID unik
 *         dan dilindungi LockService untuk mencegah konflik akses bersamaan.
 */

var SHEET_SCHEMAS = {
  KEGIATAN: [
    'ID_Kegiatan', 'Nama_Kegiatan', 'Tanggal_Kegiatan', 'Deskripsi',
    'Jumlah_Foto', 'Folder_ID', 'Created_At', 'Updated_At', 'Created_By'
  ],
  FOTO: [
    'ID_Foto', 'ID_Kegiatan', 'Nama_File', 'Drive_File_ID',
    'Format_File', 'Ukuran_File', 'Urutan_Foto', 'Created_At'
  ],
  ADMIN: [
    'ID_Admin', 'Username', 'Password_Hash', 'Nama_Admin',
    'Role', 'Status_Akun', 'Created_At', 'Last_Login'
  ],
  LOG_AKTIVITAS: [
    'ID_Log', 'ID_Admin', 'Aktivitas', 'Keterangan', 'Timestamp', 'Status'
  ]
};

/**
 * Mengambil objek Spreadsheet utama
 */
function getSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('SPREADSHEET_ID');
  if (ssId) {
    try {
      return SpreadsheetApp.openById(ssId);
    } catch (err) {
      Logger.log('Gagal membuka SPREADSHEET_ID tersimpan: ' + err.message);
    }
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    props.setProperty('SPREADSHEET_ID', active.getId());
    return active;
  }
  var created = SpreadsheetApp.create('DB_DOKUMENTASI_STPM_SANTA_URSULA');
  props.setProperty('SPREADSHEET_ID', created.getId());
  return created;
}

/**
 * Memastikan seluruh 4 sheet dan header kolom tersedia
 */
function ensureSheetsExist() {
  var ss = getSpreadsheet();
  var names = Object.keys(SHEET_SCHEMAS);
  for (var i = 0; i < names.length; i++) {
    var sheetName = names[i];
    var headers = SHEET_SCHEMAS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
  return ss;
}

function getSheetByNameSafe(sheetName) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet && SHEET_SCHEMAS[sheetName]) {
    ensureSheetsExist();
    sheet = ss.getSheetByName(sheetName);
  }
  return sheet;
}

/**
 * Membaca seluruh data sheet sebagai array of objects
 */
function readAllRows(sheetName) {
  var sheet = getSheetByNameSafe(sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0];
  var rows = [];

  for (var r = 1; r < values.length; r++) {
    var rowObj = {};
    var isEmpty = true;
    for (var c = 0; c < headers.length; c++) {
      var key = String(headers[c]).trim();
      var val = values[r][c];
      if (val !== '' && val !== null && val !== undefined) {
        isEmpty = false;
      }
      if (val instanceof Date) {
        if (key === 'Tanggal_Kegiatan') {
          val = Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
        } else {
          val = Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
        }
      }
      rowObj[key] = val;
    }
    if (!isEmpty) {
      rows.push(rowObj);
    }
  }
  return rows;
}

/**
 * Mencari indeks baris (1-based) berdasarkan kolom ID unik
 */
function findRowIndexById(sheet, idColumnIndex1Based, targetId) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  var ids = sheet.getRange(2, idColumnIndex1Based, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(targetId).trim()) {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Menjalankan operasi tulis dengan LockService agar aman dari race condition
 */
function withScriptLock(callback) {
  var lock = LockService.getScriptLock();
  var acquired = lock.tryLock(25000);
  if (!acquired) {
    throw new Error('Server sedang sibuk memproses permintaan lain. Silakan coba beberapa saat lagi.');
  }
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Memperbarui jumlah foto kegiatan berdasarkan data aktual di Sheet FOTO
 */
function syncJumlahFotoKegiatan(idKegiatan) {
  var fotoRows = readAllRows('FOTO').filter(function(f) {
    return String(f.ID_Kegiatan) === String(idKegiatan);
  });
  var count = fotoRows.length;
  var sheet = getSheetByNameSafe('KEGIATAN');
  var rowIdx = findRowIndexById(sheet, 1, idKegiatan);
  if (rowIdx > 1) {
    sheet.getRange(rowIdx, 5).setValue(count);         // Jumlah_Foto
    sheet.getRange(rowIdx, 8).setValue(getNowWita());  // Updated_At
  }
  return count;
}
