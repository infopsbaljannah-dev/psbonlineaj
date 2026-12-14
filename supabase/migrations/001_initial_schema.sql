-- ============================================================================
-- PSB ONLINE SEKOLAH IAS AL-JANNAH — INITIAL SCHEMA, RLS, RPC & STORAGE
-- ============================================================================

create extension if not exists "pgcrypto";

-- Sequence untuk nomor pendaftaran unik bebas duplikasi (race-condition safe)
create sequence if not exists public.registration_number_seq start 1 increment 1;
create sequence if not exists public.payment_number_seq start 1 increment 1;

-- 1. PROFILES (Sinkron dengan auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  username text not null unique,
  role text not null default 'parent' check (role in ('parent', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_username on public.profiles (lower(username));
create index if not exists idx_profiles_email on public.profiles (lower(email));

-- 2. PARENT PROFILES
create table if not exists public.parent_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  father_name text not null,
  mother_name text not null,
  father_phone text not null,
  mother_phone text not null,
  address text not null default '',
  extended_profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. SCHOOL SETTINGS
create table if not exists public.school_settings (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null unique,
  registration_open boolean not null default true,
  registration_start date not null default current_date,
  registration_end date not null default (current_date + interval '180 days')::date,
  available_paths text[] not null default array['Beasiswa Prestasi', 'Early Bird', 'Pindahan', 'Gelombang 1', 'Gelombang 2'],
  pra_dasar_multi_fee_rule text not null default 'highest' check (pra_dasar_multi_fee_rule in ('highest', 'sum_non_inclusion', 'first')),
  bank_name text not null default 'BSI (Bank Syariah Indonesia)',
  account_number text not null default '7325237621',
  account_holder text not null default 'Yayasan Masdalifah',
  unit_levels jsonb not null default '{
    "Pra Dasar": ["Toddler", "Playgroup", "TK A", "TK B", "Inklusi"],
    "SD": ["Kelas 1", "Kelas 2", "Kelas 3", "Kelas 4", "Kelas 5", "Kelas 6"],
    "SMP": ["Kelas 7", "Kelas 8", "Kelas 9"],
    "SMA": ["Kelas 10", "Kelas 11", "Kelas 12"]
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. SCHOOL QUOTAS
create table if not exists public.school_quotas (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  unit text not null check (unit in ('Pra Dasar', 'SD', 'SMP', 'SMA')),
  quota integer not null check (quota >= 0),
  updated_at timestamptz not null default now(),
  unique (academic_year, unit)
);

-- 5. REGISTRATION FEES
create table if not exists public.registration_fees (
  id uuid primary key default gen_random_uuid(),
  unit text not null check (unit in ('Pra Dasar', 'SD', 'SMP', 'SMA')),
  education_level text not null,
  fee_amount integer not null check (fee_amount >= 0),
  additional_inclusion_fee integer not null default 200000 check (additional_inclusion_fee >= 0),
  academic_year text not null,
  unique (academic_year, unit, education_level)
);

-- 6. ANNOUNCEMENTS
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. REGISTRATIONS
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  registration_number text not null unique,
  parent_id uuid not null references public.parent_profiles(id) on delete cascade,
  parent_user_id uuid not null references public.profiles(id) on delete cascade,
  academic_year text not null,
  registration_path text not null,
  procedure_contact text not null check (procedure_contact in ('Ayah', 'Bunda', 'Keduanya')),
  information_sources text[] not null default '{}',
  other_information_source text not null default '',
  student_name text not null,
  birth_place text not null,
  birth_date date not null,
  age integer not null check (age >= 0 and age <= 30),
  age_label text not null default '',
  gender text not null check (gender in ('Laki-laki', 'Perempuan')),
  unit text not null check (unit in ('Pra Dasar', 'SD', 'SMP', 'SMA')),
  education_levels text[] not null,
  student_address text not null,
  special_needs boolean not null default false,
  special_needs_description text not null default '',
  previous_school text not null default '',
  sibling_count integer not null default 0 check (sibling_count >= 0),
  is_transfer boolean not null default false,
  transfer_previous_school text not null default '',
  transfer_last_grade text not null default '',
  transfer_reason text not null default '',
  registration_status text not null default 'submitted' check (registration_status in ('draft', 'submitted', 'under_review', 'verified', 'accepted', 'rejected')),
  allow_parent_edit boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_registrations_parent_user on public.registrations (parent_user_id);
create index if not exists idx_registrations_unit on public.registrations (unit);
create index if not exists idx_registrations_status on public.registrations (registration_status);
create index if not exists idx_registrations_number on public.registrations (registration_number);
create index if not exists idx_registrations_created on public.registrations (created_at desc);

-- 8. PAYMENTS
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  payment_number text not null unique,
  payment_amount integer not null check (payment_amount >= 0),
  base_fee_amount integer not null check (base_fee_amount >= 0),
  inclusion_fee_amount integer not null default 0 check (inclusion_fee_amount >= 0),
  payment_method text not null default 'Transfer Bank',
  bank_name text not null default 'BSI (Bank Syariah Indonesia)',
  account_number text not null default '7325237621',
  account_holder text not null default 'Yayasan Masdalifah',
  proof_file_path text,
  proof_file_name text,
  proof_file_mime text,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending_verification', 'verified', 'rejected')),
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_status on public.payments (payment_status);

-- 9. PAYMENT STATUS HISTORY
create table if not exists public.payment_status_history (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  previous_status text,
  new_status text not null,
  notes text,
  changed_by uuid references public.profiles(id),
  changed_by_name text not null default 'Sistem',
  created_at timestamptz not null default now()
);

-- 10. STUDENT DOSSIERS (Data lengkap siswa & kesehatan pasca-verifikasi)
create table if not exists public.student_dossiers (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  student_extended jsonb not null default '{}'::jsonb,
  health_profile jsonb not null default '{}'::jsonb,
  post_verification_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. STUDENT DOCUMENTS (Pas foto, KK, KTP Ayah/Ibu, Akta, Surat Sehat, Dokumen Pendukung)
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

-- Helper: Trigger updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_parent_profiles_updated on public.parent_profiles;
create trigger trg_parent_profiles_updated before update on public.parent_profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_school_settings_updated on public.school_settings;
create trigger trg_school_settings_updated before update on public.school_settings
for each row execute function public.set_updated_at();

drop trigger if exists trg_registrations_updated on public.registrations;
create trigger trg_registrations_updated before update on public.registrations
for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated on public.payments;
create trigger trg_payments_updated before update on public.payments
for each row execute function public.set_updated_at();

drop trigger if exists trg_student_dossiers_updated on public.student_dossiers;
create trigger trg_student_dossiers_updated before update on public.student_dossiers
for each row execute function public.set_updated_at();

-- Helper: Check if current user is active admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

-- Trigger: Handle new auth.users signup (NEVER allows client to self-assign admin!)
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_username text;
begin
  raw_username := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 6)
  );
  insert into public.profiles (id, email, username, role, is_active)
  values (new.id, lower(new.email), raw_username, 'parent', true)
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.auto_confirm_psb_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_confirm_psb_auth_user on auth.users;
create trigger trg_auto_confirm_psb_auth_user
  before insert on auth.users
  for each row execute function public.auto_confirm_psb_auth_user();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.admin_confirm_parent_auth(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya administrator yang diizinkan mengkonfirmasi akun orang tua.';
  end if;

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = target_user_id
    and email_confirmed_at is null;
end;
$$;

create or replace function public.confirm_auth_on_registration_verified()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.registration_status in ('verified', 'accepted') and new.parent_user_id is not null then
    update auth.users
    set email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = new.parent_user_id
      and email_confirmed_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_confirm_auth_on_registration_verified on public.registrations;
create trigger trg_confirm_auth_on_registration_verified
  after insert or update of registration_status on public.registrations
  for each row execute function public.confirm_auth_on_registration_verified();

create or replace function public.confirm_auth_on_payment_verified()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_parent_user_id uuid;
begin
  if new.payment_status = 'verified' then
    select r.parent_user_id into v_parent_user_id
    from public.registrations r
    where r.id = new.registration_id
    limit 1;

    if v_parent_user_id is not null then
      update auth.users
      set email_confirmed_at = coalesce(email_confirmed_at, now())
      where id = v_parent_user_id
        and email_confirmed_at is null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_confirm_auth_on_payment_verified on public.payments;
create trigger trg_confirm_auth_on_payment_verified
  after insert or update of payment_status on public.payments
  for each row execute function public.confirm_auth_on_payment_verified();

-- Lookup email by username securely for login with username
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

-- Check email & username uniqueness before signup (zero PII exposed)
create or replace function public.check_registration_availability(
  check_email text,
  check_username text
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'emailTaken', exists(select 1 from public.profiles where lower(email) = lower(trim(check_email))),
    'usernameTaken', exists(select 1 from public.profiles where lower(username) = lower(trim(check_username)))
  );
$$;

-- Public aggregate quota stats (zero PII exposed)
create or replace function public.get_public_quota_stats(target_academic_year text)
returns table (
  unit text,
  quota integer,
  verified_count bigint,
  total_submitted_count bigint,
  remaining_quota integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    q.unit,
    q.quota,
    count(r.id) filter (where p.payment_status = 'verified' or r.registration_status in ('verified', 'accepted')) as verified_count,
    count(r.id) filter (where r.registration_status <> 'draft') as total_submitted_count,
    greatest(0, q.quota - count(r.id) filter (where p.payment_status = 'verified' or r.registration_status in ('verified', 'accepted'))::integer) as remaining_quota
  from public.school_quotas q
  left join public.registrations r
    on r.unit = q.unit and r.academic_year = q.academic_year
  left join public.payments p
    on p.registration_id = r.id
  where q.academic_year = target_academic_year
  group by q.unit, q.quota;
$$;

-- Atomic transaction for registration + payment creation (prevents duplicate numbers)
create or replace function public.create_registration_with_payment(
  payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_parent_id uuid;
  v_reg_id uuid;
  v_pay_id uuid;
  v_reg_seq bigint;
  v_pay_seq bigint;
  v_year integer := extract(year from now())::integer;
  v_reg_no text;
  v_pay_no text;
  v_proof_path text;
  v_pay_status text;
  v_settings public.school_settings%rowtype;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Pastikan baris profile ada untuk auth user (mencegah FK error bila akun dibuat sebelum trigger aktif)
  insert into public.profiles (id, email, username, role, is_active)
  select
    u.id,
    lower(u.email),
    coalesce(
      nullif(trim(u.raw_user_meta_data->>'username'), ''),
      split_part(u.email, '@', 1) || '_' || substr(u.id::text, 1, 6)
    ),
    'parent',
    true
  from auth.users u
  where u.id = v_user_id and u.email is not null
  on conflict (id) do nothing;

  select * into v_settings from public.school_settings order by created_at desc limit 1;
  if not found then
    insert into public.school_settings (academic_year, registration_open)
    values ('2026/2027', true)
    on conflict (academic_year) do nothing;
    select * into v_settings from public.school_settings order by created_at desc limit 1;
  end if;
  if not v_settings.registration_open then
    raise exception 'Pendaftaran PSB sedang ditutup.';
  end if;

  -- Upsert parent profile
  insert into public.parent_profiles (user_id, father_name, mother_name, father_phone, mother_phone, address)
  values (
    v_user_id,
    payload->>'father_name',
    payload->>'mother_name',
    payload->>'father_phone',
    payload->>'mother_phone',
    coalesce(payload->>'student_address', '')
  )
  on conflict (user_id) do update set
    father_name = excluded.father_name,
    mother_name = excluded.mother_name,
    father_phone = excluded.father_phone,
    mother_phone = excluded.mother_phone,
    address = excluded.address,
    updated_at = now()
  returning id into v_parent_id;

  v_reg_seq := nextval('public.registration_number_seq');
  v_pay_seq := nextval('public.payment_number_seq');
  v_reg_no := 'PSB-' || v_year::text || '-' || lpad(v_reg_seq::text, 5, '0');
  v_pay_no := 'INV-PSB-' || v_year::text || '-' || lpad(v_pay_seq::text, 5, '0');

  insert into public.registrations (
    registration_number, parent_id, parent_user_id, academic_year,
    registration_path, procedure_contact, information_sources, other_information_source,
    student_name, birth_place, birth_date, age, age_label, gender,
    unit, education_levels, student_address, special_needs, special_needs_description,
    previous_school, sibling_count, is_transfer, transfer_previous_school,
    transfer_last_grade, transfer_reason, registration_status
  )
  values (
    v_reg_no,
    v_parent_id,
    v_user_id,
    v_settings.academic_year,
    payload->>'registration_path',
    payload->>'procedure_contact',
    array(select jsonb_array_elements_text(coalesce(payload->'information_sources', '[]'::jsonb))),
    coalesce(payload->>'other_information_source', ''),
    payload->>'student_name',
    payload->>'birth_place',
    (payload->>'birth_date')::date,
    coalesce((payload->>'age')::integer, 0),
    coalesce(payload->>'age_label', ''),
    payload->>'gender',
    payload->>'unit',
    array(select jsonb_array_elements_text(coalesce(payload->'education_levels', '[]'::jsonb))),
    payload->>'student_address',
    coalesce((payload->>'special_needs')::boolean, false),
    coalesce(payload->>'special_needs_description', ''),
    coalesce(payload->>'previous_school', ''),
    coalesce((payload->>'sibling_count')::integer, 0),
    coalesce((payload->>'is_transfer')::boolean, false),
    coalesce(payload->>'transfer_previous_school', ''),
    coalesce(payload->>'transfer_last_grade', ''),
    coalesce(payload->>'transfer_reason', ''),
    'submitted'
  )
  returning id into v_reg_id;

  v_proof_path := nullif(trim(coalesce(payload->>'proof_file_path', '')), '');
  v_pay_status := case when v_proof_path is not null then 'pending_verification' else 'unpaid' end;

  insert into public.payments (
    registration_id, payment_number, payment_amount, base_fee_amount, inclusion_fee_amount,
    payment_method, bank_name, account_number, account_holder,
    proof_file_path, proof_file_name, proof_file_mime, payment_status
  )
  values (
    v_reg_id,
    v_pay_no,
    coalesce((payload->>'payment_amount')::integer, 0),
    coalesce((payload->>'base_fee_amount')::integer, 0),
    coalesce((payload->>'inclusion_fee_amount')::integer, 0),
    'Transfer Bank',
    v_settings.bank_name,
    v_settings.account_number,
    v_settings.account_holder,
    v_proof_path,
    nullif(payload->>'proof_file_name', ''),
    nullif(payload->>'proof_file_mime', ''),
    v_pay_status
  )
  returning id into v_pay_id;

  insert into public.payment_status_history (payment_id, previous_status, new_status, notes, changed_by, changed_by_name)
  values (
    v_pay_id,
    null,
    v_pay_status,
    case when v_proof_path is not null then 'Bukti pembayaran diunggah saat pendaftaran' else 'Pendaftaran dibuat, menunggu upload bukti pembayaran' end,
    v_user_id,
    'Orang Tua'
  );

  return jsonb_build_object(
    'registration_id', v_reg_id,
    'registration_number', v_reg_no,
    'payment_id', v_pay_id,
    'payment_number', v_pay_no
  );
end;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.parent_profiles enable row level security;
alter table public.registrations enable row level security;
alter table public.payments enable row level security;
alter table public.payment_status_history enable row level security;
alter table public.school_settings enable row level security;
alter table public.school_quotas enable row level security;
alter table public.registration_fees enable row level security;
alter table public.announcements enable row level security;
alter table public.student_dossiers enable row level security;
alter table public.student_documents enable row level security;

-- PROFILES POLICIES
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id and role = 'parent');

drop policy if exists "Users can update own username" on public.profiles;
create policy "Users can update own username" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = (select role from public.profiles where id = auth.uid()));

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile" on public.profiles
  for update using (public.is_admin());

-- PARENT PROFILES POLICIES
drop policy if exists "Parents view own parent_profile" on public.parent_profiles;
create policy "Parents view own parent_profile" on public.parent_profiles
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Parents insert own parent_profile" on public.parent_profiles;
create policy "Parents insert own parent_profile" on public.parent_profiles
  for insert with check (user_id = auth.uid());

drop policy if exists "Parents update own parent_profile" on public.parent_profiles;
create policy "Parents update own parent_profile" on public.parent_profiles
  for update using (user_id = auth.uid() or public.is_admin());

-- REGISTRATIONS POLICIES
drop policy if exists "Parents read own registrations" on public.registrations;
create policy "Parents read own registrations" on public.registrations
  for select using (parent_user_id = auth.uid() or public.is_admin());

drop policy if exists "Parents insert own registrations" on public.registrations;
create policy "Parents insert own registrations" on public.registrations
  for insert with check (parent_user_id = auth.uid());

drop policy if exists "Parents update own editable registrations" on public.registrations;
create policy "Parents update own editable registrations" on public.registrations
  for update using (
    (parent_user_id = auth.uid() and allow_parent_edit = true and registration_status not in ('verified', 'accepted'))
    or public.is_admin()
  );

-- PAYMENTS POLICIES (Orang tua DILARANG verifikasi/ubah status ke verified/rejected)
drop policy if exists "Parents read own payments" on public.payments;
create policy "Parents read own payments" on public.payments
  for select using (
    exists (
      select 1 from public.registrations r
      where r.id = payments.registration_id and r.parent_user_id = auth.uid()
    ) or public.is_admin()
  );

drop policy if exists "Parents can reupload rejected or unpaid proof" on public.payments;
create policy "Parents can reupload rejected or unpaid proof" on public.payments
  for update using (
    exists (
      select 1 from public.registrations r
      where r.id = payments.registration_id and r.parent_user_id = auth.uid()
    ) and payment_status in ('unpaid', 'rejected')
  )
  with check (payment_status = 'pending_verification');

drop policy if exists "Admins full access to payments" on public.payments;
create policy "Admins full access to payments" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

-- PAYMENT STATUS HISTORY POLICIES
drop policy if exists "View own payment history or admin" on public.payment_status_history;
create policy "View own payment history or admin" on public.payment_status_history
  for select using (
    exists (
      select 1 from public.payments p
      join public.registrations r on r.id = p.registration_id
      where p.id = payment_status_history.payment_id and r.parent_user_id = auth.uid()
    ) or public.is_admin()
  );

drop policy if exists "Insert payment history for owner or admin" on public.payment_status_history;
create policy "Insert payment history for owner or admin" on public.payment_status_history
  for insert with check (public.is_admin() or changed_by = auth.uid());

-- SETTINGS, QUOTAS, FEES, ANNOUNCEMENTS (Public read, Admin write)
drop policy if exists "Public read school_settings" on public.school_settings;
create policy "Public read school_settings" on public.school_settings for select using (true);
drop policy if exists "Admin write school_settings" on public.school_settings;
create policy "Admin write school_settings" on public.school_settings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read school_quotas" on public.school_quotas;
create policy "Public read school_quotas" on public.school_quotas for select using (true);
drop policy if exists "Admin write school_quotas" on public.school_quotas;
create policy "Admin write school_quotas" on public.school_quotas
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read registration_fees" on public.registration_fees;
create policy "Public read registration_fees" on public.registration_fees for select using (true);
drop policy if exists "Admin write registration_fees" on public.registration_fees;
create policy "Admin write registration_fees" on public.registration_fees
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read active announcements" on public.announcements;
create policy "Public read active announcements" on public.announcements
  for select using (is_active = true or public.is_admin());
drop policy if exists "Admin write announcements" on public.announcements;
create policy "Admin write announcements" on public.announcements
  for all using (public.is_admin()) with check (public.is_admin());

-- STUDENT DOSSIERS & DOCUMENTS POLICIES (Owner yang sudah terverifikasi atau Admin)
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

-- ============================================================================
-- EXPLICIT GRANTS (Mencegah error "permission denied for table school_settings")
-- ============================================================================
grant usage on schema public to anon, authenticated;

-- Publik (anon) hanya boleh membaca tabel non-PII & memanggil RPC publik
grant select on public.school_settings, public.school_quotas, public.registration_fees, public.announcements to anon;
grant execute on function public.get_public_quota_stats(text) to anon, authenticated;
grant execute on function public.resolve_login_email(text) to anon, authenticated;
grant execute on function public.check_registration_availability(text, text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Pengguna login (authenticated) tunduk penuh pada RLS di atas
grant select, insert, update, delete on
  public.profiles,
  public.parent_profiles,
  public.registrations,
  public.payments,
  public.payment_status_history,
  public.school_settings,
  public.school_quotas,
  public.registration_fees,
  public.announcements,
  public.student_dossiers,
  public.student_documents
to authenticated;
grant usage, select on sequence public.registration_number_seq, public.payment_number_seq to authenticated;
grant execute on function public.create_registration_with_payment(jsonb) to authenticated;
grant execute on function public.admin_confirm_parent_auth(uuid) to authenticated;

-- Sinkronkan auth.users yang belum memiliki baris di public.profiles (mencegah "Cannot coerce the result to a single JSON object")
insert into public.profiles (id, email, username, role, is_active)
select
  u.id,
  lower(u.email),
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'username'), ''),
    split_part(u.email, '@', 1) || '_' || substr(u.id::text, 1, 6)
  ),
  'parent',
  true
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- ============================================================================
-- SUPABASE STORAGE BUCKET (PRIVATE: payment-proofs)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']
)
on conflict (id) do nothing;

drop policy if exists "Parents upload own payment proof" on storage.objects;
create policy "Parents upload own payment proof"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'payment-proofs'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Parents view own payment proof or admin" on storage.objects;
create policy "Parents view own payment proof or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'payment-proofs'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);

drop policy if exists "Admins manage all payment proofs" on storage.objects;
create policy "Admins manage all payment proofs"
on storage.objects for delete to authenticated
using (bucket_id = 'payment-proofs' and public.is_admin());

-- SUPABASE STORAGE BUCKET (PRIVATE: student-documents)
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
