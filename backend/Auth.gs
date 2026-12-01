/**
 * ============================================================================
 * File: Auth.gs
 * Fungsi: Autentikasi administrator (login, verifikasi token sesi, logout,
 *         ganti password admin, dan pembaruan password download tanpa watermark).
 */

/**
 * Login administrator dengan rate limiting & verifikasi password hash
 */
function handleLogin(payload) {
  var username = String(payload.username || '').trim().toLowerCase();
  var password = String(payload.password || '');

  if (!username || !password) {
    return jsonResponse(false, 'Username/email dan password wajib diisi.', null, 400);
  }

  // Cek rate limit brute-force
  var rl = checkRateLimit('LOGIN', username, APP_CONFIG.LOGIN_MAX_ATTEMPTS);
  if (!rl.allowed) {
    logAktivitas(username, 'LOGIN_BLOCKED', 'Akun terkunci sementara karena terlalu banyak percobaan gagal.', 'GAGAL');
    return jsonResponse(false, 'Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.', {
      locked: true
    }, 429);
  }

  var admins = readAllRows('ADMIN');
  var matched = null;
  for (var i = 0; i < admins.length; i++) {
    if (String(admins[i].Username || '').trim().toLowerCase() === username) {
      matched = admins[i];
      break;
    }
  }

  if (!matched || String(matched.Status_Akun || '').toUpperCase() !== 'AKTIF') {
    recordFailedAttempt('LOGIN', username, APP_CONFIG.LOGIN_LOCKOUT_SECONDS);
    logAktivitas(username, 'LOGIN', 'Percobaan login gagal (akun tidak ditemukan atau nonaktif).', 'GAGAL');
    return jsonResponse(false, 'Username atau password salah.', null, 401);
  }

  if (!verifyPassword(password, matched.Password_Hash)) {
    var failCount = recordFailedAttempt('LOGIN', username, APP_CONFIG.LOGIN_LOCKOUT_SECONDS);
    var sisa = Math.max(0, APP_CONFIG.LOGIN_MAX_ATTEMPTS - failCount);
    logAktivitas(matched.ID_Admin, 'LOGIN', 'Password salah (percobaan ke-' + failCount + ').', 'GAGAL');
    return jsonResponse(false, 'Username atau password salah. Sisa percobaan: ' + sisa + '.', null, 401);
  }

  // Login berhasil -> reset rate limit & perbarui Last_Login
  resetRateLimit('LOGIN', username);

  withScriptLock(function() {
    var adminSheet = getSheetByNameSafe('ADMIN');
    var rowIdx = findRowIndexById(adminSheet, 1, matched.ID_Admin);
    if (rowIdx > 1) {
      adminSheet.getRange(rowIdx, 8).setValue(getNowWita()); // Last_Login
    }
  });

  var tokenObj = createSignedToken({
    type: 'ADMIN_SESSION',
    id_admin: matched.ID_Admin,
    username: matched.Username,
    nama_admin: matched.Nama_Admin,
    role: matched.Role
  }, APP_CONFIG.SESSION_TTL_SECONDS);

  logAktivitas(matched.ID_Admin, 'LOGIN', 'Administrator berhasil login.', 'BERHASIL');

  return jsonResponse(true, 'Login berhasil.', {
    token: tokenObj.token,
    expiresAt: tokenObj.expiresAt,
    admin: {
      id_admin: matched.ID_Admin,
      username: matched.Username,
      nama_admin: matched.Nama_Admin,
      role: matched.Role
    }
  }, 200);
}

/**
 * Logout administrator (mencabut token aktif)
 */
function handleLogout(token) {
  var check = verifySignedToken(token);
  if (check.valid && check.payload && check.payload.id_admin) {
    revokeSignedToken(token);
    logAktivitas(check.payload.id_admin, 'LOGOUT', 'Administrator logout dari sistem.', 'BERHASIL');
  }
  return jsonResponse(true, 'Logout berhasil.', null, 200);
}

/**
 * Verifikasi status sesi admin dari frontend
 */
function handleVerifySession(token) {
  var check = requireAuth(token);
  if (!check.ok) {
    return jsonResponse(false, check.message, { authenticated: false }, 401);
  }
  return jsonResponse(true, 'Sesi valid.', {
    authenticated: true,
    admin: check.admin
  }, 200);
}

/**
 * Middleware internal validasi autentikasi untuk seluruh endpoint CRUD
 */
function requireAuth(token) {
  var verified = verifySignedToken(token);
  if (!verified.valid) {
    return { ok: false, message: verified.reason || 'Autentikasi diperlukan.' };
  }
  var p = verified.payload;
  if (!p || p.type !== 'ADMIN_SESSION' || !p.id_admin) {
    return { ok: false, message: 'Token bukan sesi administrator yang sah.' };
  }
  return {
    ok: true,
    admin: {
      id_admin: p.id_admin,
      username: p.username,
      nama_admin: p.nama_admin,
      role: p.role
    }
  };
}

/**
 * Ubah password akun administrator yang sedang login
 */
function handleChangePassword(payload, currentAdmin) {
  var oldPass = String(payload.old_password || '');
  var newPass = String(payload.new_password || '');

  if (!oldPass || newPass.length < 8) {
    return jsonResponse(false, 'Password lama wajib diisi dan password baru minimal 8 karakter.', null, 400);
  }

  return withScriptLock(function() {
    var admins = readAllRows('ADMIN');
    var target = null;
    for (var i = 0; i < admins.length; i++) {
      if (String(admins[i].ID_Admin) === String(currentAdmin.id_admin)) {
        target = admins[i];
        break;
      }
    }
    if (!target || !verifyPassword(oldPass, target.Password_Hash)) {
      return jsonResponse(false, 'Password lama tidak sesuai.', null, 400);
    }

    var sheet = getSheetByNameSafe('ADMIN');
    var rowIdx = findRowIndexById(sheet, 1, currentAdmin.id_admin);
    if (rowIdx <= 1) {
      return jsonResponse(false, 'Data administrator tidak ditemukan.', null, 404);
    }

    sheet.getRange(rowIdx, 3).setValue(hashPassword(newPass));
    logAktivitas(currentAdmin.id_admin, 'CHANGE_PASSWORD', 'Administrator mengubah password akun.', 'BERHASIL');
    return jsonResponse(true, 'Password administrator berhasil diperbarui.', null, 200);
  });
}

/**
 * Ubah password download tanpa watermark dari Dashboard Admin
 */
function handleUpdateDownloadPassword(payload, currentAdmin) {
  var newPass = String(payload.new_download_password || '');
  if (newPass.length < 6) {
    return jsonResponse(false, 'Password download tanpa watermark minimal 6 karakter.', null, 400);
  }
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DOWNLOAD_PASSWORD_HASH', hashPassword(newPass));
  logAktivitas(currentAdmin.id_admin, 'UPDATE_DOWNLOAD_PASSWORD', 'Password download tanpa watermark diperbarui.', 'BERHASIL');
  return jsonResponse(true, 'Password download tanpa watermark berhasil diperbarui.', null, 200);
}
