/**
 * ============================================================================
 * File: assets/js/upload.js
 * Fungsi: Formulir Tambah & Edit Dokumentasi Kegiatan:
 *   - Rich Text Editor sederhana (Bold, Italic, Underline, Bullet, Numbered, Paragraph, Link)
 *   - Multi-upload maksimal 20 foto (JPG, JPEG, PNG, WebP)
 *   - Konversi otomatis ke WebP via HTML Canvas API (kualitas dapat dikonfigurasi, default 85%)
 *   - Validasi dimensi & orientasi gambar agar browser tidak crash
 *   - Menampilkan ukuran sebelum & sesudah konversi serta % penghematan
 *   - Preview foto, hapus sebelum upload, dan progres upload bertahap ke GAS
 */

window.STPMUpload = (function () {
  'use strict';

  var queuedPhotos = [];     // Foto baru yang sudah dikonversi ke WebP dan siap upload
  var existingPhotos = [];   // Foto lama (khusus halaman edit-dokumentasi.html)
  var editKegiatanId = null;
  var isSubmitting = false;

  /**
   * Inisialisasi Rich Text Editor sederhana (tanpa dependensi berat)
   */
  function initRichTextEditor() {
    var toolbar = document.getElementById('richEditorToolbar');
    var editor = document.getElementById('deskripsiEditor');
    if (!toolbar || !editor) return;

    toolbar.querySelectorAll('button[data-cmd]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var cmd = btn.getAttribute('data-cmd');
        var val = btn.getAttribute('data-val') || null;
        editor.focus();
        if (cmd === 'createLink') {
          var url = prompt('Masukkan URL tautan (awalan https://):', 'https://');
          if (url && /^https?:\/\//i.test(url.trim())) {
            document.execCommand('createLink', false, url.trim());
          }
        } else {
          document.execCommand(cmd, false, val);
        }
      });
    });
  }

  /**
   * Konversi satu File gambar menjadi WebP menggunakan HTML Canvas API
   * Menghormati batas dimensi maksimum agar aman dari batas memori browser.
   */
  function convertFileToWebp(file, quality, maxDim) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Gagal membaca file ' + file.name));
      };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () {
          reject(new Error('File gambar rusak atau tidak didukung: ' + file.name));
        };
        img.onload = function () {
          try {
            var srcW = img.naturalWidth || img.width;
            var srcH = img.naturalHeight || img.height;
            if (!srcW || !srcH) {
              reject(new Error('Dimensi gambar tidak valid: ' + file.name));
              return;
            }

            // Pertahankan rasio aspek & batasi dimensi ekstrem agar Canvas tidak crash
            var targetW = srcW;
            var targetH = srcH;
            if (maxDim && (srcW > maxDim || srcH > maxDim)) {
              var ratio = Math.min(maxDim / srcW, maxDim / srcH);
              targetW = Math.round(srcW * ratio);
              targetH = Math.round(srcH * ratio);
            }

            var canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, targetW, targetH);

            // Hindari kompresi ulang berlebih jika file asli sudah WebP kecil dan dimensinya tidak perlu diubah
            var alreadyOptimalWebp = (file.type === 'image/webp' && targetW === srcW && targetH === srcH && file.size <= 1.5 * 1024 * 1024);
            if (alreadyOptimalWebp) {
              canvas.width = 0;
              canvas.height = 0;
              var origDataUrl = ev.target.result;
              resolve({
                originalName: file.name,
                webpName: file.name,
                originalSize: file.size,
                webpSize: file.size,
                savingsPct: 0,
                width: srcW,
                height: srcH,
                dataUrl: origDataUrl,
                base64: origDataUrl.split(',')[1]
              });
              return;
            }

            var webpDataUrl = canvas.toDataURL('image/webp', quality);
            canvas.width = 0;
            canvas.height = 0;

            if (webpDataUrl.indexOf('data:image/webp') !== 0) {
              reject(new Error('Browser Anda tidak mendukung konversi Canvas ke format WebP.'));
              return;
            }

            var base64Part = webpDataUrl.split(',')[1];
            var webpSize = Math.round((base64Part.length * 3) / 4);
            var savingsPct = file.size > 0
              ? Math.max(0, Math.round(((file.size - webpSize) / file.size) * 100))
              : 0;

            var baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
            resolve({
              originalName: file.name,
              webpName: baseName + '.webp',
              originalSize: file.size,
              webpSize: webpSize,
              savingsPct: savingsPct,
              width: targetW,
              height: targetH,
              dataUrl: webpDataUrl,
              base64: base64Part
            });
          } catch (canvasErr) {
            reject(new Error('Gagal mengonversi ' + file.name + ' ke WebP: ' + canvasErr.message));
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Memproses file yang dipilih/dijatuhkan secara bertahap
   */
  async function handleFilesSelected(fileList) {
    var cfg = window.STPM_CONFIG.UPLOAD;
    var qualityInput = document.getElementById('inputWebpQuality');
    var maxDimInput = document.getElementById('inputMaxDim');
    var quality = qualityInput ? Math.min(1, Math.max(0.4, parseFloat(qualityInput.value) / 100)) : cfg.WEBP_QUALITY;
    var maxDim = maxDimInput ? (parseInt(maxDimInput.value, 10) || cfg.MAX_DIMENSION_PX) : cfg.MAX_DIMENSION_PX;

    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;

    var totalAllowedRemaining = cfg.MAX_PHOTOS - (existingPhotos.length + queuedPhotos.length);
    if (totalAllowedRemaining <= 0) {
      window.STPMApp.showToast(
        'Batas maksimal ' + cfg.MAX_PHOTOS + ' foto per kegiatan sudah tercapai.',
        'warning',
        'Batas Foto Tercapai'
      );
      return;
    }

    if (files.length > totalAllowedRemaining) {
      window.STPMApp.showToast(
        'Hanya ' + totalAllowedRemaining + ' foto pertama yang diproses karena batas maksimal ' + cfg.MAX_PHOTOS + ' foto per kegiatan.',
        'warning'
      );
      files = files.slice(0, totalAllowedRemaining);
    }

    var statusEl = document.getElementById('conversionStatusText');
    if (statusEl) statusEl.textContent = 'Mengonversi foto ke WebP...';

    var maxBytes = cfg.MAX_INPUT_FILE_MB * 1024 * 1024;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (cfg.ALLOWED_TYPES.indexOf(f.type.toLowerCase()) === -1) {
        window.STPMApp.showToast('Format tidak didukung: ' + f.name + ' (gunakan JPG, JPEG, PNG, atau WebP).', 'danger');
        continue;
      }
      if (f.size > maxBytes) {
        window.STPMApp.showToast('Ukuran ' + f.name + ' melebihi batas ' + cfg.MAX_INPUT_FILE_MB + ' MB.', 'danger');
        continue;
      }

      if (statusEl) statusEl.textContent = 'Mengonversi foto ' + (i + 1) + ' / ' + files.length + ' ke WebP...';
      try {
        var converted = await convertFileToWebp(f, quality, maxDim);
        converted.uid = 'q_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
        queuedPhotos.push(converted);
        renderPreviewGrid();
        // Jeda ringan agar UI tetap responsif saat banyak foto beresolusi besar
        await new Promise(function (r) { setTimeout(r, cfg.CONVERSION_DELAY_MS); });
      } catch (err) {
        window.STPMApp.showToast(err.message, 'danger', 'Konversi Gagal');
      }
    }

    if (statusEl) statusEl.textContent = '';
    var inputEl = document.getElementById('inputFotoFiles');
    if (inputEl) inputEl.value = '';
  }

  /**
   * Menampilkan preview foto + ukuran sebelum/sesudah + % penghematan + tombol hapus
   */
  function renderPreviewGrid() {
    var grid = document.getElementById('photoPreviewGrid');
    var summary = document.getElementById('photoSavingsSummary');
    var counterBadge = document.getElementById('photoCountBadge');
    var totalCount = existingPhotos.length + queuedPhotos.length;

    if (counterBadge) {
      counterBadge.textContent = totalCount + ' / ' + window.STPM_CONFIG.UPLOAD.MAX_PHOTOS + ' Foto';
    }

    if (summary) {
      if (queuedPhotos.length > 0) {
        var sumOrig = queuedPhotos.reduce(function (a, b) { return a + b.originalSize; }, 0);
        var sumWebp = queuedPhotos.reduce(function (a, b) { return a + b.webpSize; }, 0);
        var pct = sumOrig > 0 ? Math.max(0, Math.round(((sumOrig - sumWebp) / sumOrig) * 100)) : 0;
        summary.classList.remove('d-none');
        summary.innerHTML =
          '<strong>Ringkasan Konversi WebP (' + queuedPhotos.length + ' foto baru):</strong> ' +
          'Sebelum: <strong>' + window.STPMApp.formatBytes(sumOrig) + '</strong> &rarr; ' +
          'Sesudah WebP: <strong>' + window.STPMApp.formatBytes(sumWebp) + '</strong> ' +
          '<span class="badge bg-success ms-1">Hemat ' + pct + '%</span>';
      } else {
        summary.classList.add('d-none');
      }
    }

    if (!grid) return;
    if (!queuedPhotos.length) {
      grid.innerHTML = '<div class="col-12 text-muted small">Belum ada foto baru dipilih.</div>';
      return;
    }

    var html = '';
    queuedPhotos.forEach(function (p, idx) {
      html +=
        '<div class="col-6 col-md-4 col-lg-3">' +
          '<div class="stpm-preview-card">' +
            '<div class="stpm-preview-img-wrap">' +
              '<img src="' + p.dataUrl + '" alt="' + window.STPMApp.escapeHtml(p.webpName) + '" />' +
              '<button type="button" class="btn btn-xs btn-danger stpm-preview-remove" data-uid="' + p.uid + '" title="Hapus foto">&times;</button>' +
            '</div>' +
            '<div class="stpm-preview-meta">' +
              '<div class="fw-semibold text-truncate" title="' + window.STPMApp.escapeHtml(p.originalName) + '">' + (idx + 1) + '. ' + window.STPMApp.escapeHtml(p.webpName) + '</div>' +
              '<div class="text-muted">' + window.STPMApp.formatBytes(p.originalSize) + ' &rarr; <strong class="text-success">' + window.STPMApp.formatBytes(p.webpSize) + '</strong></div>' +
              '<div class="text-success fw-semibold">Hemat ' + p.savingsPct + '% (' + p.width + 'x' + p.height + ')</div>' +
            '</div>' +
          '</div>' +
        '</div>';
    });
    grid.innerHTML = html;

    grid.querySelectorAll('.stpm-preview-remove').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-uid');
        queuedPhotos = queuedPhotos.filter(function (p) { return p.uid !== uid; });
        renderPreviewGrid();
      });
    });
  }

  /**
   * Render daftar foto yang sudah tersimpan di Google Drive (khusus halaman Edit)
   */
  function renderExistingPhotosGrid() {
    var grid = document.getElementById('existingPhotosGrid');
    if (!grid) return;

    if (!existingPhotos.length) {
      grid.innerHTML = '<div class="col-12 text-muted small">Belum ada foto tersimpan pada kegiatan ini.</div>';
      renderPreviewGrid();
      return;
    }

    var html = '';
    existingPhotos.forEach(function (f, idx) {
      html +=
        '<div class="col-6 col-md-4 col-lg-3" id="existingCard_' + f.ID_Foto + '">' +
          '<div class="stpm-preview-card">' +
            '<div class="stpm-preview-img-wrap d-flex align-items-center justify-content-center text-white-50 small" id="existingImgWrap_' + f.ID_Foto + '">' +
              '<span>Memuat preview...</span>' +
            '</div>' +
            '<div class="stpm-preview-meta d-flex justify-content-between align-items-center">' +
              '<div class="text-truncate me-2">' +
                '<div class="fw-semibold text-truncate">' + (idx + 1) + '. ' + window.STPMApp.escapeHtml(f.Nama_File) + '</div>' +
                '<div class="text-muted">' + window.STPMApp.formatBytes(f.Ukuran_File) + '</div>' +
              '</div>' +
              '<button type="button" class="btn btn-xs btn-outline-danger btn-del-existing" data-id="' + f.ID_Foto + '" title="Hapus dari Drive">&times;</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    });
    grid.innerHTML = html;

    grid.querySelectorAll('.btn-del-existing').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var idFoto = btn.getAttribute('data-id');
        if (!confirm('Hapus foto ini secara permanen dari Google Drive?')) return;
        btn.disabled = true;
        try {
          await window.STMPApi.post('delete_foto', { id_foto: idFoto }, { auth: true });
          existingPhotos = existingPhotos.filter(function (x) { return x.ID_Foto !== idFoto; });
          renderExistingPhotosGrid();
          window.STPMApp.showToast('Foto berhasil dihapus.', 'success');
        } catch (err) {
          btn.disabled = false;
          window.STPMApp.showToast(err.message, 'danger');
        }
      });
    });

    // Muat preview foto existing secara lazy
    existingPhotos.forEach(function (f) {
      window.STMPApi.post('get_photo_preview', { id_foto: f.ID_Foto }, { auth: false })
        .then(function (res) {
          var wrap = document.getElementById('existingImgWrap_' + f.ID_Foto);
          if (wrap && res.data && res.data.dataUrl) {
            wrap.innerHTML = '<img src="' + res.data.dataUrl + '" alt="' + window.STPMApp.escapeHtml(f.Nama_File) + '" />';
          }
        })
        .catch(function () {});
    });

    renderPreviewGrid();
  }

  /**
   * Submit Formulir Tambah / Edit + Upload foto bertahap dengan progress bar
   */
  async function handleFormSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    var nama = (document.getElementById('inputNamaKegiatan').value || '').trim();
    var tanggal = (document.getElementById('inputTanggalKegiatan').value || '').trim();
    var editor = document.getElementById('deskripsiEditor');
    var deskripsiHtml = window.STPMApp.sanitizeHtml(editor ? editor.innerHTML : '');
    var plainDesc = deskripsiHtml.replace(/<[^>]*>/g, '').trim();

    if (!nama || nama.length < 3) {
      window.STPMApp.showToast('Nama kegiatan wajib diisi minimal 3 karakter.', 'warning');
      return;
    }
    if (!tanggal) {
      window.STPMApp.showToast('Tanggal kegiatan wajib diisi.', 'warning');
      return;
    }
    if (!plainDesc) {
      window.STPMApp.showToast('Deskripsi kegiatan wajib diisi.', 'warning');
      return;
    }

    isSubmitting = true;
    var btnSubmit = document.getElementById('btnSubmitDokumentasi');
    var progWrap = document.getElementById('uploadProgressWrapper');
    var progBar = document.getElementById('uploadProgressBar');
    var progText = document.getElementById('uploadProgressText');

    btnSubmit.disabled = true;
    if (progWrap) progWrap.classList.remove('d-none');

    function setUploadProgress(pct, msg) {
      var p = Math.min(100, Math.max(0, Math.round(pct)));
      if (progBar) {
        progBar.style.width = p + '%';
        progBar.textContent = p + '%';
      }
      if (progText) progText.textContent = msg;
    }

    try {
      var targetId = editKegiatanId;

      if (editKegiatanId) {
        setUploadProgress(10, 'Memperbarui informasi kegiatan...');
        await window.STMPApi.post('update_kegiatan', {
          id_kegiatan: editKegiatanId,
          nama_kegiatan: nama,
          tanggal_kegiatan: tanggal,
          deskripsi: deskripsiHtml
        }, { auth: true });
      } else {
        setUploadProgress(10, 'Menyimpan informasi kegiatan & membuat folder Google Drive...');
        var createRes = await window.STMPApi.post('create_kegiatan', {
          nama_kegiatan: nama,
          tanggal_kegiatan: tanggal,
          deskripsi: deskripsiHtml
        }, { auth: true });
        targetId = createRes.data.ID_Kegiatan;
      }

      // Upload foto WebP satu per satu secara bertahap
      var failedUploads = [];
      for (var i = 0; i < queuedPhotos.length; i++) {
        var photo = queuedPhotos[i];
        var seq = existingPhotos.length + i + 1;
        var pct = 15 + Math.round(((i) / Math.max(1, queuedPhotos.length)) * 80);
        setUploadProgress(pct, 'Mengunggah foto ' + (i + 1) + ' dari ' + queuedPhotos.length + ' (' + photo.webpName + ')...');

        try {
          await window.STMPApi.post('upload_foto', {
            id_kegiatan: targetId,
            nama_file: 'foto_' + String(seq).padStart(3, '0') + '.webp',
            base64_data: photo.base64,
            urutan_foto: seq
          }, { auth: true, timeoutMs: 60000 });
        } catch (upErr) {
          failedUploads.push(photo.originalName + ': ' + upErr.message);
        }
      }

      setUploadProgress(100, 'Proses selesai!');

      if (failedUploads.length > 0) {
        window.STPMApp.showToast(
          'Kegiatan tersimpan, namun ' + failedUploads.length + ' foto gagal diunggah. Anda dapat mengunggah ulang pada halaman Edit.',
          'warning',
          'Upload Selesai Sebagian'
        );
      } else {
        window.STPMApp.showToast(
          editKegiatanId ? 'Dokumentasi kegiatan berhasil diperbarui.' : 'Dokumentasi kegiatan berhasil ditambahkan.',
          'success'
        );
      }

      setTimeout(function () {
        window.location.href = 'dokumentasi.html';
      }, 1100);

    } catch (err) {
      window.STPMApp.showToast(err.message, 'danger', 'Gagal Menyimpan');
      btnSubmit.disabled = false;
      isSubmitting = false;
    }
  }

  /**
   * Inisialisasi halaman Tambah / Edit Dokumentasi
   */
  async function initUploadPage() {
    var form = document.getElementById('formDokumentasi');
    if (!form) return;

    var admin = await window.STPMAuth.requireAdminSession();
    if (!admin) return;

    initRichTextEditor();

    var dropzone = document.getElementById('photoDropzone');
    var fileInput = document.getElementById('inputFotoFiles');

    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () { handleFilesSelected(fileInput.files); });

      dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
      dropzone.addEventListener('dragleave', function () {
        dropzone.classList.remove('dragover');
      });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        handleFilesSelected(e.dataTransfer.files);
      });
    }

    var qualitySlider = document.getElementById('inputWebpQuality');
    var qualityLabel = document.getElementById('labelWebpQuality');
    if (qualitySlider && qualityLabel) {
      qualitySlider.addEventListener('input', function () {
        qualityLabel.textContent = qualitySlider.value + '%';
      });
    }

    form.addEventListener('submit', handleFormSubmit);

    // Cek apakah mode Edit (?id=...)
    if (form.getAttribute('data-mode') === 'edit') {
      var params = new URLSearchParams(window.location.search);
      editKegiatanId = params.get('id');
      if (!editKegiatanId) {
        window.STPMApp.showToast('ID kegiatan tidak valid.', 'danger');
        window.location.href = 'dokumentasi.html';
        return;
      }

      try {
        var res = await window.STMPApi.post('public_detail', { id_kegiatan: editKegiatanId }, { auth: false });
        var keg = res.data.kegiatan;
        document.getElementById('inputNamaKegiatan').value = keg.Nama_Kegiatan || '';
        document.getElementById('inputTanggalKegiatan').value = keg.Tanggal_Kegiatan || '';
        document.getElementById('deskripsiEditor').innerHTML = window.STPMApp.sanitizeHtml(keg.Deskripsi || '');
        existingPhotos = res.data.fotos || [];
        renderExistingPhotosGrid();
      } catch (err) {
        window.STPMApp.showToast(err.message, 'danger', 'Gagal Memuat Data Edit');
      }
    } else {
      renderPreviewGrid();
    }
  }

  document.addEventListener('DOMContentLoaded', initUploadPage);

  return {
    handleFilesSelected: handleFilesSelected
  };
})();
