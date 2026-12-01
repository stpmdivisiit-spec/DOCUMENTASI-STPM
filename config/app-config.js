/**
 * ============================================================================
 * KONFIGURASI APLIKASI FRONTEND
 * Sistem Informasi Rekapitulasi dan Dokumentasi Kegiatan STPM Santa Ursula Ende
 * ============================================================================
 * PENTING:
 * - JANGAN PERNAH menyimpan password, kredensial, atau API Secret di file ini.
 * - Ganti API_BASE_URL dengan URL Web App Google Apps Script setelah deployment.
 */
window.STPM_CONFIG = Object.freeze({
  APP_NAME: 'Dokumentasi Kegiatan STPM Santa Ursula Ende',
  INSTITUTION_NAME: 'STPM Santa Ursula Ende',
  INSTITUTION_ADDRESS: 'Jl. Wirajaya No. 3, Ende, Nusa Tenggara Timur',

  // Ganti URL di bawah ini dengan URL Web App hasil deploy Google Apps Script
  // Contoh: 'https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxx/exec'
  API_BASE_URL: 'https://script.google.com/macros/s/AKfycbyPCZh2W3mVwTxSisLV7iTqvz5USTqmh1kbrv7IHtBzmWL7rEvxJ9dIT36Zl2c9WEalIw/exec',

  // Konfigurasi Upload & Konversi WebP Otomatis
  UPLOAD: {
    MAX_PHOTOS: 20,
    ALLOWED_TYPES: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
    MAX_INPUT_FILE_MB: 20,          // Batas ukuran file asli sebelum konversi
    WEBP_QUALITY: 0.85,             // Rekomendasi kualitas kompresi 85%
    MAX_DIMENSION_PX: 2560,         // Batas aman dimensi Canvas API agar browser tidak crash
    CONVERSION_DELAY_MS: 80         // Jeda ringan antar foto saat konversi bertahap
  },

  // Konfigurasi Watermark & Download PNG/ZIP
  WATERMARK: {
    TEXT: 'DOKUMENTASI STPM SANTA URSULA',
    OPACITY: 0.34,
    FONT_FAMILY: 'Metropolis, "Segoe UI", Arial, sans-serif',
    POSITION: 'bottom-right-and-diagonal' // Kombinasi halus: pojok kanan bawah + tanda air diagonal tipis
  },

  // Konfigurasi Tabel & Pagination
  TABLE: {
    DEFAULT_PAGE_SIZE: 10,
    PAGE_SIZE_OPTIONS: [10, 25, 50]
  },

  // Timeout & Retry API
  NETWORK: {
    REQUEST_TIMEOUT_MS: 45000,
    MAX_RETRIES: 1
  },

  // Kunci penyimpanan sesi di sessionStorage/localStorage
  STORAGE_KEYS: {
    AUTH_TOKEN: 'stpm_doc_admin_token',
    AUTH_ADMIN: 'stpm_doc_admin_profile',
    AUTH_EXPIRES: 'stpm_doc_admin_expires',
    CLIENT_ID: 'stpm_doc_client_id'
  }
});
