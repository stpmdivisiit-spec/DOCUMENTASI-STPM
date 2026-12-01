# Sistem Informasi Rekapitulasi dan Dokumentasi Kegiatan STPM Santa Ursula Ende

Sistem berbasis **HTML5, CSS3, Bootstrap 5 (SB Admin Pro v2.0.4), dan Vanilla JavaScript** untuk frontend statis (**GitHub Pages**) yang terintegrasi penuh dengan **Google Apps Script (Backend API)**, **Google Spreadsheet (Database 4 Sheet)**, dan **Google Drive (Penyimpanan Foto WebP Privat)**.

---

## 1. Arsitektur Sistem

- **Frontend Publik (`index.html`, `dokumentasi.html`, `detail.html`)**:
  - Menampilkan statistik dokumentasi, tabel dinamis (pencarian, filter tanggal/bulan/tahun, sorting, pagination), modal lihat dokumentasi (maksimal 20 foto dengan *lazy loading* & rasio proporsional), serta fitur download **PNG dalam ZIP** (mode ber-watermark `"DOKUMENTASI STPM SANTA URSULA"` langsung, dan mode tanpa watermark dengan validasi password di server).
- **Admin Dashboard (`admin/`)**:
  - Autentikasi aman melalui Google Apps Script (Salted SHA-256 + token sesi HMAC-SHA256 berbatas waktu 4 jam + rate limiting anti brute-force).
  - Dashboard statistik, grafik bulanan & tahunan (Chart.js), daftar dokumentasi terbaru, log aktivitas administrator, dan pengaturan ganti password admin & password download.
  - Manajemen CRUD lengkap dengan Rich Text Editor (sanitasi anti-XSS ganda di frontend & backend) dan **konversi foto otomatis ke WebP** melalui HTML Canvas API sebelum diunggah bertahap ke Google Drive.
- **Backend API (`backend/*.gs`)**:
  - Seluruh permintaan POST dikirim menggunakan `Content-Type: text/plain;charset=utf-8` untuk menghindari kendala CORS preflight pada Web App Google Apps Script.
  - Pemrosesan upload dan download dilakukan bertahap (per foto) untuk menghindari batas timeout eksekusi (6 menit) dan batas payload Google Apps Script.
  - Operasi tulis Spreadsheet dilindungi `LockService` agar aman dari akses bersamaan.

---

## 2. Struktur Database Google Spreadsheet

Otomatis dibuat oleh fungsi `setupSistem()` di `backend/Code.gs`:

1. **`KEGIATAN`**: `ID_Kegiatan`, `Nama_Kegiatan`, `Tanggal_Kegiatan`, `Deskripsi`, `Jumlah_Foto`, `Folder_ID`, `Created_At`, `Updated_At`, `Created_By`
2. **`FOTO`**: `ID_Foto`, `ID_Kegiatan`, `Nama_File`, `Drive_File_ID`, `Format_File`, `Ukuran_File`, `Urutan_Foto`, `Created_At`
3. **`ADMIN`**: `ID_Admin`, `Username`, `Password_Hash`, `Nama_Admin`, `Role`, `Status_Akun`, `Created_At`, `Last_Login`
4. **`LOG_AKTIVITAS`**: `ID_Log`, `ID_Admin`, `Aktivitas`, `Keterangan`, `Timestamp`, `Status`

## 3. Struktur Folder Google Drive (Privat)

```text
DOCUMENTASI_STPM/
└── 2026/
    └── 12_Desember/
        └── Kegiatan_<ID>_<Nama_Kegiatan>/
            ├── foto_001.webp
            ├── foto_002.webp
            └── ...
```

Folder dan seluruh foto dipertahankan dalam mode **Private** (tidak dibagikan publik).

---

## 4. Panduan Instalasi & Konfigurasi

### Langkah 1: Siapkan Google Spreadsheet & Google Apps Script
1. Buat sebuah **Google Spreadsheet** baru di Google Drive (misalnya beri nama `DB_DOKUMENTASI_STPM_SANTA_URSULA`).
2. Buka menu **Extensions > Apps Script**.
3. Di editor Apps Script, buat 9 file script dengan nama persis berikut lalu salin seluruh isi kode dari folder `backend/`:
   - `Code.gs`
   - `Utilities.gs`
   - `Security.gs`
   - `SpreadsheetService.gs`
   - `DriveService.gs`
   - `Auth.gs`
   - `Dokumentasi.gs`
   - `Upload.gs`
   - `Download.gs`
4. Simpan proyek (`Ctrl + S`).

### Langkah 2: Jalankan Inisialisasi Awal (`setupSistem`)
1. Di editor Apps Script, pilih fungsi **`setupSistem`** pada dropdown fungsi di bagian atas, lalu klik **Run**.
2. Berikan izin akses (Google Sheets & Google Drive) saat diminta.
3. Buka **Execution Log** untuk melihat:
   - `Spreadsheet ID` & `Root Folder ID`
   - Akun admin awal: `admin@stpmsantaursula.ac.id` / `AdminSTPM#2026`
   - Password download tanpa watermark awal: `STPM@Dokumentasi2026`
4. **WAJIB**: Segera ubah kedua password tersebut melalui menu **Keamanan & Password** di Dashboard Administrator setelah login pertama.

### Langkah 3: Deploy Web App Google Apps Script
1. Klik **Deploy > New deployment**.
2. Pilih tipe **Web app**.
3. Isi deskripsi (misalnya `v1.0.0 Produksi`).
4. **Execute as**: `Me` (akun pemilik Drive & Spreadsheet).
5. **Who has access**: `Anyone` (agar halaman publik GitHub Pages dapat memanggil API; seluruh endpoint admin tetap terkunci token HMAC di sisi server).
6. Klik **Deploy** dan salin **Web App URL** (`https://script.google.com/macros/s/.../exec`).

### Langkah 4: Konfigurasi Frontend & Deploy ke GitHub Pages
1. Buka file `config/app-config.js`.
2. Ganti nilai `API_BASE_URL` dengan **Web App URL** hasil Langkah 3.
3. Unggah seluruh isi folder `DOCUMENTASI-STPM/` (kecuali folder `backend/` bila ingin dipisah, atau biarkan di repo privat/publik karena tidak mengandung rahasia apa pun) ke repository GitHub.
4. Aktifkan **GitHub Pages** pada menu **Settings > Pages** (branch `main`, folder `/ (root)`).

---

## 5. Ringkasan Endpoint API (`POST` JSON via `text/plain`)

| Action | Akses | Fungsi |
| :--- | :--- | :--- |
| `public_stats` | Publik | Total kegiatan, total foto, dan dokumentasi terbaru |
| `public_list` | Publik | Daftar kegiatan (mendukung search, tanggal, bulan, tahun, sort) |
| `public_detail` | Publik | Detail 1 kegiatan + daftar metadata foto (maks 20) |
| `get_photo_preview` | Publik | Mengambil Base64 WebP untuk carousel lazy loading |
| `init_download` | Publik / Password | Validasi mode `watermark` atau `clean` (password + rate limit), terbitkan `download_token` |
| `get_photo_blob` | `download_token` | Mengambil blob WebP bertahap untuk konversi PNG + ZIP |
| `login` / `logout` / `verify_session` | Publik / Token | Autentikasi admin + pencabutan token sesi |
| `admin_dashboard` | Admin Token | Statistik admin, grafik bulanan/tahunan, log aktivitas |
| `admin_list` | Admin Token | Daftar kegiatan untuk tabel CRUD |
| `create_kegiatan` / `update_kegiatan` / `delete_kegiatan` | Admin Token | CRUD metadata kegiatan & pembersihan folder Drive |
| `upload_foto` / `delete_foto` | Admin Token | Unggah foto WebP bertahap (maks 20) & hapus foto |
| `change_password` / `update_download_password` | Admin Token | Ubah password admin & password download tanpa watermark |

---

## 6. Checklist Pengujian Produksi
- [ ] **Publik**: Statistik termuat, pencarian & filter tanggal/bulan/tahun responsif, modal carousel maks 20 foto proporsional di desktop & smartphone.
- [ ] **Download**: Mode watermark langsung menghasilkan ZIP berisi foto PNG dengan watermark `"DOKUMENTASI STPM SANTA URSULA"`; mode tanpa watermark menolak password salah, memblokir setelah 5x gagal, dan menghasilkan PNG asli jika benar.
- [ ] **Admin & Keamanan**: Endpoint CRUD menolak permintaan tanpa token; token kedaluwarsa/logout otomatis memblokir akses; upload > 20 foto atau format non-gambar ditolak; konversi WebP menampilkan ukuran sebelum/sesudah & % hemat; hapus kegiatan ikut memindahkan folder & foto di Drive ke Trash.
