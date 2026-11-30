# PSB Online Sekolah IAS Al-Jannah

Aplikasi Penerimaan Siswa Baru (PSB) Online resmi untuk **Sekolah IAS Al-Jannah** mencakup jenjang **Pra Dasar**, **SD**, **SMP**, dan **SMA**.

## Fitur Utama
- **Halaman Publik & Informasi Kuota Real-Time**: Landing page responsif dengan tema Light/Dark Mode, informasi unit pendidikan, jadwal/jalur pendaftaran, rincian biaya, pengumuman sekolah, dan statistik kuota terverifikasi.
- **Pendaftaran Multi-Step (5 Tahap + Ringkasan)**:
  1. Pembuatan Akun Orang Tua (Email, Username unik, Password tervalidasi).
  2. Jalur Pendaftaran & Sumber Informasi PSB.
  3. Data Calon Peserta Didik (perhitungan umur otomatis, multi-pilihan Pra Dasar termasuk Inklusi, siswa berkebutuhan khusus, siswa pindahan).
  4. Data Ayah & Ibu dengan validasi format telepon Indonesia.
  5. Upload Bukti Pembayaran (Transfer Bank BSI a.n. Yayasan Masdalifah `7325237621`, kalkulasi biaya otomatis + tambahan Inklusi Rp200.000, preview JPG/PNG/PDF maksimal 5 MB).
- **Dashboard Orang Tua**: Beranda ringkasan anak terdaftar, edit profil/password di Info Akun, menu F1 Pendaftaran (detail, edit data, upload ulang bukti bila ditolak, cetak formulir, serta cetak & unduh PDF Nota Pembayaran yang membedakan status *Menunggu Verifikasi* dan *Terverifikasi / Lunas*).
- **Dashboard Administrator**: Statistik & grafik pendaftaran, pencarian & filter pendaftar, export CSV, verifikasi/penolakan bukti pembayaran dengan catatan & riwayat status, pengaturan kuota/biaya/jalur/pengumuman, serta manajemen akun pengguna.

## Mode Jalankan
- **Mode Preview Mandiri (Default tanpa kredensial eksternal)**: Berjalan langsung menggunakan backend Express (`/api/*`) dengan penyimpanan terstruktur di `./data/`, hashing password `scrypt`, sesi token `Bearer`, dan setup akun Admin perdana yang aman.
- **Mode Produksi Supabase**: Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di `.env` mengikuti panduan lengkap pada `SUPABASE_SETUP.md`.
