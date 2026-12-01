/**
 * ============================================================================
 * File: Download.gs
 * Fungsi: Validasi permintaan download (dengan watermark & tanpa watermark),
 *         validasi password server-side + rate limiting anti brute-force,
 *         penerbitan download_token sementara, serta pengambilan blob WebP bertahap.
 */

/**
 * Inisialisasi sesi download untuk sebuah kegiatan
 * mode: 'watermark' (publik tanpa password) | 'clean' (wajib password valid)
 */
function handleInitDownload(payload) {
  var idKegiatan = String(payload.id_kegiatan || '').trim();
  var mode = String(payload.mode || 'watermark').trim().toLowerCase();
  var password = String(payload.password || '');
  var clientKey = String(payload.client_id || 'public_client').trim();

  if (!idKegiatan) {
    return jsonResponse(false, 'ID kegiatan wajib diisi.', null, 400);
  }
  if (mode !== 'watermark' && mode !== 'clean') {
    return jsonResponse(false, 'Mode download tidak valid.', null, 400);
  }

  // Batasi frekuensi permintaan download umum (anti abuse)
  var reqLimit = checkRateLimit('DL_REQ', clientKey, APP_CONFIG.DOWNLOAD_REQ_LIMIT_PER_MIN);
  if (!reqLimit.allowed) {
    return jsonResponse(false, 'Terlalu banyak permintaan download. Silakan tunggu 1 menit.', null, 429);
  }
  recordFailedAttempt('DL_REQ', clientKey, 60);

  // Jika mode tanpa watermark -> WAJIB validasi password di server + rate limit brute force
  if (mode === 'clean') {
    var pwdLimit = checkRateLimit('DL_PWD', clientKey, APP_CONFIG.DOWNLOAD_MAX_ATTEMPTS);
    if (!pwdLimit.allowed) {
      logAktivitas('PUBLIC', 'DOWNLOAD_CLEAN_BLOCKED', 'Percobaan password download diblokir sementara (' + idKegiatan + ').', 'GAGAL');
      return jsonResponse(false, 'Terlalu banyak percobaan password salah. Silakan coba lagi dalam 15 menit.', {
        locked: true
      }, 429);
    }

    if (!password) {
      return jsonResponse(false, 'Password wajib diisi untuk mengunduh tanpa watermark.', null, 400);
    }

    var props = PropertiesService.getScriptProperties();
    var storedHash = props.getProperty('DOWNLOAD_PASSWORD_HASH');
    if (!storedHash) {
      return jsonResponse(false, 'Password download belum dikonfigurasi oleh administrator.', null, 500);
    }

    if (!verifyPassword(password, storedHash)) {
      var fails = recordFailedAttempt('DL_PWD', clientKey, APP_CONFIG.DOWNLOAD_LOCKOUT_SECONDS);
      var sisa = Math.max(0, APP_CONFIG.DOWNLOAD_MAX_ATTEMPTS - fails);
      logAktivitas('PUBLIC', 'DOWNLOAD_CLEAN_FAIL', 'Password salah untuk kegiatan ' + idKegiatan + ' (percobaan ke-' + fails + ').', 'GAGAL');
      return jsonResponse(false, 'Password salah. Sisa percobaan: ' + sisa + '.', null, 401);
    }

    // Password valid -> reset counter gagal
    resetRateLimit('DL_PWD', clientKey);
    logAktivitas('PUBLIC', 'DOWNLOAD_CLEAN_AUTH', 'Validasi password download tanpa watermark berhasil (' + idKegiatan + ').', 'BERHASIL');
  }

  // Ambil metadata kegiatan & daftar foto
  var detailRes = handlePublicDetail({ id_kegiatan: idKegiatan });
  var detailObj = JSON.parse(detailRes.getContent());
  if (!detailObj.success) {
    return jsonResponse(false, detailObj.message, null, detailObj.status);
  }

  var fotos = detailObj.data.fotos || [];
  if (fotos.length === 0) {
    return jsonResponse(false, 'Belum ada foto dokumentasi pada kegiatan ini.', null, 404);
  }

  // Terbitkan token download sementara yang terikat pada ID_Kegiatan & mode
  var dlToken = createSignedToken({
    type: 'DOWNLOAD_SESSION',
    id_kegiatan: idKegiatan,
    mode: mode
  }, APP_CONFIG.DOWNLOAD_TOKEN_TTL_SECONDS);

  return jsonResponse(true, 'Sesi download siap diproses.', {
    download_token: dlToken.token,
    mode: mode,
    kegiatan: detailObj.data.kegiatan,
    fotos: fotos
  }, 200);
}

/**
 * Mengambil satu file WebP sebagai Base64 (harus menyertakan download_token yang valid)
 * Mencegah bypass langsung URL API untuk download tanpa watermark.
 */
function handleGetPhotoBlob(payload) {
  var downloadToken = String(payload.download_token || '').trim();
  var idFoto = String(payload.id_foto || '').trim();

  if (!downloadToken || !idFoto) {
    return jsonResponse(false, 'Token download dan ID foto wajib diisi.', null, 400);
  }

  var verified = verifySignedToken(downloadToken);
  if (!verified.valid || !verified.payload || verified.payload.type !== 'DOWNLOAD_SESSION') {
    return jsonResponse(false, 'Token download tidak valid atau telah kedaluwarsa.', null, 401);
  }

  var targetKegiatanId = verified.payload.id_kegiatan;
  var fotos = readAllRows('FOTO');
  var matched = null;
  for (var i = 0; i < fotos.length; i++) {
    if (String(fotos[i].ID_Foto) === idFoto && String(fotos[i].ID_Kegiatan) === String(targetKegiatanId)) {
      matched = fotos[i];
      break;
    }
  }

  if (!matched) {
    return jsonResponse(false, 'Foto tidak ditemukan atau tidak termasuk dalam kegiatan yang diotorisasi.', null, 403);
  }

  var fileData = readDriveFileAsBase64(matched.Drive_File_ID);
  return jsonResponse(true, 'Blob foto berhasil diambil.', {
    ID_Foto: matched.ID_Foto,
    Nama_File: matched.Nama_File,
    Urutan_Foto: Number(matched.Urutan_Foto) || 1,
    mimeType: fileData.mimeType,
    base64: fileData.base64,
    mode: verified.payload.mode
  }, 200);
}

/**
 * Mengambil preview foto untuk carousel modal publik (tanpa mengekspos Drive URL)
 */
function handleGetPhotoPreview(params) {
  var idFoto = String(params.id_foto || '').trim();
  if (!idFoto) {
    return jsonResponse(false, 'ID foto wajib diisi.', null, 400);
  }

  var fotos = readAllRows('FOTO');
  var matched = null;
  for (var i = 0; i < fotos.length; i++) {
    if (String(fotos[i].ID_Foto) === idFoto) {
      matched = fotos[i];
      break;
    }
  }
  if (!matched) {
    return jsonResponse(false, 'Foto tidak ditemukan.', null, 404);
  }

  var fileData = readDriveFileAsBase64(matched.Drive_File_ID);
  return jsonResponse(true, 'Preview foto dimuat.', {
    ID_Foto: matched.ID_Foto,
    Nama_File: matched.Nama_File,
    mimeType: fileData.mimeType,
    dataUrl: 'data:' + fileData.mimeType + ';base64,' + fileData.base64
  }, 200);
}
