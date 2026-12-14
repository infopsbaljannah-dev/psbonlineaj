# PANDUAN INSTALASI DAN INTEGRASI SUPABASE — PSB IAS AL-JANNAH

Panduan langkah demi langkah ini menjelaskan cara menghubungkan aplikasi **PSB Online Sekolah IAS Al-Jannah** dengan layanan **Supabase** (PostgreSQL, Supabase Authentication, dan Supabase Storage) secara aman untuk lingkungan lokal maupun produksi.

---

## 1. Cara Membuat Akun Supabase
1. Buka situs resmi [https://supabase.com](https://supabase.com).
2. Klik tombol **Start your project** atau **Sign Up**.
3. Daftar menggunakan akun GitHub resmi sekolah atau email institusi (mis. `infopsbaljannah@gmail.com`).
4. Lakukan verifikasi email bila diminta.

## 2. Cara Membuat Project Baru
1. Setelah masuk ke Dashboard Supabase, klik **New Project**.
2. Pilih Organization (atau buat organization baru bernama `Sekolah IAS Al-Jannah`).
3. Isi detail project:
   - **Name**: `psb-ias-aljannah`
   - **Database Password**: Buat password yang kuat dan simpan di password manager sekolah.
   - **Region**: Pilih **Southeast Asia (Singapore)** (`ap-southeast-1`) agar latensi paling rendah untuk pengguna di Indonesia.
4. Klik **Create new project** dan tunggu ±1–2 menit hingga proses provisioning selesai.

## 3. Cara Mendapatkan Project URL
1. Pada sidebar kiri Dashboard Supabase, pilih **Project Settings** (ikon gerigi) → **API** (atau **Data API**).
2. Pada bagian **Project URL**, salin URL yang muncul (format: `https://xxxxxxxxxxxx.supabase.co`).

## 4. Cara Mendapatkan Anon/Public Key
1. Masih di halaman **Project Settings** → **API**.
2. Pada bagian **Project API keys**, salin key berlabel **`anon` `public`**.
3. **PENTING**: Jangan pernah menyalin atau meletakkan **`service_role`** key ke kode frontend (`VITE_*`) atau repository Git.

## 5. Cara Mengatur Environment Variables
1. Duplikasi file `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi variabel berikut di `.env`:
   ```env
   VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_PUBLIC_KEY"
   ```
3. Apabila `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` diisi, aplikasi akan otomatis beralih dari mode server lokal ke mode **Supabase Full Production** (`Supabase Auth`, `PostgreSQL RLS`, dan `Supabase Storage`).

## 6. Cara Membuat Seluruh Tabel Database
File skema lengkap telah tersedia di:
- `supabase/migrations/001_initial_schema.sql`

Tabel yang dibuat mencakup:
1. `profiles`
2. `parent_profiles`
3. `registrations`
4. `payments`
5. `payment_status_history`
6. `school_settings`
7. `school_quotas`
8. `registration_fees`
9. `announcements`

## 7. Cara Menjalankan SQL Migration & Seed Data
1. Di Dashboard Supabase, buka menu **SQL Editor** → klik **New query**.
2. Salin seluruh isi file `supabase/migrations/001_initial_schema.sql`, tempel ke editor, lalu klik **Run**.
3. Buat query baru, salin seluruh isi file `supabase/seed.sql`, tempel, lalu klik **Run** untuk mengisi tahun ajaran, kuota unit, rincian biaya formulir, dan pengumuman awal.

## 8. Cara Mengaktifkan RLS (Row Level Security)
Skrip `001_initial_schema.sql` secara otomatis mengaktifkan RLS pada seluruh tabel sensitif dengan perintah:
```sql
alter table public.profiles enable row level security;
alter table public.parent_profiles enable row level security;
alter table public.registrations enable row level security;
alter table public.payments enable row level security;
alter table public.payment_status_history enable row level security;
alter table public.school_settings enable row level security;
alter table public.school_quotas enable row level security;
alter table public.registration_fees enable row level security;
alter table public.announcements enable row level security;
```
Pastikan pada menu **Table Editor**, setiap tabel menampilkan status **RLS Enabled**.

## 9. Cara Membuat Seluruh RLS Policies
Seluruh policy sudah didefinisikan di dalam `001_initial_schema.sql`, meliputi:
- Orang tua hanya dapat membaca/memperbarui profil dan data pendaftaran miliknya sendiri (`auth.uid() = parent_user_id`).
- Orang tua **tidak dapat** mengubah status pembayaran menjadi `verified` atau `rejected` (policy hanya mengizinkan upload ulang saat `unpaid` / `rejected` menjadi `pending_verification`).
- Hanya akun dengan `role = 'admin'` dan `is_active = true` (dicek melalui fungsi `public.is_admin()`) yang dapat memverifikasi pembayaran, mengelola kuota, biaya, dan akun pengguna.
- Data publik halaman utama menggunakan fungsi `get_public_quota_stats()` yang hanya mengembalikan agregat angka tanpa PII siswa.

## 10. Cara Membuat Supabase Storage Bucket
Skrip `001_initial_schema.sql` sudah membuat bucket privat bernama **`payment-proofs`** dengan batas ukuran **5 MB** (`5242880` bytes) dan tipe file `image/jpeg`, `image/png`, `application/pdf`.
Jika ingin mengeceknya:
1. Buka menu **Storage** di Dashboard Supabase.
2. Pastikan bucket `payment-proofs` ada dan kolom **Public** bernilai **Off (Private)**.

## 11. Cara Mengatur Storage Policies
File bukti pembayaran disimpan dengan struktur path `<user_id>/<registration_number>-<timestamp>.<ext>`.
Policy pada `storage.objects` memastikan:
- Hanya pengguna terautentikasi yang dapat mengunggah ke folder miliknya sendiri (`(storage.foldername(name))[1] = auth.uid()::text`).
- Hanya pemilik folder atau admin yang dapat membuat *Signed URL* untuk melihat preview bukti pembayaran.

## 12. Cara Mengaktifkan Supabase Authentication
1. Buka **Authentication** → **Providers** → pastikan **Email** aktif (**Enabled**).
2. Buka **Authentication** → **URL Configuration**:
   - **Site URL**: isi dengan URL produksi aplikasi (mis. `https://psb.ias-aljannah.sch.id` atau `http://localhost:3000` saat pengembangan).
   - **Redirect URLs**: tambahkan `http://localhost:3000/**` dan `https://domain-anda.com/**` agar fitur **Lupa Password / Reset Password** berfungsi dengan benar.

## 13. Cara Mengatur Email Confirmation
1. Buka **Authentication** → **Providers** → **Email**.
2. Untuk produksi, aktifkan **Confirm email** dan atur template email di **Authentication** → **Email Templates** (sesuaikan nama pengirim menjadi *Panitia PSB Sekolah IAS Al-Jannah*).
3. Untuk pengujian cepat internal, Anda dapat menonaktifkan sementara **Confirm email** agar orang tua langsung login setelah menyelesaikan Step 1–5.

## 14. Cara Membuat Akun Administrator Secara Aman
Akun administrator **tidak pernah** dapat didaftarkan melalui halaman pendaftaran publik. Untuk menetapkan akun administrator (`admin psb aj` dan `admin1 psb`):
1. Daftarkan akun email admin melalui **Authentication** → **Users** → **Add user** (klik **Create new user**) di Dashboard Supabase:
   - Admin 1: `infopsbaljannah@gmail.com` (username `admin psb aj`)
   - Admin 2: `admin1psb@ias-aljannah.sch.id` (username `admin1 psb`)
2. Buka **SQL Editor** dan jalankan query berikut:
   ```sql
   insert into public.profiles (id, email, username, role, is_active)
   select
     u.id,
     lower(u.email),
     case
       when lower(u.email) = lower('infopsbaljannah@gmail.com') then 'admin psb aj'
       when lower(u.email) = lower('admin1psb@ias-aljannah.sch.id') then 'admin1 psb'
       else split_part(u.email, '@', 1)
     end,
     'admin',
     true
   from auth.users u
   where lower(u.email) in (
     lower('infopsbaljannah@gmail.com'),
     lower('admin1psb@ias-aljannah.sch.id')
   )
   on conflict (id) do update
   set role = 'admin', username = excluded.username, is_active = true;
   ```
3. Verifikasi bahwa role sudah berubah menjadi `admin`:
   ```sql
   select id, email, username, role, is_active from public.profiles where role = 'admin';
   ```

## 15. Cara Menghubungkan Aplikasi dengan Supabase
File klien berada di `src/lib/supabaseClient.ts` dan adaptor database berada di `src/services/supabaseProvider.ts`. Aplikasi otomatis mendeteksi keberadaan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`:
```ts
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
```

## 16. Cara Menjalankan Aplikasi Secara Lokal
1. Instal seluruh dependensi:
   ```bash
   npm install
   ```
2. Jalankan server pengembangan pada port 3000:
   ```bash
   npm run dev
   ```
3. Buka `http://localhost:3000` di browser.

## 17. Cara Build Aplikasi
Untuk memastikan tidak ada error TypeScript dan menghasilkan bundle produksi:
```bash
npm run lint
npm run build
```

## 18. Cara Deploy Aplikasi ke Hosting
Anda dapat men-deploy ke **Vercel**, **Netlify**, atau **Cloud Run / VPS Node.js**:
- **Platform Static + SPA (Vercel/Netlify)** apabila `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` sudah terisi:
  1. Hubungkan repositori Git.
  2. Set Build Command: `npm run build`, Output Directory: `dist`.
  3. Tambahkan Environment Variables `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
- **Full-Stack Node.js (Cloud Run / VPS)**:
  1. Set environment variables di panel hosting.
  2. Jalankan `npm run build`, lalu jalankan server dengan `npm start`.

## 19. Cara Mengatasi Error yang Umum Terjadi
| Gejala Error | Penyebab Umum | Solusi |
|---|---|---|
| `permission denied for table school_settings` | Role `anon` / `authenticated` belum diberi hak `GRANT USAGE` & `GRANT SELECT` sebelum RLS dievaluasi | Jalankan blok `grant usage on schema public` & `grant select on public.school_settings ...` pada `001_initial_schema.sql` (atau template Fix di Admin → Database Supabase → SQL Editor) |
| `Cannot coerce the result to a single JSON object` | Tabel `school_settings` masih kosong (belum menjalankan `seed.sql`), atau akun di `auth.users` belum memiliki baris di `public.profiles` | Jalankan `seed.sql` serta blok backfill `insert into public.profiles ... from auth.users` di SQL Editor Supabase; aplikasi juga kini memakai `.maybeSingle()` |
| `Invalid login credentials` | Email belum dikonfirmasi atau password salah | Cek **Authentication → Users** dan pastikan email sudah confirmed atau reset password |
| `new row violates row-level security policy` | Policy RLS belum dijalankan atau `role` belum diset `admin` | Jalankan ulang bagian policy di `001_initial_schema.sql` dan pastikan `profiles.role = 'admin'` |
| Gagal upload bukti pembayaran (`403` / `413`) | Ukuran file > 5 MB, format bukan JPG/PNG/PDF, atau path tidak diawali `auth.uid()` | Pastikan file <= 5 MB, format valid, dan user sudah terautentikasi |
| Nomor pendaftaran duplikat | Menggunakan input manual atau query client | Gunakan RPC `create_registration_with_payment` yang memanfaatkan `nextval('registration_number_seq')` |
| Reset password mengarah ke halaman 404 | Redirect URL belum didaftarkan di Supabase | Tambahkan domain aplikasi ke **Authentication → URL Configuration → Redirect URLs** |
