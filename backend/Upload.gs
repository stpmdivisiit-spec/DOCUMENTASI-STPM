/**
 * ============================================================================
 * File: Upload.gs
 * Fungsi: Menerima foto hasil konversi WebP dari frontend secara bertahap,
 *         menyimpan ke Google Drive, dan mencatat metadata ke Sheet FOTO.
 */

/**
 * Mengunggah satu file foto WebP untuk kegiatan tertentu
 * Dipanggil secara bertahap (sequential) oleh frontend agar aman dari batas timeout/payload GAS.
 */
function handleUploadFoto(payload, currentAdmin) {
  var idKegiatan = String(payload.id_kegiatan || '').trim();
  var fileName = String(payload.nama_file || '').trim();
  var base64Data = String(payload.base64_data || '');
  var urutanFoto = parseInt(payload.urutan_foto, 10) || 1;

  if (!idKegiatan) {
    return jsonResponse(false, 'ID kegiatan wajib diisi.', null, 400);
  }
  if (!base64Data) {
    return jsonResponse(false, 'Data foto Base64 kosong.', null, 400);
  }

  return withScriptLock(function() {
    // 1. Cari kegiatan & folder Drive-nya
    var kegSheet = getSheetByNameSafe('KEGIATAN');
    var kegRowIdx = findRowIndexById(kegSheet, 1, idKegiatan);
    if (kegRowIdx <= 1) {
      return jsonResponse(false, 'Kegiatan tidak ditemukan.', null, 404);
    }

    var kegVals = kegSheet.getRange(kegRowIdx, 1, 1, 9).getValues()[0];
    var namaKegiatan = kegVals[1];
    var tanggalKegiatan = normalizeDateString(kegVals[2]);
    var folderId = kegVals[5];

    // 2. Cek batas maksimal 20 foto per kegiatan
    var existingFotos = readAllRows('FOTO').filter(function(f) {
      return String(f.ID_Kegiatan) === idKegiatan;
    });
    if (existingFotos.length >= APP_CONFIG.MAX_PHOTOS_PER_ACTIVITY) {
      return jsonResponse(false, 'Batas maksimal ' + APP_CONFIG.MAX_PHOTOS_PER_ACTIVITY + ' foto per kegiatan telah tercapai.', null, 400);
    }

    // 3. Pastikan folder Drive masih ada
    if (!folderId) {
      var newFolder = createActivityFolder(tanggalKegiatan, idKegiatan, namaKegiatan);
      folderId = newFolder.getId();
      kegSheet.getRange(kegRowIdx, 6).setValue(folderId);
    }

    // 4. Penamaan file terstruktur: foto_001.webp, foto_002.webp, dst.
    var seqNum = existingFotos.length + 1;
    var padded = (seqNum < 10 ? '00' : (seqNum < 100 ? '0' : '')) + seqNum;
    var finalName = fileName && /\.webp$/i.test(fileName) ? fileName : ('foto_' + padded + '.webp');

    // 5. Simpan ke Google Drive
    var saved = saveWebpToDrive(folderId, finalName, base64Data);

    // 6. Catat ke Sheet FOTO
    var idFoto = generateId('FTO');
    var now = getNowWita();
    var fotoSheet = getSheetByNameSafe('FOTO');
    fotoSheet.appendRow([
      idFoto,
      idKegiatan,
      saved.fileName,
      saved.fileId,
      'image/webp',
      saved.sizeBytes,
      urutanFoto || seqNum,
      now
    ]);

    // 7. Sinkronisasi Jumlah_Foto di Sheet KEGIATAN
    var totalFoto = syncJumlahFotoKegiatan(idKegiatan);

    logAktivitas(
      currentAdmin.id_admin,
      'UPLOAD_FOTO',
      'Mengunggah ' + saved.fileName + ' (' + Math.round(saved.sizeBytes / 1024) + ' KB) ke ' + idKegiatan,
      'BERHASIL'
    );

    return jsonResponse(true, 'Foto berhasil diunggah.', {
      ID_Foto: idFoto,
      ID_Kegiatan: idKegiatan,
      Nama_File: saved.fileName,
      Format_File: 'image/webp',
      Ukuran_File: saved.sizeBytes,
      Urutan_Foto: urutanFoto || seqNum,
      Jumlah_Foto: totalFoto
    }, 201);
  });
}
