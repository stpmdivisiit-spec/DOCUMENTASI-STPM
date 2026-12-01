/**
 * ============================================================================
 * SISTEM INFORMASI REKAPITULASI DAN DOKUMENTASI KEGIATAN
 * STPM SANTA URSULA ENDE
 * ============================================================================
 * File: Code.gs
 * Fungsi: Entry point Google Apps Script Web App (doGet & doPost),
 *         router API, serta fungsi inisialisasi awal sistem.
 */

var APP_CONFIG = {
  TIMEZONE: 'Asia/Makassar',
  ROOT_FOLDER_NAME: 'DOCUMENTASI_STPM',
  MAX_PHOTOS_PER_ACTIVITY: 20,
  SESSION_TTL_SECONDS: 14400,       // 4 jam
  DOWNLOAD_TOKEN_TTL_SECONDS: 1800, // 30 menit
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_LOCKOUT_SECONDS: 900,       // 15 menit
  DOWNLOAD_MAX_ATTEMPTS: 5,
  DOWNLOAD_LOCKOUT_SECONDS: 900,    // 15 menit
  DOWNLOAD_REQ_LIMIT_PER_MIN: 60,
  MAX_SINGLE_PHOTO_BYTES: 8 * 1024 * 1024 // 8 MB batas aman payload WebP
};

/**
 * Handler HTTP GET - untuk health check dan pembacaan endpoint publik ringan
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'health').trim();

    switch (action) {
      case 'health':
        return jsonResponse(true, 'API Dokumentasi Kegiatan STPM Santa Ursula Ende aktif.', {
          version: '1.0.0',
          timestamp: getNowWita(),
          timezone: APP_CONFIG.TIMEZONE
        });

      case 'public_list':
        return handlePublicList(params);

      case 'public_detail':
        return handlePublicDetail(params);

      case 'public_stats':
        return handlePublicStats();

      case 'get_photo_preview':
        return handleGetPhotoPreview(params);

      default:
        return jsonResponse(false, 'Endpoint GET tidak dikenali: ' + action, null, 404);
    }
  } catch (err) {
    return jsonResponse(false, 'Terjadi kesalahan server: ' + err.message, null, 500);
  }
}

/**
 * Handler HTTP POST - utama untuk semua operasi API (menghindari CORS preflight via text/plain)
 */
function doPost(e) {
  try {
    var payload = parsePostBody(e);
    if (!payload || typeof payload !== 'object') {
      return jsonResponse(false, 'Payload JSON tidak valid.', null, 400);
    }

    var action = String(payload.action || '').trim();
    if (!action) {
      return jsonResponse(false, 'Parameter action wajib diisi.', null, 400);
    }

    // --- Endpoint Publik ---
    switch (action) {
      case 'public_list':
        return handlePublicList(payload);

      case 'public_detail':
        return handlePublicDetail(payload);

      case 'public_stats':
        return handlePublicStats();

      case 'get_photo_preview':
        return handleGetPhotoPreview(payload);

      case 'init_download':
        return handleInitDownload(payload);

      case 'get_photo_blob':
        return handleGetPhotoBlob(payload);

      case 'login':
        return handleLogin(payload);

      case 'logout':
        return handleLogout(payload.token);

      case 'verify_session':
        return handleVerifySession(payload.token);
    }

    // --- Endpoint Terproteksi (Wajib Autentikasi Admin) ---
    var authCheck = requireAuth(payload.token);
    if (!authCheck.ok) {
      return jsonResponse(false, authCheck.message, { code: 'UNAUTHORIZED' }, 401);
    }
    var currentAdmin = authCheck.admin;

    switch (action) {
      case 'admin_dashboard':
        return handleAdminDashboard(currentAdmin);

      case 'admin_list':
        return handleAdminList(payload, currentAdmin);

      case 'create_kegiatan':
        return handleCreateKegiatan(payload, currentAdmin);

      case 'update_kegiatan':
        return handleUpdateKegiatan(payload, currentAdmin);

      case 'delete_kegiatan':
        return handleDeleteKegiatan(payload, currentAdmin);

      case 'upload_foto':
        return handleUploadFoto(payload, currentAdmin);

      case 'delete_foto':
        return handleDeleteFoto(payload, currentAdmin);

      case 'change_password':
        return handleChangePassword(payload, currentAdmin);

      case 'update_download_password':
        return handleUpdateDownloadPassword(payload, currentAdmin);

      default:
        return jsonResponse(false, 'Action POST tidak dikenali: ' + action, null, 404);
    }
  } catch (err) {
    return jsonResponse(false, 'Kesalahan internal server: ' + err.message, null, 500);
  }
}

/**
 * ============================================================================
 * FUNGSI SETUP AWAL (JALANKAN SEKALI DARI EDITOR GOOGLE APPS SCRIPT)
 * ============================================================================
 * Membuat struktur 4 sheet (KEGIATAN, FOTO, ADMIN, LOG_AKTIVITAS),
 * membuat folder root DOCUMENTASI_STPM di Google Drive,
 * menghasilkan secret HMAC, membuat akun admin awal, dan mengatur password download.
 */
function setupSistem() {
  var props = PropertiesService.getScriptProperties();

  // 1. Buat HMAC secret acak jika belum ada
  if (!props.getProperty('HMAC_SECRET')) {
    var secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('HMAC_SECRET', secret);
  }

  // 2. Pastikan Spreadsheet & 4 Sheet tersedia
  var ss = ensureSheetsExist();
  props.setProperty('SPREADSHEET_ID', ss.getId());

  // 3. Pastikan Folder Root Drive tersedia (bersifat privat)
  var rootFolder = getOrCreateRootFolder();
  props.setProperty('ROOT_FOLDER_ID', rootFolder.getId());

  // 4. Buat akun admin default jika Sheet ADMIN masih kosong
  var adminSheet = ss.getSheetByName('ADMIN');
  if (adminSheet.getLastRow() <= 1) {
    var defaultAdminUser = 'admin@stpmsantaursula.ac.id';
    var defaultAdminPass = 'AdminSTPM#2026';
    var hashedAdminPass = hashPassword(defaultAdminPass);
    var adminId = generateId('ADM');
    var now = getNowWita();

    adminSheet.appendRow([
      adminId,
      defaultAdminUser,
      hashedAdminPass,
      'Administrator STPM Santa Ursula',
      'SUPERADMIN',
      'AKTIF',
      now,
      ''
    ]);
    Logger.log('Admin awal dibuat -> Username: ' + defaultAdminUser + ' | Password: ' + defaultAdminPass);
    Logger.log('PENTING: Segera ganti password default setelah login pertama!');
  }

  // 5. Atur password download tanpa watermark default jika belum diset
  if (!props.getProperty('DOWNLOAD_PASSWORD_HASH')) {
    var defaultDownloadPass = 'STPM@Dokumentasi2026';
    props.setProperty('DOWNLOAD_PASSWORD_HASH', hashPassword(defaultDownloadPass));
    Logger.log('Password download tanpa watermark default: ' + defaultDownloadPass);
    Logger.log('PENTING: Segera ubah melalui menu Pengaturan atau fungsi setPasswordDownload().');
  }

  logAktivitas('SYSTEM', 'SETUP_SISTEM', 'Inisialisasi awal sistem berhasil dijalankan.', 'BERHASIL');
  Logger.log('=== SETUP SISTEM SELESAI ===');
  Logger.log('Spreadsheet ID: ' + ss.getId());
  Logger.log('Root Folder ID: ' + rootFolder.getId());
}

/**
 * Helper manual dari Apps Script Editor untuk mengganti password download tanpa watermark
 */
function setPasswordDownload(newPlainPassword) {
  if (!newPlainPassword || String(newPlainPassword).length < 6) {
    throw new Error('Password download minimal 6 karakter.');
  }
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DOWNLOAD_PASSWORD_HASH', hashPassword(String(newPlainPassword)));
  logAktivitas('SYSTEM', 'UPDATE_DOWNLOAD_PASSWORD', 'Password download tanpa watermark diperbarui via editor.', 'BERHASIL');
  Logger.log('Password download tanpa watermark berhasil diperbarui.');
}
