/**
 * ============================================================================
 * File: DriveService.gs
 * Fungsi: Pengelolaan struktur folder otomatis dan file foto WebP di Google Drive.
 * Struktur:
 *   DOCUMENTASI_STPM/
 *   └── YYYY/
 *       └── MM_NamaBulan/
 *           └── Kegiatan_<ID>_<Slug>/
 *               ├── foto_001.webp
 *               └── foto_002.webp
 * KEAMANAN: Folder dan file TIDAK dibagikan publik (tetap privat milik akun GAS).
 */

/**
 * Mengambil atau membuat folder root DOCUMENTASI_STPM
 */
function getOrCreateRootFolder() {
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('ROOT_FOLDER_ID');
  if (savedId) {
    try {
      var existing = DriveApp.getFolderById(savedId);
      if (!existing.isTrashed()) {
        return existing;
      }
    } catch (err) {
      Logger.log('Folder root tersimpan tidak ditemukan, membuat baru: ' + err.message);
    }
  }

  var folders = DriveApp.getFoldersByName(APP_CONFIG.ROOT_FOLDER_NAME);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(APP_CONFIG.ROOT_FOLDER_NAME);
  // Pastikan akses folder tetap privat
  folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty('ROOT_FOLDER_ID', folder.getId());
  return folder;
}

/**
 * Mengambil atau membuat subfolder di dalam parentFolder
 */
function getOrCreateSubFolder(parentFolder, folderName) {
  var iter = parentFolder.getFoldersByName(folderName);
  if (iter.hasNext()) {
    return iter.next();
  }
  var created = parentFolder.createFolder(folderName);
  return created;
}

/**
 * Membuat folder kegiatan otomatis berdasarkan Tahun -> Bulan -> ID & Nama Kegiatan
 */
function createActivityFolder(tanggalKegiatan, idKegiatan, namaKegiatan) {
  var root = getOrCreateRootFolder();
  var normDate = normalizeDateString(tanggalKegiatan) || normalizeDateString(new Date());
  var parts = normDate.split('-');
  var yearStr = parts[0] || String(new Date().getFullYear());
  var monthStr = getMonthFolderName(parts[1] || 1);

  var yearFolder = getOrCreateSubFolder(root, yearStr);
  var monthFolder = getOrCreateSubFolder(yearFolder, monthStr);

  var shortId = String(idKegiatan || '').split('-').pop() || '001';
  var activityFolderName = 'Kegiatan_' + shortId + '_' + slugifyName(namaKegiatan, 35);
  var activityFolder = getOrCreateSubFolder(monthFolder, activityFolderName);
  return activityFolder;
}

/**
 * Menyimpan file WebP dari string Base64 ke folder kegiatan di Google Drive
 */
function saveWebpToDrive(folderId, fileName, base64Data) {
  var folder = DriveApp.getFolderById(folderId);
  var cleanB64 = String(base64Data || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  var decoded = Utilities.base64Decode(cleanB64);

  if (decoded.length > APP_CONFIG.MAX_SINGLE_PHOTO_BYTES) {
    throw new Error('Ukuran file foto melebihi batas maksimum (' + Math.round(APP_CONFIG.MAX_SINGLE_PHOTO_BYTES / (1024 * 1024)) + ' MB).');
  }

  var safeName = String(fileName || 'foto.webp').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!/\.webp$/i.test(safeName)) {
    safeName = safeName.replace(/\.[^.]+$/, '') + '.webp';
  }

  var blob = Utilities.newBlob(decoded, 'image/webp', safeName);
  var file = folder.createFile(blob);

  return {
    fileId: file.getId(),
    fileName: file.getName(),
    sizeBytes: decoded.length,
    mimeType: 'image/webp'
  };
}

/**
 * Membaca file WebP dari Google Drive menjadi Base64 (tanpa mengekspos akses publik Drive)
 */
function readDriveFileAsBase64(fileId) {
  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    throw new Error('File foto sudah dihapus dari Google Drive.');
  }
  var blob = file.getBlob();
  return {
    base64: Utilities.base64Encode(blob.getBytes()),
    mimeType: blob.getContentType() || 'image/webp',
    fileName: file.getName(),
    sizeBytes: blob.getBytes().length
  };
}

/**
 * Memindahkan file foto ke Trash Google Drive
 */
function trashDriveFileSafe(fileId) {
  if (!fileId) return false;
  try {
    var file = DriveApp.getFileById(fileId);
    file.setTrashed(true);
    return true;
  } catch (err) {
    Logger.log('Gagal menghapus file Drive (' + fileId + '): ' + err.message);
    return false;
  }
}

/**
 * Memindahkan folder kegiatan beserta isinya ke Trash Google Drive
 */
function trashDriveFolderSafe(folderId) {
  if (!folderId) return false;
  try {
    var folder = DriveApp.getFolderById(folderId);
    folder.setTrashed(true);
    return true;
  } catch (err) {
    Logger.log('Gagal menghapus folder Drive (' + folderId + '): ' + err.message);
    return false;
  }
}
