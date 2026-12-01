/**
 * ============================================================================
 * File: assets/js/watermark.js
 * Fungsi: Pemrosesan gambar berbasis HTML Canvas API untuk:
 *   1. Konversi WebP -> PNG (dengan mempertahankan resolusi & rasio aspek)
 *   2. Penerapan watermark profesional "DOKUMENTASI STPM SANTA URSULA"
 *      secara konsisten dan tidak mengganggu objek utama foto.
 */

window.STPMWatermark = (function () {
  'use strict';

  /**
   * Memuat gambar dari Base64 WebP menjadi HTMLImageElement
   */
  function loadImageFromBase64(base64Str, mimeType) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error('Gagal mendekode gambar WebP untuk konversi PNG.'));
      };
      var prefix = 'data:' + (mimeType || 'image/webp') + ';base64,';
      img.src = base64Str.indexOf('data:') === 0 ? base64Str : (prefix + base64Str);
    });
  }

  /**
   * Mengonversi foto WebP (Base64) menjadi Blob PNG.
   * Jika applyWatermark === true, menambahkan watermark resmi secara proporsional.
   */
  async function convertWebpToPngBlob(base64Data, mimeType, applyWatermark) {
    var img = await loadImageFromBase64(base64Data, mimeType);
    var width = img.naturalWidth || img.width;
    var height = img.naturalHeight || img.height;

    if (!width || !height) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung HTML Canvas 2D.');
    }

    // Gambar foto asli pada resolusi penuh
    ctx.drawImage(img, 0, 0, width, height);

    if (applyWatermark) {
      drawProfessionalWatermark(ctx, width, height);
    }

    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        // Bebaskan memori canvas
        canvas.width = 0;
        canvas.height = 0;
        if (!blob) {
          reject(new Error('Gagal mengekspor gambar ke format PNG.'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    });
  }

  /**
   * Menggambar watermark profesional & konsisten:
   * - Label pita halus di pojok kanan bawah (jelas terbaca, tidak menutupi objek utama)
   * - Tanda air diagonal sangat tipis di tengah sebagai pelindung hak cipta dokumentasi
   */
  function drawProfessionalWatermark(ctx, width, height) {
    var wmCfg = window.STPM_CONFIG.WATERMARK;
    var text = wmCfg.TEXT || 'DOKUMENTASI STPM SANTA URSULA';
    var baseSize = Math.max(14, Math.round(Math.min(width, height) * 0.026));
    var margin = Math.max(16, Math.round(Math.min(width, height) * 0.028));

    ctx.save();

    // 1. Tanda air diagonal halus (transparan, tidak mengganggu subjek utama)
    var diagFontSize = Math.max(18, Math.round(Math.min(width, height) * 0.042));
    ctx.font = '700 ' + diagFontSize + 'px ' + wmCfg.FONT_FAMILY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 7);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.10)';
    ctx.lineWidth = Math.max(1, Math.round(diagFontSize * 0.04));
    ctx.strokeText(text, 0, 0);
    ctx.fillText(text, 0, 0);

    ctx.restore();
    ctx.save();

    // 2. Badge watermark konsisten di pojok kanan bawah
    ctx.font = '600 ' + baseSize + 'px ' + wmCfg.FONT_FAMILY;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';

    var textMetrics = ctx.measureText(text);
    var padX = Math.round(baseSize * 0.75);
    var padY = Math.round(baseSize * 0.42);
    var boxW = textMetrics.width + padX * 2;
    var boxH = baseSize + padY * 2;
    var boxX = width - margin - boxW;
    var boxY = height - margin - boxH;

    // Latar semi-transparan gelap agar teks kontras pada foto terang maupun gelap
    ctx.fillStyle = 'rgba(17, 24, 39, 0.48)';
    roundRect(ctx, boxX, boxY, boxW, boxH, Math.round(baseSize * 0.25));
    ctx.fill();

    // Teks watermark putih bersih
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillText(text, width - margin - padX, height - margin - padY);

    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  return {
    convertWebpToPngBlob: convertWebpToPngBlob
  };
})();
