/**
 * ============================================================================
 * File: assets/js/frontend.js
 * Fungsi: Mengelola seluruh halaman publik:
 *   - index.html (Dashboard Dokumentasi + Statistik + Tabel Dinamis + Modal)
 *   - dokumentasi.html (Katalog / Daftar Dokumentasi Publik)
 *   - detail.html (Halaman Detail Kegiatan dengan Slider & Tombol Download)
 *   - Search, Filter Tanggal/Bulan/Tahun, Sorting, Pagination
 *   - Modal Lihat Dokumentasi (maks 20 foto, lazy loading, rasio proporsional)
 */

window.STPMFrontend = (function () {
  'use strict';

  var allItems = [];
  var filteredItems = [];
  var currentPage = 1;
  var pageSize = 10;
  var sortState = { field: 'Tanggal_Kegiatan', dir: 'desc' };

  // Cache preview foto (ID_Foto -> dataUrl) agar lazy loading cepat & hemat kuota GAS
  var photoPreviewCache = {};
  var activeModalPhotos = [];
  var activeSlideIndex = 0;
  var activeModalKegiatan = null;

  /**
   * Memuat statistik & daftar dokumentasi publik dari Google Apps Script
   */
  async function loadPublicDashboard() {
    var tbody = document.getElementById('publicDocsTbody');
    if (tbody) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="text-center py-5">' +
          '<div class="spinner-border text-primary mb-2" role="status"></div>' +
          '<div class="small text-muted">Memuat data dokumentasi dari server...</div>' +
        '</td></tr>';
    }

    try {
      var results = await Promise.all([
        window.STMPApi.post('public_stats', {}, { auth: false }),
        window.STMPApi.post('public_list', {}, { auth: false })
      ]);

      renderPublicStats(results[0].data);
      populateYearFilter(results[1].data.available_years || []);
      allItems = results[1].data.items || [];
      applyFiltersAndRender();
    } catch (err) {
      renderErrorState(tbody, err.message);
      window.STPMApp.showToast(err.message, 'danger', 'Gagal Memuat Data');
    }
  }

  function renderPublicStats(stats) {
    if (!stats) return;
    var elKeg = document.getElementById('statTotalKegiatan');
    var elFoto = document.getElementById('statTotalFoto');
    var elLatestTitle = document.getElementById('statLatestTitle');
    var elLatestDate = document.getElementById('statLatestDate');

    if (elKeg) elKeg.textContent = Number(stats.total_kegiatan || 0).toLocaleString('id-ID');
    if (elFoto) elFoto.textContent = Number(stats.total_foto || 0).toLocaleString('id-ID');
    if (stats.dokumentasi_terbaru) {
      if (elLatestTitle) elLatestTitle.textContent = stats.dokumentasi_terbaru.Nama_Kegiatan;
      if (elLatestDate) elLatestDate.textContent = window.STPMApp.formatTanggalIndo(stats.dokumentasi_terbaru.Tanggal_Kegiatan);
    } else {
      if (elLatestTitle) elLatestTitle.textContent = 'Belum ada dokumentasi';
      if (elLatestDate) elLatestDate.textContent = '-';
    }
  }

  function populateYearFilter(years) {
    var select = document.getElementById('filterTahun');
    if (!select) return;
    var currentVal = select.value;
    var html = '<option value="">Semua Tahun</option>';
    years.forEach(function (y) {
      html += '<option value="' + window.STPMApp.escapeHtml(y) + '">' + window.STPMApp.escapeHtml(y) + '</option>';
    });
    select.innerHTML = html;
    if (currentVal) select.value = currentVal;
  }

  /**
   * Filter, search, sort & pagination di sisi klien (dinamis tanpa reload)
   */
  function applyFiltersAndRender() {
    var search = (document.getElementById('filterSearch')?.value || '').trim().toLowerCase();
    var tanggal = (document.getElementById('filterTanggal')?.value || '').trim();
    var bulan = (document.getElementById('filterBulan')?.value || '').trim();
    var tahun = (document.getElementById('filterTahun')?.value || '').trim();
    var sizeEl = document.getElementById('filterPageSize');
    if (sizeEl) pageSize = parseInt(sizeEl.value, 10) || 10;

    filteredItems = allItems.filter(function (item) {
      var d = String(item.Tanggal_Kegiatan || '');
      if (search) {
        var hay = (String(item.Nama_Kegiatan || '') + ' ' + String(item.Deskripsi_Singkat || '')).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      if (tanggal && d !== tanggal) return false;
      if (tahun && d.substring(0, 4) !== tahun) return false;
      if (bulan) {
        var pad = bulan.length === 1 ? '0' + bulan : bulan;
        if (d.substring(5, 7) !== pad) return false;
      }
      return true;
    });

    filteredItems.sort(function (a, b) {
      var f = sortState.field;
      var dir = sortState.dir === 'asc' ? 1 : -1;
      if (f === 'Jumlah_Foto') {
        return ((Number(a.Jumlah_Foto) || 0) - (Number(b.Jumlah_Foto) || 0)) * dir;
      }
      return String(a[f] || '').localeCompare(String(b[f] || '')) * dir;
    });

    var totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
    if (currentPage > totalPages) currentPage = 1;

    renderPublicTable();
    renderPagination(totalPages);
  }

  function renderPublicTable() {
    var tbody = document.getElementById('publicDocsTbody');
    var infoEl = document.getElementById('tableDataInfo');
    if (!tbody) return;

    if (filteredItems.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="7">' +
          '<div class="stpm-empty-state">' +
            '<img src="assets/img/illustrations/data-report.svg" alt="Kosong" />' +
            '<h6 class="fw-bold text-dark">Belum Ada Dokumentasi Ditemukan</h6>' +
            '<p class="small mb-0">Coba ubah kata kunci pencarian atau reset filter periode kegiatan.</p>' +
          '</div>' +
        '</td></tr>';
      if (infoEl) infoEl.textContent = 'Menampilkan 0 dari 0 dokumentasi kegiatan';
      return;
    }

    var startIdx = (currentPage - 1) * pageSize;
    var endIdx = Math.min(startIdx + pageSize, filteredItems.length);
    var pageSlice = filteredItems.slice(startIdx, endIdx);

    var rowsHtml = '';
    pageSlice.forEach(function (item, i) {
      var rowNum = startIdx + i + 1;
      var escId = window.STPMApp.escapeHtml(item.ID_Kegiatan);
      var escName = window.STPMApp.escapeHtml(item.Nama_Kegiatan);
      var escDesc = window.STPMApp.escapeHtml(item.Deskripsi_Singkat || '-');
      var tgl = window.STPMApp.formatTanggalIndo(item.Tanggal_Kegiatan);
      var jml = Number(item.Jumlah_Foto) || 0;

      rowsHtml +=
        '<tr>' +
          '<td class="text-center fw-semibold">' + rowNum + '</td>' +
          '<td>' +
            '<a href="detail.html?id=' + encodeURIComponent(item.ID_Kegiatan) + '" class="fw-bold text-dark text-decoration-none">' +
              escName +
            '</a>' +
          '</td>' +
          '<td class="text-nowrap">' + tgl + '</td>' +
          '<td class="text-center"><span class="badge bg-primary-soft text-primary">' + jml + ' Foto</span></td>' +
          '<td><div class="stpm-desc-truncate small text-muted">' + escDesc + '</div></td>' +
          '<td class="text-center text-nowrap">' +
            '<button type="button" class="btn btn-sm btn-outline-primary btn-view-doc" data-id="' + escId + '">' +
              '<i data-feather="eye" class="me-1" style="width:14px;height:14px;"></i>Lihat' +
            '</button>' +
          '</td>' +
          '<td class="text-center text-nowrap">' +
            '<button type="button" class="btn btn-sm btn-success btn-dl-doc" data-id="' + escId + '" data-name="' + escName + '" ' + (jml === 0 ? 'disabled' : '') + '>' +
              '<i data-feather="download" class="me-1" style="width:14px;height:14px;"></i>Download' +
            '</button>' +
          '</td>' +
        '</tr>';
    });

    tbody.innerHTML = rowsHtml;
    if (infoEl) {
      infoEl.textContent =
        'Menampilkan ' + (startIdx + 1) + ' - ' + endIdx + ' dari ' + filteredItems.length + ' dokumentasi kegiatan';
    }

    tbody.querySelectorAll('.btn-view-doc').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDokumentasiModal(btn.getAttribute('data-id'));
      });
    });

    tbody.querySelectorAll('.btn-dl-doc').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.STPMDownload.openDownloadModal(btn.getAttribute('data-id'), btn.getAttribute('data-name'));
      });
    });

    window.STPMApp.refreshIcons();
  }

  function renderPagination(totalPages) {
    var pagEl = document.getElementById('tablePagination');
    if (!pagEl) return;

    var html = '';
    html += '<li class="page-item ' + (currentPage === 1 ? 'disabled' : '') + '">' +
      '<button class="page-link" data-page="' + (currentPage - 1) + '">&laquo;</button></li>';

    for (var p = 1; p <= totalPages; p++) {
      if (totalPages > 7 && Math.abs(p - currentPage) > 2 && p !== 1 && p !== totalPages) {
        if (p === 2 || p === totalPages - 1) {
          html += '<li class="page-item disabled"><span class="page-link">...</span></li>';
        }
        continue;
      }
      html += '<li class="page-item ' + (p === currentPage ? 'active' : '') + '">' +
        '<button class="page-link" data-page="' + p + '">' + p + '</button></li>';
    }

    html += '<li class="page-item ' + (currentPage === totalPages ? 'disabled' : '') + '">' +
      '<button class="page-link" data-page="' + (currentPage + 1) + '">&raquo;</button></li>';

    pagEl.innerHTML = html;
    pagEl.querySelectorAll('button[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var next = parseInt(btn.getAttribute('data-page'), 10);
        if (!isNaN(next) && next >= 1 && next <= totalPages) {
          currentPage = next;
          renderPublicTable();
          renderPagination(totalPages);
        }
      });
    });
  }

  function renderErrorState(tbody, msg) {
    if (!tbody) return;
    tbody.innerHTML =
      '<tr><td colspan="7">' +
        '<div class="stpm-empty-state">' +
          '<h6 class="fw-bold text-danger">Gagal Memuat Dokumentasi</h6>' +
          '<p class="small text-muted mb-3">' + window.STPMApp.escapeHtml(msg) + '</p>' +
          '<button type="button" class="btn btn-sm btn-primary" onclick="window.STPMFrontend.loadPublicDashboard()">Coba Muat Ulang</button>' +
        '</div>' +
      '</td></tr>';
  }

  /**
   * ============================================================================
   * MODAL LIHAT DOKUMENTASI (Carousel maks 20 foto + Lazy Loading + Deskripsi)
   * ============================================================================
   */
  async function openDokumentasiModal(idKegiatan) {
    var modalEl = document.getElementById('modalLihatDokumentasi');
    if (!modalEl) return;

    var modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    var titleEl = document.getElementById('viewModalTitle');
    var dateEl = document.getElementById('viewModalDate');
    var descEl = document.getElementById('viewModalDesc');
    var stageEl = document.getElementById('viewCarouselStage');
    var thumbsEl = document.getElementById('viewCarouselThumbs');
    var dlBtn = document.getElementById('btnModalDownloadDoc');

    if (titleEl) titleEl.textContent = 'Memuat dokumentasi...';
    if (dateEl) dateEl.textContent = '';
    if (descEl) descEl.innerHTML = '<div class="text-muted small">Memuat deskripsi kegiatan...</div>';
    if (stageEl) {
      stageEl.innerHTML =
        '<div class="text-center text-white py-5">' +
          '<div class="spinner-border text-light mb-2"></div>' +
          '<div class="small">Mengambil data dokumentasi...</div>' +
        '</div>';
    }
    if (thumbsEl) thumbsEl.innerHTML = '';
    if (dlBtn) dlBtn.disabled = true;

    modal.show();

    try {
      var res = await window.STMPApi.post('public_detail', { id_kegiatan: idKegiatan }, { auth: false });
      var keg = res.data.kegiatan;
      var fotos = (res.data.fotos || []).slice(0, window.STPM_CONFIG.UPLOAD.MAX_PHOTOS);

      activeModalKegiatan = keg;
      activeModalPhotos = fotos;
      activeSlideIndex = 0;

      if (titleEl) titleEl.textContent = keg.Nama_Kegiatan;
      if (dateEl) dateEl.textContent = window.STPMApp.formatTanggalIndo(keg.Tanggal_Kegiatan);
      if (descEl) descEl.innerHTML = window.STPMApp.sanitizeHtml(keg.Deskripsi || '<p>-</p>');

      if (dlBtn) {
        dlBtn.disabled = fotos.length === 0;
        dlBtn.onclick = function () {
          modal.hide();
          window.STPMDownload.openDownloadModal(keg.ID_Kegiatan, keg.Nama_Kegiatan);
        };
      }

      renderCarouselControls();
      if (fotos.length > 0) {
        await showSlide(0);
      } else if (stageEl) {
        stageEl.innerHTML = '<div class="text-white-50 py-5 small">Belum ada foto pada kegiatan ini.</div>';
      }
    } catch (err) {
      if (stageEl) {
        stageEl.innerHTML = '<div class="text-danger py-5 px-3 text-center">' + window.STPMApp.escapeHtml(err.message) + '</div>';
      }
      window.STPMApp.showToast(err.message, 'danger');
    }
  }

  function renderCarouselControls() {
    var thumbsEl = document.getElementById('viewCarouselThumbs');
    var prevBtn = document.getElementById('btnCarouselPrev');
    var nextBtn = document.getElementById('btnCarouselNext');

    if (prevBtn) {
      prevBtn.disabled = activeModalPhotos.length <= 1;
      prevBtn.onclick = function () {
        var nextIdx = (activeSlideIndex - 1 + activeModalPhotos.length) % activeModalPhotos.length;
        showSlide(nextIdx);
      };
    }
    if (nextBtn) {
      nextBtn.disabled = activeModalPhotos.length <= 1;
      nextBtn.onclick = function () {
        var nextIdx = (activeSlideIndex + 1) % activeModalPhotos.length;
        showSlide(nextIdx);
      };
    }

    if (!thumbsEl) return;
    if (activeModalPhotos.length <= 1) {
      thumbsEl.innerHTML = '';
      return;
    }

    var html = '';
    activeModalPhotos.forEach(function (f, idx) {
      html +=
        '<button type="button" class="stpm-thumb-btn ' + (idx === 0 ? 'active' : '') + '" data-slide="' + idx + '" title="Foto ' + (idx + 1) + '">' +
          '<div class="d-flex align-items-center justify-content-center h-100 text-white-50 small" id="thumbSlot_' + idx + '">' + (idx + 1) + '</div>' +
        '</button>';
    });
    thumbsEl.innerHTML = html;

    thumbsEl.querySelectorAll('.stpm-thumb-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showSlide(parseInt(btn.getAttribute('data-slide'), 10));
      });
    });
  }

  /**
   * Lazy loading foto per slide dengan cache memori sesi
   */
  async function fetchPhotoPreviewLazy(idFoto) {
    if (photoPreviewCache[idFoto]) {
      return photoPreviewCache[idFoto];
    }
    var res = await window.STMPApi.post('get_photo_preview', { id_foto: idFoto }, { auth: false });
    var dataUrl = res.data && res.data.dataUrl ? res.data.dataUrl : '';
    if (dataUrl) {
      photoPreviewCache[idFoto] = dataUrl;
    }
    return dataUrl;
  }

  async function showSlide(index) {
    if (!activeModalPhotos.length) return;
    activeSlideIndex = index;
    var foto = activeModalPhotos[index];
    var stageEl = document.getElementById('viewCarouselStage');
    var counterText = (index + 1) + ' / ' + activeModalPhotos.length;

    // Tandai indikator thumbnail aktif
    document.querySelectorAll('#viewCarouselThumbs .stpm-thumb-btn').forEach(function (btn, i) {
      btn.classList.toggle('active', i === index);
    });

    if (stageEl) {
      stageEl.innerHTML =
        '<span class="stpm-carousel-counter">' + counterText + '</span>' +
        '<div class="text-center text-white py-5">' +
          '<div class="spinner-border spinner-border-sm text-light mb-2"></div>' +
          '<div class="small">Memuat foto ' + counterText + '...</div>' +
        '</div>';
    }

    try {
      var dataUrl = await fetchPhotoPreviewLazy(foto.ID_Foto);
      // Pastikan pengguna belum berpindah slide saat async selesai
      if (activeSlideIndex !== index) return;

      if (stageEl) {
        stageEl.innerHTML =
          '<span class="stpm-carousel-counter">' + counterText + '</span>' +
          '<img src="' + dataUrl + '" alt="' + window.STPMApp.escapeHtml(foto.Nama_File) + '" loading="lazy" />';
      }

      var thumbSlot = document.getElementById('thumbSlot_' + index);
      if (thumbSlot) {
        thumbSlot.outerHTML = '<img src="' + dataUrl + '" alt="Foto ' + (index + 1) + '" loading="lazy" />';
      }

      // Preload halus slide berikutnya di latar belakang
      var nextIdx = (index + 1) % activeModalPhotos.length;
      if (nextIdx !== index && !photoPreviewCache[activeModalPhotos[nextIdx].ID_Foto]) {
        fetchPhotoPreviewLazy(activeModalPhotos[nextIdx].ID_Foto).then(function (nextUrl) {
          var nextSlot = document.getElementById('thumbSlot_' + nextIdx);
          if (nextSlot && nextUrl) {
            nextSlot.outerHTML = '<img src="' + nextUrl + '" alt="Foto ' + (nextIdx + 1) + '" loading="lazy" />';
          }
        }).catch(function () {});
      }
    } catch (err) {
      if (stageEl) {
        stageEl.innerHTML =
          '<span class="stpm-carousel-counter">' + counterText + '</span>' +
          '<div class="text-warning small p-4 text-center">Gagal memuat foto: ' + window.STPMApp.escapeHtml(err.message) + '</div>';
      }
    }
  }

  /**
   * Halaman Detail Standalone (detail.html?id=...)
   */
  async function initDetailPage() {
    var container = document.getElementById('detailPageRoot');
    if (!container) return;

    var params = new URLSearchParams(window.location.search);
    var id = params.get('id');
    if (!id) {
      container.innerHTML = '<div class="alert alert-warning">ID kegiatan tidak ditemukan pada URL.</div>';
      return;
    }

    try {
      var res = await window.STMPApi.post('public_detail', { id_kegiatan: id }, { auth: false });
      var keg = res.data.kegiatan;
      var fotos = (res.data.fotos || []).slice(0, window.STPM_CONFIG.UPLOAD.MAX_PHOTOS);

      activeModalKegiatan = keg;
      activeModalPhotos = fotos;
      activeSlideIndex = 0;

      document.title = keg.Nama_Kegiatan + ' - ' + window.STPM_CONFIG.APP_NAME;
      document.getElementById('detailTitle').textContent = keg.Nama_Kegiatan;
      document.getElementById('detailDate').textContent = window.STPMApp.formatTanggalIndo(keg.Tanggal_Kegiatan);
      document.getElementById('detailPhotoCount').textContent = fotos.length + ' Foto';
      document.getElementById('detailDesc').innerHTML = window.STPMApp.sanitizeHtml(keg.Deskripsi || '<p>-</p>');

      var btnDl = document.getElementById('btnDetailDownload');
      if (btnDl) {
        btnDl.disabled = fotos.length === 0;
        btnDl.addEventListener('click', function () {
          window.STPMDownload.openDownloadModal(keg.ID_Kegiatan, keg.Nama_Kegiatan);
        });
      }

      renderCarouselControls();
      if (fotos.length > 0) {
        await showSlide(0);
      } else {
        var stage = document.getElementById('viewCarouselStage');
        if (stage) stage.innerHTML = '<div class="text-white-50 py-5 small">Belum ada foto pada kegiatan ini.</div>';
      }
    } catch (err) {
      container.innerHTML = '<div class="alert alert-danger">' + window.STPMApp.escapeHtml(err.message) + '</div>';
    }
  }

  /**
   * Bind event filter, sorting & reset
   */
  function initPublicEvents() {
    if (document.getElementById('detailPageRoot')) {
      initDetailPage();
      return;
    }
    if (!document.getElementById('publicDocsTbody')) return;

    ['filterSearch', 'filterTanggal', 'filterBulan', 'filterTahun', 'filterPageSize'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var evt = id === 'filterSearch' ? 'input' : 'change';
      el.addEventListener(evt, function () {
        currentPage = 1;
        applyFiltersAndRender();
      });
    });

    var btnReset = document.getElementById('btnResetFilters');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        ['filterSearch', 'filterTanggal', 'filterBulan', 'filterTahun'].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = '';
        });
        currentPage = 1;
        applyFiltersAndRender();
      });
    }

    document.querySelectorAll('th.sortable[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var field = th.getAttribute('data-sort');
        if (sortState.field === field) {
          sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
        } else {
          sortState.field = field;
          sortState.dir = 'asc';
        }
        applyFiltersAndRender();
      });
    });

    loadPublicDashboard();
  }

  document.addEventListener('DOMContentLoaded', initPublicEvents);

  return {
    loadPublicDashboard: loadPublicDashboard,
    openDokumentasiModal: openDokumentasiModal
  };
})();
