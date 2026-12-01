/**
 * ============================================================================
 * File: Dokumentasi.gs
 * Fungsi: Endpoint publik (daftar kegiatan, detail, statistik) serta endpoint
 *         CRUD administrator (dashboard, create, update, delete kegiatan & foto).
 */

/**
 * Daftar dokumentasi kegiatan untuk halaman publik (dengan filter & sorting)
 */
function handlePublicList(params) {
  var kegiatanList = readAllRows('KEGIATAN');
  var search = String(params.search || '').trim().toLowerCase();
  var tanggal = String(params.tanggal || '').trim();
  var bulan = String(params.bulan || '').trim();
  var tahun = String(params.tahun || '').trim();
  var sort = String(params.sort || 'terbaru').trim().toLowerCase();

  var filtered = kegiatanList.filter(function(item) {
    var normDate = normalizeDateString(item.Tanggal_Kegiatan);
    if (search) {
      var hay = (String(item.Nama_Kegiatan || '') + ' ' + stripHtmlTags(item.Deskripsi)).toLowerCase();
      if (hay.indexOf(search) === -1) return false;
    }
    if (tanggal && normDate !== tanggal) return false;
    if (tahun && normDate.substring(0, 4) !== tahun) return false;
    if (bulan) {
      var padBulan = bulan.length === 1 ? '0' + bulan : bulan;
      if (normDate.substring(5, 7) !== padBulan) return false;
    }
    return true;
  });

  filtered.sort(function(a, b) {
    var da = normalizeDateString(a.Tanggal_Kegiatan) || String(a.Created_At || '');
    var db = normalizeDateString(b.Tanggal_Kegiatan) || String(b.Created_At || '');
    if (sort === 'terlama') return da.localeCompare(db);
    if (sort === 'nama_asc') return String(a.Nama_Kegiatan || '').localeCompare(String(b.Nama_Kegiatan || ''));
    if (sort === 'nama_desc') return String(b.Nama_Kegiatan || '').localeCompare(String(a.Nama_Kegiatan || ''));
    return db.localeCompare(da);
  });

  // Format data publik (jangan ekspos Folder_ID internal)
  var items = filtered.map(function(item) {
    var plainDesc = stripHtmlTags(item.Deskripsi);
    return {
      ID_Kegiatan: item.ID_Kegiatan,
      Nama_Kegiatan: item.Nama_Kegiatan,
      Tanggal_Kegiatan: normalizeDateString(item.Tanggal_Kegiatan),
      Deskripsi_Singkat: plainDesc.length > 140 ? plainDesc.substring(0, 137) + '...' : plainDesc,
      Deskripsi: item.Deskripsi,
      Jumlah_Foto: Number(item.Jumlah_Foto) || 0,
      Created_At: item.Created_At,
      Updated_At: item.Updated_At
    };
  });

  // Daftar tahun unik untuk dropdown filter
  var tahunSet = {};
  kegiatanList.forEach(function(k) {
    var y = normalizeDateString(k.Tanggal_Kegiatan).substring(0, 4);
    if (/^\d{4}$/.test(y)) tahunSet[y] = true;
  });
  var availableYears = Object.keys(tahunSet).sort(function(a, b) { return b.localeCompare(a); });

  return jsonResponse(true, 'Data dokumentasi berhasil dimuat.', {
    items: items,
    total: items.length,
    available_years: availableYears
  }, 200);
}

/**
 * Detail satu kegiatan beserta daftar metadata foto (tanpa mengekspos URL publik Drive)
 */
function handlePublicDetail(params) {
  var idKegiatan = String(params.id_kegiatan || params.id || '').trim();
  if (!idKegiatan) {
    return jsonResponse(false, 'ID kegiatan wajib diisi.', null, 400);
  }

  var kegiatanList = readAllRows('KEGIATAN');
  var kegiatan = null;
  for (var i = 0; i < kegiatanList.length; i++) {
    if (String(kegiatanList[i].ID_Kegiatan) === idKegiatan) {
      kegiatan = kegiatanList[i];
      break;
    }
  }
  if (!kegiatan) {
    return jsonResponse(false, 'Dokumentasi kegiatan tidak ditemukan.', null, 404);
  }

  var fotos = readAllRows('FOTO')
    .filter(function(f) { return String(f.ID_Kegiatan) === idKegiatan; })
    .sort(function(a, b) { return (Number(a.Urutan_Foto) || 0) - (Number(b.Urutan_Foto) || 0); })
    .slice(0, APP_CONFIG.MAX_PHOTOS_PER_ACTIVITY)
    .map(function(f) {
      return {
        ID_Foto: f.ID_Foto,
        ID_Kegiatan: f.ID_Kegiatan,
        Nama_File: f.Nama_File,
        Format_File: f.Format_File || 'image/webp',
        Ukuran_File: Number(f.Ukuran_File) || 0,
        Urutan_Foto: Number(f.Urutan_Foto) || 0,
        Created_At: f.Created_At
      };
    });

  return jsonResponse(true, 'Detail kegiatan berhasil dimuat.', {
    kegiatan: {
      ID_Kegiatan: kegiatan.ID_Kegiatan,
      Nama_Kegiatan: kegiatan.Nama_Kegiatan,
      Tanggal_Kegiatan: normalizeDateString(kegiatan.Tanggal_Kegiatan),
      Deskripsi: kegiatan.Deskripsi,
      Jumlah_Foto: fotos.length,
      Created_At: kegiatan.Created_At,
      Updated_At: kegiatan.Updated_At
    },
    fotos: fotos
  }, 200);
}

/**
 * Statistik ringkas untuk halaman publik
 */
function handlePublicStats() {
  var kegiatanList = readAllRows('KEGIATAN');
  var fotoList = readAllRows('FOTO');

  var sorted = kegiatanList.slice().sort(function(a, b) {
    return normalizeDateString(b.Tanggal_Kegiatan).localeCompare(normalizeDateString(a.Tanggal_Kegiatan));
  });

  var latest = sorted.length > 0 ? {
    ID_Kegiatan: sorted[0].ID_Kegiatan,
    Nama_Kegiatan: sorted[0].Nama_Kegiatan,
    Tanggal_Kegiatan: normalizeDateString(sorted[0].Tanggal_Kegiatan),
    Jumlah_Foto: Number(sorted[0].Jumlah_Foto) || 0
  } : null;

  return jsonResponse(true, 'Statistik publik dimuat.', {
    total_kegiatan: kegiatanList.length,
    total_foto: fotoList.length,
    dokumentasi_terbaru: latest
  }, 200);
}

/**
 * Statistik lengkap + grafik bulanan/tahunan + log aktivitas untuk Dashboard Admin
 */
function handleAdminDashboard(currentAdmin) {
  var kegiatanList = readAllRows('KEGIATAN');
  var fotoList = readAllRows('FOTO');
  var logList = readAllRows('LOG_AKTIVITAS');

  var nowYM = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM');
  var nowYear = nowYM.substring(0, 4);

  var kegiatanBulanIni = 0;
  var perBulan = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var perTahunMap = {};

  kegiatanList.forEach(function(k) {
    var d = normalizeDateString(k.Tanggal_Kegiatan);
    if (d.substring(0, 7) === nowYM) kegiatanBulanIni++;
    var y = d.substring(0, 4);
    var m = parseInt(d.substring(5, 7), 10);
    if (y === nowYear && m >= 1 && m <= 12) {
      perBulan[m - 1]++;
    }
    if (/^\d{4}$/.test(y)) {
      perTahunMap[y] = (perTahunMap[y] || 0) + 1;
    }
  });

  var terbaru = kegiatanList.slice().sort(function(a, b) {
    return String(b.Created_At || '').localeCompare(String(a.Created_At || ''));
  }).slice(0, 5).map(function(k) {
    return {
      ID_Kegiatan: k.ID_Kegiatan,
      Nama_Kegiatan: k.Nama_Kegiatan,
      Tanggal_Kegiatan: normalizeDateString(k.Tanggal_Kegiatan),
      Jumlah_Foto: Number(k.Jumlah_Foto) || 0,
      Created_At: k.Created_At
    };
  });

  var recentLogs = logList.slice().reverse().slice(0, 15);

  return jsonResponse(true, 'Dashboard admin dimuat.', {
    stats: {
      total_kegiatan: kegiatanList.length,
      total_foto: fotoList.length,
      kegiatan_bulan_ini: kegiatanBulanIni,
      dokumentasi_terbaru_count: terbaru.length
    },
    chart_bulanan: {
      tahun: nowYear,
      labels: NAMA_BULAN_ID,
      data: perBulan
    },
    chart_tahunan: {
      labels: Object.keys(perTahunMap).sort(),
      data: Object.keys(perTahunMap).sort().map(function(y) { return perTahunMap[y]; })
    },
    dokumentasi_terbaru: terbaru,
    log_aktivitas: recentLogs
  }, 200);
}

/**
 * Daftar dokumentasi untuk tabel manajemen Admin (lengkap dengan Created_At, Updated_At, Status)
 */
function handleAdminList(params, currentAdmin) {
  var res = handlePublicList(params);
  var parsed = JSON.parse(res.getContent());
  if (parsed.success && parsed.data && parsed.data.items) {
    parsed.data.items = parsed.data.items.map(function(item) {
      item.Status = item.Jumlah_Foto > 0 ? 'Lengkap' : 'Belum Ada Foto';
      return item;
    });
  }
  return jsonResponse(parsed.success, parsed.message, parsed.data, parsed.status);
}

/**
 * CREATE: Tambah dokumentasi kegiatan baru (metadata + buat folder Drive otomatis)
 */
function handleCreateKegiatan(payload, currentAdmin) {
  var nama = String(payload.nama_kegiatan || '').trim();
  var tanggal = normalizeDateString(payload.tanggal_kegiatan);
  var deskripsiRaw = String(payload.deskripsi || '').trim();

  if (!nama || nama.length < 3) {
    return jsonResponse(false, 'Nama kegiatan wajib diisi (minimal 3 karakter).', null, 400);
  }
  if (!tanggal) {
    return jsonResponse(false, 'Tanggal kegiatan wajib diisi dengan format YYYY-MM-DD.', null, 400);
  }
  if (!stripHtmlTags(deskripsiRaw)) {
    return jsonResponse(false, 'Deskripsi kegiatan wajib diisi.', null, 400);
  }

  var deskripsiSafe = sanitizeHtmlServer(deskripsiRaw);

  return withScriptLock(function() {
    var idKegiatan = generateId('KEG');
    var folder = createActivityFolder(tanggal, idKegiatan, nama);
    var now = getNowWita();

    var sheet = getSheetByNameSafe('KEGIATAN');
    sheet.appendRow([
      idKegiatan,
      nama,
      tanggal,
      deskripsiSafe,
      0,
      folder.getId(),
      now,
      now,
      currentAdmin.id_admin
    ]);

    logAktivitas(currentAdmin.id_admin, 'CREATE_KEGIATAN', 'Menambah kegiatan: ' + nama + ' (' + idKegiatan + ')', 'BERHASIL');

    return jsonResponse(true, 'Kegiatan berhasil dibuat. Silakan lanjutkan unggah foto.', {
      ID_Kegiatan: idKegiatan,
      Nama_Kegiatan: nama,
      Tanggal_Kegiatan: tanggal,
      Deskripsi: deskripsiSafe,
      Jumlah_Foto: 0,
      Created_At: now
    }, 201);
  });
}

/**
 * UPDATE: Ubah metadata kegiatan yang sudah ada
 */
function handleUpdateKegiatan(payload, currentAdmin) {
  var idKegiatan = String(payload.id_kegiatan || '').trim();
  var nama = String(payload.nama_kegiatan || '').trim();
  var tanggal = normalizeDateString(payload.tanggal_kegiatan);
  var deskripsiRaw = String(payload.deskripsi || '').trim();

  if (!idKegiatan) return jsonResponse(false, 'ID kegiatan wajib diisi.', null, 400);
  if (!nama || nama.length < 3) return jsonResponse(false, 'Nama kegiatan wajib diisi (minimal 3 karakter).', null, 400);
  if (!tanggal) return jsonResponse(false, 'Tanggal kegiatan wajib diisi.', null, 400);
  if (!stripHtmlTags(deskripsiRaw)) return jsonResponse(false, 'Deskripsi kegiatan wajib diisi.', null, 400);

  var deskripsiSafe = sanitizeHtmlServer(deskripsiRaw);

  return withScriptLock(function() {
    var sheet = getSheetByNameSafe('KEGIATAN');
    var rowIdx = findRowIndexById(sheet, 1, idKegiatan);
    if (rowIdx <= 1) {
      return jsonResponse(false, 'Kegiatan tidak ditemukan.', null, 404);
    }

    var now = getNowWita();
    sheet.getRange(rowIdx, 2).setValue(nama);
    sheet.getRange(rowIdx, 3).setValue(tanggal);
    sheet.getRange(rowIdx, 4).setValue(deskripsiSafe);
    sheet.getRange(rowIdx, 8).setValue(now);

    logAktivitas(currentAdmin.id_admin, 'UPDATE_KEGIATAN', 'Memperbarui kegiatan: ' + nama + ' (' + idKegiatan + ')', 'BERHASIL');

    return jsonResponse(true, 'Data kegiatan berhasil diperbarui.', {
      ID_Kegiatan: idKegiatan,
      Nama_Kegiatan: nama,
      Tanggal_Kegiatan: tanggal,
      Deskripsi: deskripsiSafe,
      Updated_At: now
    }, 200);
  });
}

/**
 * DELETE: Hapus kegiatan beserta seluruh foto terkait di Sheet FOTO & Google Drive
 */
function handleDeleteKegiatan(payload, currentAdmin) {
  var idKegiatan = String(payload.id_kegiatan || '').trim();
  if (!idKegiatan) {
    return jsonResponse(false, 'ID kegiatan wajib diisi.', null, 400);
  }

  return withScriptLock(function() {
    var kegSheet = getSheetByNameSafe('KEGIATAN');
    var kegRowIdx = findRowIndexById(kegSheet, 1, idKegiatan);
    if (kegRowIdx <= 1) {
      return jsonResponse(false, 'Kegiatan tidak ditemukan.', null, 404);
    }

    var kegRowValues = kegSheet.getRange(kegRowIdx, 1, 1, 9).getValues()[0];
    var namaKegiatan = kegRowValues[1];
    var folderId = kegRowValues[5];

    // 1. Hapus semua foto terkait di Sheet FOTO & Drive
    var fotoSheet = getSheetByNameSafe('FOTO');
    var lastFotoRow = fotoSheet.getLastRow();
    var deletedFotoCount = 0;
    if (lastFotoRow > 1) {
      var fotoValues = fotoSheet.getRange(2, 1, lastFotoRow - 1, 8).getValues();
      // Hapus dari bawah ke atas agar indeks baris tidak bergeser
      for (var i = fotoValues.length - 1; i >= 0; i--) {
        if (String(fotoValues[i][1]) === idKegiatan) {
          trashDriveFileSafe(fotoValues[i][3]);
          fotoSheet.deleteRow(i + 2);
          deletedFotoCount++;
        }
      }
    }

    // 2. Hapus folder kegiatan di Drive
    trashDriveFolderSafe(folderId);

    // 3. Hapus baris di Sheet KEGIATAN
    kegSheet.deleteRow(kegRowIdx);

    logAktivitas(
      currentAdmin.id_admin,
      'DELETE_KEGIATAN',
      'Menghapus kegiatan "' + namaKegiatan + '" (' + idKegiatan + ') beserta ' + deletedFotoCount + ' foto.',
      'BERHASIL'
    );

    return jsonResponse(true, 'Dokumentasi kegiatan beserta ' + deletedFotoCount + ' foto berhasil dihapus.', {
      ID_Kegiatan: idKegiatan,
      deleted_photos: deletedFotoCount
    }, 200);
  });
}

/**
 * Hapus satu foto tertentu saat proses edit kegiatan
 */
function handleDeleteFoto(payload, currentAdmin) {
  var idFoto = String(payload.id_foto || '').trim();
  if (!idFoto) {
    return jsonResponse(false, 'ID foto wajib diisi.', null, 400);
  }

  return withScriptLock(function() {
    var fotoSheet = getSheetByNameSafe('FOTO');
    var rowIdx = findRowIndexById(fotoSheet, 1, idFoto);
    if (rowIdx <= 1) {
      return jsonResponse(false, 'Foto tidak ditemukan.', null, 404);
    }

    var rowVals = fotoSheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
    var idKegiatan = rowVals[1];
    var namaFile = rowVals[2];
    var driveFileId = rowVals[3];

    trashDriveFileSafe(driveFileId);
    fotoSheet.deleteRow(rowIdx);
    var remaining = syncJumlahFotoKegiatan(idKegiatan);

    logAktivitas(currentAdmin.id_admin, 'DELETE_FOTO', 'Menghapus foto ' + namaFile + ' (' + idFoto + ').', 'BERHASIL');

    return jsonResponse(true, 'Foto berhasil dihapus.', {
      ID_Foto: idFoto,
      ID_Kegiatan: idKegiatan,
      Jumlah_Foto: remaining
    }, 200);
  });
}
