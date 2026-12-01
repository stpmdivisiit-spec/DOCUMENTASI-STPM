/**
 * ============================================================================
 * File: assets/js/dokumentasi.js
 * Fungsi: Logika halaman Admin Dashboard (statistik, grafik Chart.js bulanan &
 *         tahunan, log aktivitas, ubah password) serta halaman Manajemen
 *         Dokumentasi CRUD (tabel admin, filter, sort, modal detail, hapus).
 */

window.STPMAdminDocs = (function () {
  'use strict';

  var adminItems = [];
  var filteredItems = [];
  var deleteTargetId = null;
  var monthlyChartInstance = null;
  var yearlyChartInstance = null;

  /**
   * ============================================================================
   * DASHBOARD ADMINISTRATOR (admin/dashboard.html)
   * ============================================================================
   */
  async function initAdminDashboard() {
    var root = document.getElementById('adminDashboardRoot');
    if (!root) return;

    var admin = await window.STPMAuth.requireAdminSession();
    if (!admin) return;

    bindSecuritySettingsForms();

    try {
      var res = await window.STMPApi.post('admin_dashboard', {}, { auth: true });
      var d = res.data;

      document.getElementById('admStatTotalKegiatan').textContent = Number(d.stats.total_kegiatan || 0).toLocaleString('id-ID');
      document.getElementById('admStatTotalFoto').textContent = Number(d.stats.total_foto || 0).toLocaleString('id-ID');
      document.getElementById('admStatBulanIni').textContent = Number(d.stats.kegiatan_bulan_ini || 0).toLocaleString('id-ID');
      document.getElementById('admStatTerbaru').textContent = Number(d.stats.dokumentasi_terbaru_count || 0).toLocaleString('id-ID');

      renderMonthlyChart(d.chart_bulanan);
      renderYearlyChart(d.chart_tahunan);
      renderRecentDocs(d.dokumentasi_terbaru || []);
      renderActivityLogs(d.log_aktivitas || []);
    } catch (err) {
      window.STPMApp.showToast(err.message, 'danger', 'Gagal Memuat Dashboard');
    }
  }

  function renderMonthlyChart(chartData) {
    var ctx = document.getElementById('chartDokumentasiBulanan');
    if (!ctx || !window.Chart || !chartData) return;

    var yearLabel = document.getElementById('chartBulananYear');
    if (yearLabel) yearLabel.textContent = chartData.tahun || '';

    if (monthlyChartInstance) monthlyChartInstance.destroy();
    monthlyChartInstance = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: chartData.labels || [],
        datasets: [{
          label: 'Jumlah Kegiatan',
          backgroundColor: 'rgba(0, 97, 242, 0.85)',
          hoverBackgroundColor: 'rgba(0, 97, 242, 1)',
          borderColor: '#0061f2',
          data: chartData.data || []
        }]
      },
      options: {
        maintainAspectRatio: false,
        legend: { display: false },
        scales: {
          yAxes: [{
            ticks: { beginAtZero: true, precision: 0 },
            gridLines: { color: 'rgb(234, 236, 244)', drawBorder: false }
          }],
          xAxes: [{
            gridLines: { display: false }
          }]
        }
      }
    });
  }

  function renderYearlyChart(chartData) {
    var ctx = document.getElementById('chartDokumentasiTahunan');
    if (!ctx || !window.Chart || !chartData) return;

    if (yearlyChartInstance) yearlyChartInstance.destroy();
    yearlyChartInstance = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: chartData.labels && chartData.labels.length ? chartData.labels : [String(new Date().getFullYear())],
        datasets: [{
          label: 'Total Kegiatan per Tahun',
          lineTension: 0.3,
          backgroundColor: 'rgba(0, 172, 105, 0.08)',
          borderColor: 'rgba(0, 172, 105, 1)',
          pointRadius: 4,
          pointBackgroundColor: 'rgba(0, 172, 105, 1)',
          data: chartData.data && chartData.data.length ? chartData.data : [0]
        }]
      },
      options: {
        maintainAspectRatio: false,
        legend: { display: false },
        scales: {
          yAxes: [{
            ticks: { beginAtZero: true, precision: 0 }
          }]
        }
      }
    });
  }

  function renderRecentDocs(items) {
    var listEl = document.getElementById('admRecentDocsList');
    if (!listEl) return;

    if (!items.length) {
      listEl.innerHTML = '<div class="text-muted small py-3 text-center">Belum ada dokumentasi terbaru.</div>';
      return;
    }

    var html = '<div class="list-group list-group-flush">';
    items.forEach(function (item) {
      html +=
        '<a href="edit-dokumentasi.html?id=' + encodeURIComponent(item.ID_Kegiatan) + '" class="list-group-item list-group-item-action px-0 d-flex justify-content-between align-items-center">' +
          '<div>' +
            '<div class="fw-semibold text-dark">' + window.STPMApp.escapeHtml(item.Nama_Kegiatan) + '</div>' +
            '<div class="small text-muted">' + window.STPMApp.formatTanggalIndo(item.Tanggal_Kegiatan) + '</div>' +
          '</div>' +
          '<span class="badge bg-primary-soft text-primary">' + (Number(item.Jumlah_Foto) || 0) + ' Foto</span>' +
        '</a>';
    });
    html += '</div>';
    listEl.innerHTML = html;
  }

  function renderActivityLogs(logs) {
    var tbody = document.getElementById('admActivityLogTbody');
    if (!tbody) return;

    if (!logs.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted small py-3">Belum ada log aktivitas.</td></tr>';
      return;
    }

    var html = '';
    logs.forEach(function (l) {
      var badge = String(l.Status || '').toUpperCase() === 'BERHASIL'
        ? '<span class="badge bg-success-soft text-success">Berhasil</span>'
        : '<span class="badge bg-danger-soft text-danger">Gagal</span>';
      html +=
        '<tr>' +
          '<td class="small text-nowrap">' + window.STPMApp.escapeHtml(l.Timestamp || '-') + '</td>' +
          '<td class="small fw-semibold">' + window.STPMApp.escapeHtml(l.Aktivitas || '-') + '</td>' +
          '<td class="small text-muted">' + window.STPMApp.escapeHtml(l.Keterangan || '-') + '</td>' +
          '<td class="text-center">' + badge + '</td>' +
        '</tr>';
    });
    tbody.innerHTML = html;
  }

  function bindSecuritySettingsForms() {
    var formAdmPwd = document.getElementById('formChangeAdminPassword');
    if (formAdmPwd) {
      formAdmPwd.addEventListener('submit', async function (e) {
        e.preventDefault();
        var oldP = document.getElementById('inputOldAdminPwd').value;
        var newP = document.getElementById('inputNewAdminPwd').value;
        try {
          await window.STMPApi.post('change_password', { old_password: oldP, new_password: newP }, { auth: true });
          formAdmPwd.reset();
          window.STPMApp.showToast('Password administrator berhasil diperbarui.', 'success');
        } catch (err) {
          window.STPMApp.showToast(err.message, 'danger');
        }
      });
    }

    var formDlPwd = document.getElementById('formUpdateDownloadPassword');
    if (formDlPwd) {
      formDlPwd.addEventListener('submit', async function (e) {
        e.preventDefault();
        var newDlP = document.getElementById('inputNewDownloadPwd').value;
        try {
          await window.STMPApi.post('update_download_password', { new_download_password: newDlP }, { auth: true });
          formDlPwd.reset();
          window.STPMApp.showToast('Password download tanpa watermark berhasil diperbarui.', 'success');
        } catch (err) {
          window.STPMApp.showToast(err.message, 'danger');
        }
      });
    }
  }

  /**
   * ============================================================================
   * MANAJEMEN DOKUMENTASI CRUD (admin/dokumentasi.html)
   * ============================================================================
   */
  async function initAdminDocsPage() {
    var tbody = document.getElementById('adminDocsTbody');
    if (!tbody) return;

    var admin = await window.STPMAuth.requireAdminSession();
    if (!admin) return;

    ['admFilterSearch', 'admFilterTanggal', 'admFilterUpload', 'admFilterSort'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(id === 'admFilterSearch' ? 'input' : 'change', applyAdminFilters);
    });

    var btnReset = document.getElementById('btnAdmResetFilter');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        document.getElementById('admFilterSearch').value = '';
        document.getElementById('admFilterTanggal').value = '';
        document.getElementById('admFilterUpload').value = '';
        document.getElementById('admFilterSort').value = 'terbaru';
        applyAdminFilters();
      });
    }

    var btnConfirmDelete = document.getElementById('btnConfirmDeleteKegiatan');
    if (btnConfirmDelete) {
      btnConfirmDelete.addEventListener('click', executeDeleteKegiatan);
    }

    await loadAdminDocsTable();
  }

  async function loadAdminDocsTable() {
    var tbody = document.getElementById('adminDocsTbody');
    if (!tbody) return;

    tbody.innerHTML =
      '<tr><td colspan="8" class="text-center py-5">' +
        '<div class="spinner-border text-primary mb-2"></div>' +
        '<div class="small text-muted">Memuat daftar dokumentasi...</div>' +
      '</td></tr>';

    try {
      var res = await window.STMPApi.post('admin_list', {}, { auth: true });
      adminItems = res.data.items || [];
      applyAdminFilters();
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-danger py-4">' + window.STPMApp.escapeHtml(err.message) + '</td></tr>';
      window.STPMApp.showToast(err.message, 'danger');
    }
  }

  function applyAdminFilters() {
    var search = (document.getElementById('admFilterSearch')?.value || '').trim().toLowerCase();
    var tglKegiatan = (document.getElementById('admFilterTanggal')?.value || '').trim();
    var tglUpload = (document.getElementById('admFilterUpload')?.value || '').trim();
    var sort = (document.getElementById('admFilterSort')?.value || 'terbaru');

    filteredItems = adminItems.filter(function (item) {
      if (search && String(item.Nama_Kegiatan || '').toLowerCase().indexOf(search) === -1) return false;
      if (tglKegiatan && String(item.Tanggal_Kegiatan || '') !== tglKegiatan) return false;
      if (tglUpload && String(item.Created_At || '').substring(0, 10) !== tglUpload) return false;
      return true;
    });

    filteredItems.sort(function (a, b) {
      var da = String(a.Tanggal_Kegiatan || '');
      var db = String(b.Tanggal_Kegiatan || '');
      return sort === 'terlama' ? da.localeCompare(db) : db.localeCompare(da);
    });

    renderAdminDocsTable();
  }

  function renderAdminDocsTable() {
    var tbody = document.getElementById('adminDocsTbody');
    var info = document.getElementById('admTableInfo');
    if (!tbody) return;

    if (!filteredItems.length) {
      tbody.innerHTML =
        '<tr><td colspan="8" class="text-center py-5 text-muted">' +
          'Belum ada data dokumentasi kegiatan yang cocok dengan filter.' +
        '</td></tr>';
      if (info) info.textContent = 'Menampilkan 0 data';
      return;
    }

    var html = '';
    filteredItems.forEach(function (item, idx) {
      var id = window.STPMApp.escapeHtml(item.ID_Kegiatan);
      var nama = window.STPMApp.escapeHtml(item.Nama_Kegiatan);
      var jml = Number(item.Jumlah_Foto) || 0;
      var statusBadge = jml > 0
        ? '<span class="badge bg-success-soft text-success">Lengkap</span>'
        : '<span class="badge bg-warning-soft text-warning">Belum Ada Foto</span>';

      html +=
        '<tr>' +
          '<td class="text-center fw-semibold">' + (idx + 1) + '</td>' +
          '<td class="fw-bold text-dark">' + nama + '</td>' +
          '<td class="text-nowrap">' + window.STPMApp.formatTanggalIndo(item.Tanggal_Kegiatan) + '</td>' +
          '<td class="text-center"><span class="badge bg-primary-soft text-primary">' + jml + ' Foto</span></td>' +
          '<td class="small text-nowrap">' + window.STPMApp.escapeHtml(item.Created_At || '-') + '</td>' +
          '<td class="small text-nowrap">' + window.STPMApp.escapeHtml(item.Updated_At || '-') + '</td>' +
          '<td class="text-center">' + statusBadge + '</td>' +
          '<td class="text-center text-nowrap">' +
            '<a href="../detail.html?id=' + encodeURIComponent(item.ID_Kegiatan) + '" target="_blank" class="btn btn-datatable btn-icon btn-transparent-dark me-1" title="Lihat Detail">' +
              '<i data-feather="eye"></i>' +
            '</a>' +
            '<a href="edit-dokumentasi.html?id=' + encodeURIComponent(item.ID_Kegiatan) + '" class="btn btn-datatable btn-icon btn-transparent-dark text-primary me-1" title="Edit">' +
              '<i data-feather="edit"></i>' +
            '</a>' +
            '<button type="button" class="btn btn-datatable btn-icon btn-transparent-dark text-danger btn-adm-delete" data-id="' + id + '" data-name="' + nama + '" title="Hapus">' +
              '<i data-feather="trash-2"></i>' +
            '</button>' +
          '</td>' +
        '</tr>';
    });

    tbody.innerHTML = html;
    if (info) info.textContent = 'Menampilkan ' + filteredItems.length + ' dokumentasi kegiatan';

    tbody.querySelectorAll('.btn-adm-delete').forEach(function (btn) {
      btn.addEventListener('click', function () {
        deleteTargetId = btn.getAttribute('data-id');
        var nameEl = document.getElementById('deleteModalKegiatanName');
        if (nameEl) nameEl.textContent = btn.getAttribute('data-name');
        var modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalConfirmDelete'));
        modal.show();
      });
    });

    window.STPMApp.refreshIcons();
  }

  async function executeDeleteKegiatan() {
    if (!deleteTargetId) return;
    var btn = document.getElementById('btnConfirmDeleteKegiatan');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Menghapus...';

    try {
      var res = await window.STMPApi.post('delete_kegiatan', { id_kegiatan: deleteTargetId }, { auth: true });
      bootstrap.Modal.getInstance(document.getElementById('modalConfirmDelete')).hide();
      window.STPMApp.showToast(res.message || 'Kegiatan berhasil dihapus.', 'success');
      await loadAdminDocsTable();
    } catch (err) {
      window.STPMApp.showToast(err.message, 'danger', 'Gagal Menghapus');
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Ya, Hapus Permanen';
      deleteTargetId = null;
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initAdminDashboard();
    initAdminDocsPage();
  });

  return {
    loadAdminDocsTable: loadAdminDocsTable
  };
})();
