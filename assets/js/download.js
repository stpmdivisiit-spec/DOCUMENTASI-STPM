/**
 * ============================================================================
 * File: assets/js/download.js
 * Fungsi: Mengelola proses download dokumentasi foto dalam format PNG + ZIP:
 *   - Mode 1: Download dengan Watermark (langsung tanpa password)
 *   - Mode 2: Download Tanpa Watermark (modal password -> validasi server GAS)
 *   - Pengambilan foto bertahap (batch/sequential) untuk mencegah timeout GAS
 *   - Menampilkan progres detail & melaporkan jika ada foto yang gagal diproses
 */

window.STPMDownload = (function () {
  'use strict';

  var currentKegiatanId = null;
  var currentKegiatanName = '';
  var isDownloading = false;

  /**
   * Membuka modal pilihan download untuk suatu kegiatan
   */
  function openDownloadModal(idKegiatan, namaKegiatan) {
    currentKegiatanId = idKegiatan;
    currentKegiatanName = namaKegiatan || 'Dokumentasi';

    var titleEl = document.getElementById('dlModalKegiatanName');
    if (titleEl) titleEl.textContent = currentKegiatanName;

    resetDownloadUI();

    var modalEl = document.getElementById('modalDownloadPilihan');
    if (modalEl) {
      var modal = bootstrap.Modal.getOrCreateInstance(modalEl);
      modal.show();
    }
  }

  /**
   * Menampilkan form password di dalam modal untuk mode Tanpa Watermark
   */
  function showPasswordPrompt() {
    var pwdBox = document.getElementById('dlPasswordSection');
    var pwdInput = document.getElementById('dlPasswordInput');
    var pwdErr = document.getElementById('dlPasswordError');
    if (pwdBox) pwdBox.classList.remove('d-none');
    if (pwdErr) {
      pwdErr.classList.add('d-none');
      pwdErr.textContent = '';
    }
    if (pwdInput) {
      pwdInput.value = '';
      setTimeout(function () { pwdInput.focus(); }, 100);
    }
  }

  function resetDownloadUI() {
    var pwdBox = document.getElementById('dlPasswordSection');
    var pwdErr = document.getElementById('dlPasswordError');
    var progBox = document.getElementById('dlProgressSection');
    var progBar = document.getElementById('dlProgressBar');
    var progText = document.getElementById('dlProgressText');
    var actionBtns = document.getElementById('dlActionButtons');

    if (pwdBox) pwdBox.classList.add('d-none');
    if (pwdErr) {
      pwdErr.classList.add('d-none');
      pwdErr.textContent = '';
    }
    if (progBox) progBox.classList.add('d-none');
    if (progBar) {
      progBar.style.width = '0%';
      progBar.textContent = '0%';
    }
    if (progText) progText.textContent = 'Menyiapkan proses download...';
    if (actionBtns) actionBtns.classList.remove('d-none');
  }

  function setProgress(percent, statusText) {
    var progBox = document.getElementById('dlProgressSection');
    var progBar = document.getElementById('dlProgressBar');
    var progText = document.getElementById('dlProgressText');
    if (progBox) progBox.classList.remove('d-none');
    var pct = Math.min(100, Math.max(0, Math.round(percent)));
    if (progBar) {
      progBar.style.width = pct + '%';
      progBar.setAttribute('aria-valuenow', String(pct));
      progBar.textContent = pct + '%';
    }
    if (progText && statusText) {
      progText.textContent = statusText;
    }
  }

  /**
   * Menjalankan alur download penuh:
   * 1. init_download (validasi akses/password di GAS)
   * 2. Fetch WebP bertahap (1 per 1 agar aman dari limit GAS)
   * 3. Konversi WebP -> PNG via Canvas (+ Watermark jika mode === 'watermark')
   * 4. Kemas ke ZIP via JSZip dengan nama file mengikuti nama kegiatan
   */
  async function startDownload(mode, password) {
    if (isDownloading) {
      window.STPMApp.showToast('Proses download sedang berjalan, mohon tunggu.', 'warning');
      return;
    }
    if (!currentKegiatanId) {
      window.STPMApp.showToast('Kegiatan tidak ditemukan.', 'danger');
      return;
    }
    if (!window.JSZip) {
      window.STPMApp.showToast('Library JSZip gagal dimuat. Periksa koneksi internet Anda.', 'danger');
      return;
    }

    var applyWatermark = (mode !== 'clean');
    var pwdErr = document.getElementById('dlPasswordError');
    if (pwdErr) {
      pwdErr.classList.add('d-none');
      pwdErr.textContent = '';
    }

    if (!applyWatermark && (!password || !String(password).trim())) {
      if (pwdErr) {
        pwdErr.textContent = 'Silakan masukkan password terlebih dahulu.';
        pwdErr.classList.remove('d-none');
      }
      return;
    }

    isDownloading = true;
    var actionBtns = document.getElementById('dlActionButtons');
    var pwdBox = document.getElementById('dlPasswordSection');
    if (actionBtns) actionBtns.classList.add('d-none');
    if (pwdBox) pwdBox.classList.add('d-none');

    setProgress(5, applyWatermark
      ? 'Menghubungi server untuk menyiapkan foto ber-watermark...'
      : 'Memvalidasi password pada server...');

    try {
      // 1. Inisialisasi sesi download di backend GAS
      var initRes = await window.STMPApi.post('init_download', {
        id_kegiatan: currentKegiatanId,
        mode: applyWatermark ? 'watermark' : 'clean',
        password: applyWatermark ? '' : String(password)
      }, { auth: false });

      var session = initRes.data;
      var fotos = session.fotos || [];
      var kegiatan = session.kegiatan || {};
      var downloadToken = session.download_token;
      var slugNama = window.STPMApp.slugifyFilename(kegiatan.Nama_Kegiatan || currentKegiatanName);

      if (fotos.length === 0) {
        throw new Error('Tidak ada foto yang dapat diunduh pada kegiatan ini.');
      }

      var zip = new window.JSZip();
      var folderInZip = zip.folder(slugNama);
      var successCount = 0;
      var failedFiles = [];

      // 2. Proses bertahap per foto (menghindari timeout GAS & crash memori browser)
      for (var i = 0; i < fotos.length; i++) {
        var foto = fotos[i];
        var stepPct = 10 + Math.round(((i) / fotos.length) * 75);
        setProgress(
          stepPct,
          'Mengambil & mengonversi foto ' + (i + 1) + ' dari ' + fotos.length + ' ke PNG...'
        );

        try {
          var blobRes = await window.STMPApi.post('get_photo_blob', {
            download_token: downloadToken,
            id_foto: foto.ID_Foto
          }, { auth: false });

          var bData = blobRes.data;
          var pngBlob = await window.STPMWatermark.convertWebpToPngBlob(
            bData.base64,
            bData.mimeType || 'image/webp',
            applyWatermark
          );

          var idxPad = String(i + 1).padStart(2, '0');
          var pngFileName = idxPad + '_' + slugNama + (applyWatermark ? '_WM' : '') + '.png';
          folderInZip.file(pngFileName, pngBlob);
          successCount++;
        } catch (photoErr) {
          failedFiles.push({
            index: i + 1,
            name: foto.Nama_File || ('Foto ' + (i + 1)),
            reason: photoErr.message
          });
        }
      }

      if (successCount === 0) {
        throw new Error('Seluruh foto gagal diproses. Silakan coba lagi.');
      }

      // 3. Kemas ZIP
      setProgress(90, 'Mengemas ' + successCount + ' foto PNG ke dalam file ZIP...');
      var zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 3 }
      }, function (meta) {
        var p = 90 + Math.round((meta.percent / 100) * 9);
        setProgress(p, 'Mengemas file ZIP (' + Math.round(meta.percent) + '%)...');
      });

      // 4. Unduh file ZIP ke perangkat pengguna
      var zipFileName = 'Dokumentasi_' + slugNama + (applyWatermark ? '_Watermark' : '_Asli') + '.zip';
      triggerBrowserDownload(zipBlob, zipFileName);
      setProgress(100, 'Selesai! File ' + zipFileName + ' berhasil diunduh.');

      if (failedFiles.length > 0) {
        window.STPMApp.showToast(
          successCount + ' foto berhasil diunduh, namun ' + failedFiles.length + ' foto gagal diproses.',
          'warning',
          'Download Selesai Sebagian'
        );
      } else {
        window.STPMApp.showToast(
          'Berhasil mengunduh ' + successCount + ' foto PNG dalam file ZIP.',
          'success',
          'Download Berhasil'
        );
      }

      setTimeout(function () {
        var modalEl = document.getElementById('modalDownloadPilihan');
        if (modalEl) {
          var inst = bootstrap.Modal.getInstance(modalEl);
          if (inst) inst.hide();
        }
        resetDownloadUI();
      }, 1500);

    } catch (err) {
      if (actionBtns) actionBtns.classList.remove('d-none');
      var progBox = document.getElementById('dlProgressSection');
      if (progBox) progBox.classList.add('d-none');

      if (!applyWatermark) {
        if (pwdBox) pwdBox.classList.remove('d-none');
        if (pwdErr) {
          pwdErr.textContent = err.message;
          pwdErr.classList.remove('d-none');
        }
      }
      window.STPMApp.showToast(err.message, 'danger', 'Download Gagal');
    } finally {
      isDownloading = false;
    }
  }

  function triggerBrowserDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Bind event tombol di modal download (dipanggil saat DOMContentLoaded)
   */
  function initDownloadModalEvents() {
    var btnWm = document.getElementById('btnDownloadWithWatermark');
    var btnCleanPrompt = document.getElementById('btnDownloadWithoutWatermark');
    var formPwd = document.getElementById('formDownloadPassword');
    var btnTogglePwd = document.getElementById('btnToggleDlPassword');

    if (btnWm) {
      btnWm.addEventListener('click', function () {
        startDownload('watermark', '');
      });
    }

    if (btnCleanPrompt) {
      btnCleanPrompt.addEventListener('click', function () {
        showPasswordPrompt();
      });
    }

    if (formPwd) {
      formPwd.addEventListener('submit', function (e) {
        e.preventDefault();
        var pwdInput = document.getElementById('dlPasswordInput');
        startDownload('clean', pwdInput ? pwdInput.value : '');
      });
    }

    if (btnTogglePwd) {
      btnTogglePwd.addEventListener('click', function () {
        var inp = document.getElementById('dlPasswordInput');
        if (!inp) return;
        inp.type = inp.type === 'password' ? 'text' : 'password';
      });
    }
  }

  document.addEventListener('DOMContentLoaded', initDownloadModalEvents);

  return {
    openDownloadModal: openDownloadModal,
    startDownload: startDownload
  };
})();
