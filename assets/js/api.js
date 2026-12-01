/**
 * ============================================================================
 * File: assets/js/api.js
 * Fungsi: Layer komunikasi Fetch API antara Frontend (GitHub Pages) dengan
 *         Backend Google Apps Script Web App.
 * Catatan Teknis:
 * - Menggunakan Content-Type 'text/plain;charset=utf-8' pada POST agar browser
 *   tidak memicu CORS preflight OPTIONS yang tidak didukung GAS Web App.
 * - Mendukung timeout otomatis, penanganan error jaringan, serta deteksi sesi
 *   kedaluwarsa (HTTP 401 / code UNAUTHORIZED).
 */

window.STMPApi = (function () {
  'use strict';

  function getAuthToken() {
    return sessionStorage.getItem(window.STPM_CONFIG.STORAGE_KEYS.AUTH_TOKEN) || '';
  }

  /**
   * Memanggil endpoint POST Google Apps Script
   */
  async function post(action, payload, options) {
    var opts = options || {};
    var cfg = window.STPM_CONFIG;

    if (!window.STPMApp.isApiConfigured()) {
      throw new Error(
        'URL Backend Google Apps Script belum dikonfigurasi. Silakan ubah API_BASE_URL di config/app-config.js.'
      );
    }

    var bodyObj = Object.assign({}, payload || {}, {
      action: action,
      client_id: window.STPMApp.getClientId()
    });

    if (opts.auth !== false) {
      var token = getAuthToken();
      if (token && !bodyObj.token) {
        bodyObj.token = token;
      }
    }

    var timeoutMs = opts.timeoutMs || cfg.NETWORK.REQUEST_TIMEOUT_MS;
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, timeoutMs);

    try {
      var response = await fetch(cfg.API_BASE_URL, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(bodyObj),
        signal: controller.signal
      });

      clearTimeout(timer);

      if (!response.ok) {
        throw new Error('Server merespons dengan status HTTP ' + response.status + '.');
      }

      var rawText = await response.text();
      var json;
      try {
        json = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error('Respons server bukan format JSON yang valid. Pastikan Web App GAS di-deploy untuk "Anyone".');
      }

      if (!json.success) {
        if (json.status === 401 && json.data && json.data.code === 'UNAUTHORIZED') {
          if (window.STPMAuth && typeof window.STPMAuth.handleSessionExpired === 'function') {
            window.STPMAuth.handleSessionExpired(json.message);
          }
        }
        var err = new Error(json.message || 'Permintaan gagal diproses oleh server.');
        err.status = json.status || 400;
        err.data = json.data || null;
        throw err;
      }

      return json;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        throw new Error('Waktu koneksi ke server habis (timeout). Periksa koneksi internet Anda lalu coba lagi.');
      }
      if (err instanceof TypeError && err.message.indexOf('fetch') !== -1) {
        throw new Error('Gagal terhubung ke server. Periksa koneksi internet atau konfigurasi Web App Google Apps Script.');
      }
      throw err;
    }
  }

  return {
    post: post
  };
})();
