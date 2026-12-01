/**
 * ============================================================================
 * File: assets/js/app.js
 * Fungsi: Utilitas global frontend (toast notifikasi, sanitasi HTML, escape XSS,
 *         format tanggal Indonesia, format ukuran file, ID klien lokal).
 */

window.STPMApp = (function () {
  'use strict';

  var BULAN_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Sanitasi HTML menggunakan DOMPurify bila tersedia, dengan fallback whitelist ketat
   */
  function sanitizeHtml(rawHtml) {
    var html = String(rawHtml || '');
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      return window.DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'div', 'span'],
        ALLOWED_ATTR: ['href', 'target', 'rel']
      });
    }
    var div = document.createElement('div');
    div.textContent = html.replace(/<[^>]*>/g, ' ');
    return div.innerHTML;
  }

  function formatTanggalIndo(dateStr) {
    if (!dateStr) return '-';
    var clean = String(dateStr).trim().substring(0, 10);
    var parts = clean.split('-');
    if (parts.length !== 3) return escapeHtml(dateStr);
    var y = parts[0];
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    if (isNaN(m) || m < 1 || m > 12 || isNaN(d)) return escapeHtml(dateStr);
    return d + ' ' + BULAN_ID[m - 1] + ' ' + y;
  }

  function formatBytes(bytes) {
    var num = Number(bytes) || 0;
    if (num < 1024) return num + ' B';
    if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB';
    return (num / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function slugifyFilename(text) {
    return String(text || 'dokumentasi')
      .replace(/[^a-zA-Z0-9\s\-_]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .substring(0, 60) || 'dokumentasi';
  }

  /**
   * Menghasilkan / membaca client_id acak per browser untuk rate limiting server
   */
  function getClientId() {
    var key = window.STPM_CONFIG.STORAGE_KEYS.CLIENT_ID;
    var cid = localStorage.getItem(key);
    if (!cid) {
      cid = 'cid_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem(key, cid);
    }
    return cid;
  }

  /**
   * Menampilkan notifikasi Toast Bootstrap 5 yang profesional
   * type: 'success' | 'danger' | 'warning' | 'info'
   */
  function showToast(message, type, title) {
    var container = document.getElementById('stpmToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'stpmToastContainer';
      container.className = 'stpm-toast-container toast-container';
      document.body.appendChild(container);
    }

    var variant = type || 'info';
    var headerMap = {
      success: { bg: 'bg-success text-white', label: title || 'Berhasil' },
      danger: { bg: 'bg-danger text-white', label: title || 'Terjadi Kesalahan' },
      warning: { bg: 'bg-warning text-dark', label: title || 'Perhatian' },
      info: { bg: 'bg-primary text-white', label: title || 'Informasi' }
    };
    var cfg = headerMap[variant] || headerMap.info;
    var closeClass = variant === 'warning' ? 'btn-close' : 'btn-close btn-close-white';

    var toastEl = document.createElement('div');
    toastEl.className = 'toast shadow border-0 mb-2';
    toastEl.setAttribute('role', 'alert');
    toastEl.setAttribute('aria-live', 'assertive');
    toastEl.setAttribute('aria-atomic', 'true');
    toastEl.innerHTML =
      '<div class="toast-header ' + cfg.bg + '">' +
        '<strong class="me-auto">' + escapeHtml(cfg.label) + '</strong>' +
        '<button type="button" class="' + closeClass + ' ms-2 mb-1" data-bs-dismiss="toast" aria-label="Tutup"></button>' +
      '</div>' +
      '<div class="toast-body bg-white text-dark">' + escapeHtml(message) + '</div>';

    container.appendChild(toastEl);
    var bsToast = new bootstrap.Toast(toastEl, { delay: 4500 });
    bsToast.show();
    toastEl.addEventListener('hidden.bs.toast', function () {
      toastEl.remove();
    });
  }

  /**
   * Cek apakah API_BASE_URL sudah dikonfigurasi
   */
  function isApiConfigured() {
    var url = (window.STPM_CONFIG && window.STPM_CONFIG.API_BASE_URL) || '';
    return url.indexOf('https://script.google.com/macros/s/') === 0 &&
      url.indexOf('GANTI_DENGAN_ID_DEPLOYMENT_GAS_ANDA') === -1;
  }

  function refreshIcons() {
    if (window.feather && typeof window.feather.replace === 'function') {
      window.feather.replace();
    }
  }

  return {
    BULAN_ID: BULAN_ID,
    escapeHtml: escapeHtml,
    sanitizeHtml: sanitizeHtml,
    formatTanggalIndo: formatTanggalIndo,
    formatBytes: formatBytes,
    slugifyFilename: slugifyFilename,
    getClientId: getClientId,
    showToast: showToast,
    isApiConfigured: isApiConfigured,
    refreshIcons: refreshIcons
  };
})();
