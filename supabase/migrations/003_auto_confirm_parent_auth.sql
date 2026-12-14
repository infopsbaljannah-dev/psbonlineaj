-- ============================================================================
-- PSB ONLINE SEKOLAH IAS AL-JANNAH — MIGRASI 003:
-- AUTO-KONFIRMASI AUTH ORANG TUA SAAT DAFTAR & VERIFIKASI ADMIN
-- Menghilangkan keharusan konfirmasi manual di menu Authentication -> Users / Providers
-- Aman dijalankan berulang (idempotent) di Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Otomatis konfirmasi email di auth.users saat pendaftaran dibuat
--    Catatan: Login orang tua tetap dikunci oleh aplikasi hingga Admin memverifikasi pendaftaran.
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

-- 2. RPC khusus Administrator untuk mengkonfirmasi auth.users orang tua secara langsung dari Menu Admin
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

grant execute on function public.admin_confirm_parent_auth(uuid) to authenticated;

-- 3. Trigger otomatis konfirmasi auth.users ketika pendaftaran atau pembayaran diverifikasi oleh Admin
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

-- 4. Backfill akun orang tua yang sudah terlanjur terdaftar dengan email_confirmed_at NULL
--    (Akun belum terverifikasi admin tetap tertahan dengan notifikasi "Menunggu Verifikasi Admin")
update auth.users
set email_confirmed_at = coalesce(email_confirmed_at, now())
where email_confirmed_at is null;
