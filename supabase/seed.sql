-- ============================================================================
-- SEED DATA AWAL — PSB ONLINE SEKOLAH IAS AL-JANNAH
-- ============================================================================

insert into public.school_settings (
  academic_year,
  registration_open,
  registration_start,
  registration_end,
  available_paths,
  pra_dasar_multi_fee_rule,
  bank_name,
  account_number,
  account_holder
)
values (
  '2026/2027',
  true,
  '2026-09-01',
  '2027-06-30',
  array['Beasiswa Prestasi', 'Early Bird', 'Pindahan', 'Gelombang 1', 'Gelombang 2'],
  'highest',
  'BSI (Bank Syariah Indonesia)',
  '7325237621',
  'Yayasan Masdalifah'
)
on conflict (academic_year) do nothing;

insert into public.school_quotas (academic_year, unit, quota)
values
  ('2026/2027', 'Pra Dasar', 60),
  ('2026/2027', 'SD', 112),
  ('2026/2027', 'SMP', 96),
  ('2026/2027', 'SMA', 96)
on conflict (academic_year, unit) do nothing;

insert into public.registration_fees (academic_year, unit, education_level, fee_amount, additional_inclusion_fee)
values
  ('2026/2027', 'Pra Dasar', 'Toddler', 500000, 200000),
  ('2026/2027', 'Pra Dasar', 'Playgroup', 500000, 200000),
  ('2026/2027', 'Pra Dasar', 'TK A', 500000, 200000),
  ('2026/2027', 'Pra Dasar', 'TK B', 500000, 200000),
  ('2026/2027', 'SD', 'Kelas 1', 800000, 200000),
  ('2026/2027', 'SMP', 'Kelas 7', 850000, 200000),
  ('2026/2027', 'SMA', 'Kelas 10', 950000, 200000)
on conflict (academic_year, unit, education_level) do nothing;

insert into public.announcements (title, content, is_active)
values
  (
    'Pembukaan Pendaftaran Gelombang 1 Tahun Ajaran 2026/2027',
    'Pendaftaran Siswa Baru Sekolah IAS Al-Jannah untuk unit Pra Dasar, SD, SMP, dan SMA resmi dibuka. Silakan melengkapi formulir 5 tahap dan mengunggah bukti transfer formulir ke Bank BSI a.n. Yayasan Masdalifah.',
    true
  ),
  (
    'Jadwal Observasi & Tes Pemetaan Calon Siswa',
    'Orang tua yang bukti pembayarannya telah diverifikasi oleh tim administrasi akan menerima undangan jadwal observasi siswa dan wawancara orang tua melalui kontak Ayah/Bunda yang terdaftar.',
    true
  );
