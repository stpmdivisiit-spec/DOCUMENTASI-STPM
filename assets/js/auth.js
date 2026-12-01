/**
 * ============================================================================
 * File: assets/js/auth.js
 * Fungsi: Autentikasi Administrator (login, logout, verifikasi sesi dengan GAS,
 *         proteksi halaman admin, toggle tampilkan/sembunyikan password).
 */

window.STPMAuth = (function () {
  'use strict';

  function getKeys() {
    return window.STPM_CONFIG.STORAGE_KEYS;
  }

  function saveSession(token, expiresAt, admin) {
    var k = getKeys();
    sessionStorage.setItem(k.AUTH_TOKEN, token);
    sessionStorage.setItem(k.AUTH_EXPIRES, String(expiresAt || ''));
    sessionStorage.setItem(k.AUTH_ADMIN, JSON.stringify(admin || {}));
  }

  function clearSession() {
    var k = getKeys();
    sessionStorage.removeItem(k.AUTH_TOKEN);
    sessionStorage.removeItem(k.AUTH_EXPIRES);
    sessionStorage.removeItem(k.AUTH_ADMIN);
  }

  function getAdminProfile() {
    try {
      return JSON.parse(sessionStorage.getItem(getKeys().AUTH_ADMIN) || 'null');
    } catch (e) {
      return null;
    }
  }

  function getToken() {
    return sessionStorage.getItem(getKeys().AUTH_TOKEN) || '';
  }

  function isLocalSessionValid() {
    var token = getToken();
    var exp = Number(sessionStorage.getItem(getKeys().AUTH_EXPIRES) || '0');
    if (!token) return false;
    if (exp && Date.now() > exp) {
      clearSession();
      return false;
    }
    return true;
  }

  function handleSessionExpired(reason) {
    clearSession();
    window.STPMApp.showToast(reason || 'Sesi Anda telah berakhir. Silakan login kembali.', 'warning', 'Sesi Kedaluwarsa');
    if (window.location.pathname.indexOf('/admin/') !== -1 && !/\/admin\/(index\.html)?$/.test(window.location.pathname)) {
      setTimeout(function () {
        window.location.href = 'index.html';
      }, 1200);
    }
  }

  /**
   * Memproteksi halaman admin: cek token lokal & verifikasi langsung ke server GAS
   */
  async function requireAdminSession() {
    if (!isLocalSessionValid()) {
      window.location.href = 'index.html';
      return null;
    }

    renderAdminIdentity(getAdminProfile());

    try {
      var res = await window.STMPApi.post('verify_session', { token: getToken() }, { auth: true });
      if (res.data && res.data.admin) {
        sessionStorage.setItem(getKeys().AUTH_ADMIN, JSON.stringify(res.data.admin));
        renderAdminIdentity(res.data.admin);
        return res.data.admin;
      }
    } catch (err) {
      handleSessionExpired(err.message);
      return null;
    }
    return getAdminProfile();
  }

  function renderAdminIdentity(admin) {
    if (!admin) return;
    document.querySelectorAll('[data-admin-name]').forEach(function (el) {
      el.textContent = admin.nama_admin || admin.username || 'Administrator';
    });
    document.querySelectorAll('[data-admin-email]').forEach(function (el) {
      el.textContent = admin.username || '';
    });
    document.querySelectorAll('[data-admin-role]').forEach(function (el) {
      el.textContent = admin.role || 'ADMIN';
    });
  }

  /**
   * Logout administrator
   */
  async function logout() {
    var token = getToken();
    try {
      if (token && window.STPMApp.isApiConfigured()) {
        await window.STMPApi.post('logout', { token: token }, { auth: false });
      }
    } catch (e) {
      // Tetap lanjut hapus sesi lokal meski jaringan bermasalah
    } finally {
      clearSession();
      window.location.href = 'index.html';
    }
  }

  /**
   * Inisialisasi halaman Login (admin/index.html)
   */
  function initLoginPage() {
    var form = document.getElementById('formAdminLogin');
    if (!form) return;

    // Jika sesi masih aktif, arahkan langsung ke dashboard
    if (isLocalSessionValid()) {
      window.location.href = 'dashboard.html';
      return;
    }

    var toggleBtn = document.getElementById('btnToggleLoginPassword');
    var pwdInput = document.getElementById('inputPassword');
    if (toggleBtn && pwdInput) {
      toggleBtn.addEventListener('click', function () {
        var isPwd = pwdInput.type === 'password';
        pwdInput.type = isPwd ? 'text' : 'password';
        toggleBtn.setAttribute('aria-label', isPwd ? 'Sembunyikan password' : 'Tampilkan password');
        toggleBtn.innerHTML = isPwd
          ? '<i data-feather="eye-off"></i>'
          : '<i data-feather="eye"></i>';
        window.STPMApp.refreshIcons();
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var userInput = document.getElementById('inputUsername');
      var alertBox = document.getElementById('loginAlertBox');
      var btnSubmit = document.getElementById('btnLoginSubmit');

      var username = (userInput ? userInput.value : '').trim();
      var password = pwdInput ? pwdInput.value : '';

      if (alertBox) {
        alertBox.className = 'alert d-none';
        alertBox.textContent = '';
      }

      if (!username || !password) {
        if (alertBox) {
          alertBox.className = 'alert alert-warning';
          alertBox.textContent = 'Username/email dan password wajib diisi.';
        }
        return;
      }

      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Memverifikasi...';

      try {
        var res = await window.STMPApi.post('login', {
          username: username,
          password: password
        }, { auth: false });

        saveSession(res.data.token, res.data.expiresAt, res.data.admin);
        if (alertBox) {
          alertBox.className = 'alert alert-success';
          alertBox.textContent = 'Login berhasil! Mengalihkan ke Dashboard Administrator...';
        }
        setTimeout(function () {
          window.location.href = 'dashboard.html';
        }, 650);
      } catch (err) {
        if (alertBox) {
          alertBox.className = 'alert alert-danger';
          alertBox.textContent = err.message;
        }
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = '<i data-feather="log-in" class="me-1"></i> Masuk';
        window.STPMApp.refreshIcons();
      }
    });
  }

  /**
   * Bind tombol logout global di seluruh halaman admin
   */
  function initLogoutButtons() {
    document.querySelectorAll('[data-action="logout"]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        logout();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLoginPage();
    initLogoutButtons();
  });

  return {
    requireAdminSession: requireAdminSession,
    handleSessionExpired: handleSessionExpired,
    getAdminProfile: getAdminProfile,
    logout: logout
  };
})();
