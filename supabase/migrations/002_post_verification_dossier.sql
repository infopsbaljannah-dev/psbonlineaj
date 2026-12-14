-- ============================================================================
-- PSB ONLINE SEKOLAH IAS AL-JANNAH — MIGRASI 002: KELENGKAPAN DATA, KESEHATAN,
-- DOKUMEN PERSYARATAN & PERBAIKAN LOGIN ORANG TUA
-- Aman dijalankan berulang (idempotent) di Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Tambah kolom data lengkap orang tua pada parent_profiles
alter table public.parent_profiles
  add column if not exists extended_profile jsonb not null default '{}'::jsonb;

-- 2. Tabel data lengkap siswa & kesehatan pasca-verifikasi (1-to-1 dengan registrations)
create table if not exists public.student_dossiers (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  student_extended jsonb not null default '{}'::jsonb,
  health_profile jsonb not null default '{}'::jsonb,
  post_verification_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_student_dossiers_updated on public.student_dossiers;
create trigger trg_student_dossiers_updated
before update on public.student_dossiers
for each row execute function public.set_updated_at();

-- 3. Tabel dokumen persyaratan siswa (Pas Foto, KK, KTP Ayah/Ibu, Akta, Surat Sehat, dll.)
create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  doc_type text not null check (doc_type in (
    'pas_foto_siswa', 'kartu_keluarga', 'ktp_ayah', 'ktp_ibu',
    'akta_kelahiran', 'surat_kesehatan', 'dokumen_pendukung'
  )),
  doc_label text not null,
  file_path text not null,
  file_name text not null,
  file_mime text not null default 'application/octet-stream',
  file_size integer not null default 0,
  uploaded_at timestamptz not null default now()
);

create index if not exists idx_student_documents_reg on public.student_documents (registration_id);

-- 4. Perbaikan resolve_login_email agar username tetap dapat diresolusi untuk pesan status yang akurat
create or replace function public.resolve_login_email(identifier text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select email from public.profiles
  where (lower(email) = lower(trim(identifier)) or lower(username) = lower(trim(identifier)))
  limit 1;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- 5. Aktifkan RLS & policy untuk student_dossiers & student_documents
alter table public.student_dossiers enable row level security;
alter table public.student_documents enable row level security;

drop policy if exists "Read student dossiers for owner or admin" on public.student_dossiers;
create policy "Read student dossiers for owner or admin" on public.student_dossiers
  for select using (
    exists (
      select 1 from public.registrations r
      where r.id = student_dossiers.registration_id and r.parent_user_id = auth.uid()
    ) or public.is_admin()
  );

drop policy if exists "Write student dossiers for verified owner or admin" on public.student_dossiers;
create policy "Write student dossiers for verified owner or admin" on public.student_dossiers
  for all using (
    exists (
      select 1 from public.registrations r
      left join public.payments p on p.registration_id = r.id
      where r.id = student_dossiers.registration_id
        and r.parent_user_id = auth.uid()
        and (r.registration_status in ('verified', 'accepted') or p.payment_status = 'verified')
    ) or public.is_admin()
  )
  with check (
    exists (
      select 1 from public.registrations r
      left join public.payments p on p.registration_id = r.id
      where r.id = student_dossiers.registration_id
        and r.parent_user_id = auth.uid()
        and (r.registration_status in ('verified', 'accepted') or p.payment_status = 'verified')
    ) or public.is_admin()
  );

drop policy if exists "Read student documents for owner or admin" on public.student_documents;
create policy "Read student documents for owner or admin" on public.student_documents
  for select using (
    exists (
      select 1 from public.registrations r
      where r.id = student_documents.registration_id and r.parent_user_id = auth.uid()
    ) or public.is_admin()
  );

drop policy if exists "Write student documents for verified owner or admin" on public.student_documents;
create policy "Write student documents for verified owner or admin" on public.student_documents
  for all using (
    exists (
      select 1 from public.registrations r
      left join public.payments p on p.registration_id = r.id
      where r.id = student_documents.registration_id
        and r.parent_user_id = auth.uid()
        and (r.registration_status in ('verified', 'accepted') or p.payment_status = 'verified')
    ) or public.is_admin()
  )
  with check (
    exists (
      select 1 from public.registrations r
      left join public.payments p on p.registration_id = r.id
      where r.id = student_documents.registration_id
        and r.parent_user_id = auth.uid()
        and (r.registration_status in ('verified', 'accepted') or p.payment_status = 'verified')
    ) or public.is_admin()
  );

grant select, insert, update, delete on
  public.student_dossiers,
  public.student_documents
to authenticated;

-- 6. Storage Bucket khusus dokumen kelengkapan siswa
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  5242880,
  array['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']
)
on conflict (id) do nothing;

drop policy if exists "Parents upload own student documents" on storage.objects;
create policy "Parents upload own student documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'student-documents'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Parents view own student documents or admin" on storage.objects;
create policy "Parents view own student documents or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'student-documents'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);

drop policy if exists "Parents delete own student documents or admin" on storage.objects;
create policy "Parents delete own student documents or admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'student-documents'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);
