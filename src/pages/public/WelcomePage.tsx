import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  GraduationCap,
  Landmark,
  Megaphone,
  School,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PublicHeader } from '../../components/PublicHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { psbService } from '../../services/psbService';
import type { EducationUnit, PublicDashboardOverview } from '../../types/psb';
import { formatCurrencyIDR } from '../../utils/psbLogic';

interface WelcomePageProps {
  onNavigate: (path: string, state?: { unit?: EducationUnit }) => void;
}

const UNIT_CARDS: Array<{
  unit: EducationUnit;
  title: string;
  subtitle: string;
  description: string;
  flatColor: string;
  lightIconColor: string;
  BuildingIcon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  levelsLabel: string;
}> = [
  {
    unit: 'Pra Dasar',
    title: 'Pra Dasar',
    subtitle: 'Toddler · Playgroup · TK A · TK B · Inklusi',
    description:
      'Membangun fitrah keimanan, kemandirian, motorik, serta kesiapan belajar anak usia dini melalui pendekatan sentra dan alam.',
    flatColor: '#FF4DA5',
    lightIconColor: '#BE185D',
    BuildingIcon: School,
    levelsLabel: 'Usia 2 – 6 Tahun',
  },
  {
    unit: 'SD',
    title: 'Sekolah Dasar (SD)',
    subtitle: 'Kelas 1 – Kelas 6',
    description:
      'Mengintegrasikan Al-Qur’an, sains terapan, literasi bilingual, dan eksplorasi alam untuk fondasi akademik yang kokoh.',
    flatColor: '#FFC44D',
    lightIconColor: '#B45309',
    BuildingIcon: Building,
    levelsLabel: 'Program Reguler & Pindahan',
  },
  {
    unit: 'SMP',
    title: 'Sekolah Menengah Pertama (SMP)',
    subtitle: 'Kelas 7 – Kelas 9',
    description:
      'Pembentukan karakter pemimpin muda yang kritis, berakhlak karimah, cakap riset sains, dan aktif dalam proyek sosial.',
    flatColor: '#4DC4FF',
    lightIconColor: '#0369A1',
    BuildingIcon: Building2,
    levelsLabel: 'Tahfidz, Sains & Leadership',
  },
  {
    unit: 'SMA',
    title: 'Sekolah Menengah Atas (SMA)',
    subtitle: 'Kelas 10 – Kelas 12',
    description:
      'Menyiapkan lulusan berdaya saing global menuju perguruan tinggi unggulan dengan kematangan spiritual dan wawasan keilmuan.',
    flatColor: '#8BC94D',
    lightIconColor: '#3F6212',
    BuildingIcon: Landmark,
    levelsLabel: 'Persiapan PTN & Global Campus',
  },
];

function ImageWithFallback({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-emerald-900 to-emerald-700 text-amber-300 ${className}`}
      >
        <GraduationCap className="h-12 w-12 opacity-80" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function WelcomePage({ onNavigate }: WelcomePageProps) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [overview, setOverview] = useState<PublicDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    psbService
      .getPublicOverview()
      .then((data) => {
        if (active) {
          setOverview(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat data kuota.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const settings = overview?.settings;
  const registrationOpen = settings?.registration_open ?? true;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-[#0B120E] dark:text-stone-100">
      <PublicHeader
        onNavigate={(p) => onNavigate(p)}
        currentPath="/"
        isLoggedIn={Boolean(user)}
        userRole={user?.role}
      />

      {/* HERO SECTION */}
      <section id="beranda" className="border-b border-stone-200/80 bg-white dark:border-stone-800 dark:bg-[#0E1712]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-16">
          <div className="flex flex-col justify-center lg:col-span-6">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-400">
              <span>PSB Online Tahun Ajaran {settings?.academic_year || '2026/2027'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {registrationOpen ? 'Pendaftaran Dibuka' : 'Pendaftaran Ditutup'}
              </span>
            </div>

            <h1 className="font-serif-display text-3xl font-bold leading-[1.15] tracking-tight text-stone-950 [text-wrap:balance] sm:text-4xl lg:text-[2.75rem] dark:text-stone-50">
              Selamat Datang di Penerimaan Siswa Baru Sekolah IAS Al-Jannah
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-stone-600 dark:text-stone-300">
              Wujudkan Generasi Islami, Cerdas, Mandiri, dan Berkarakter Bersama IAS Al-Jannah.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                disabled={!registrationOpen}
                onClick={() => onNavigate('/daftar')}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <span>Daftar Sekarang</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 py-3.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#131F18] dark:text-stone-100 dark:hover:bg-stone-800"
              >
                <span>Login Orang Tua</span>
              </button>
            </div>

            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-stone-200 pt-6 dark:border-stone-800">
              <div>
                <p className="font-mono-tabular text-xl font-bold text-emerald-800 dark:text-emerald-400">
                  4 Unit
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Pra Dasar hingga SMA
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xl font-bold text-emerald-800 dark:text-emerald-400">
                  5 Tahap
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Formulir daring terpadu
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xl font-bold text-amber-700 dark:text-amber-400">
                  BSI Syariah
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Verifikasi nota resmi
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-80 overflow-hidden rounded-2xl border border-stone-200 sm:h-96 lg:min-h-[420px] lg:h-full dark:border-stone-800">
              <ImageWithFallback
                src="/assets/aistudio/gedung-sekolah-AJ_591559c2.jpg"
                alt="Gedung Sekolah IAS Al-Jannah (Pra Dasar, SD, SMP, dan SMA)"
                className="h-full w-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <p className="text-xs font-medium text-amber-300">
                  Sekolah Islam · Alam · Sains
                </p>
                <p className="mt-1 text-sm font-medium leading-snug text-stone-100">
                  Kampus terpadu dengan lingkungan hijau asri, laboratorium sains modern, dan pembinaan karakter Qur’ani.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PILIHAN UNIT PENDIDIKAN */}
      <section id="unit-pendidikan" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              Jenjang Pendidikan Terpadu
            </p>
            <h2 className="mt-1.5 font-serif-display text-2xl font-bold text-stone-950 sm:text-3xl dark:text-stone-50">
              Pilihan Unit Pendidikan
            </h2>
          </div>
          <p className="max-w-md text-sm text-stone-600 dark:text-stone-300">
            Seluruh unit terhubung dalam satu akun orang tua, dengan pengelompokan data dan alur seleksi masing-masing jenjang.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {UNIT_CARDS.map((card) => {
            const Icon = card.BuildingIcon;
            return (
              <article
                key={card.unit}
                data-unit-card={card.unit}
                className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white transition-colors hover:border-emerald-300 dark:border-stone-800 dark:bg-[#121D17] dark:hover:border-emerald-700"
              >
                <div
                  className="relative flex h-44 w-full items-center justify-center overflow-hidden"
                  style={{ backgroundColor: card.flatColor }}
                >
                  {/* Dark-mode flat softening layer for comfortable viewing on dark canvas */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 hidden bg-black/20 dark:block"
                  />
                  {/* Flat architectural geometric framing */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-8 -top-8 h-32 w-32 rounded-2xl bg-black/[0.06] dark:bg-black/[0.14]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-10 -right-6 h-36 w-36 rounded-2xl bg-white/[0.18] dark:bg-black/[0.16]"
                  />

                  <div className="relative z-10 flex h-20 w-20 items-center justify-center rounded-2xl bg-white/95 shadow-sm transition-transform duration-200 group-hover:scale-105 dark:bg-[#0D1611]/95">
                    <Icon
                      className="h-10 w-10"
                      style={{
                        color: theme === 'dark' ? card.flatColor : card.lightIconColor,
                      }}
                    />
                  </div>
                </div>
              <div className="flex flex-1 flex-col p-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span>{card.subtitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-amber-700 dark:text-amber-400">
                    {card.levelsLabel}
                  </span>
                </div>
                <h3 className="mt-2 text-xl font-bold text-stone-950 dark:text-stone-50">
                  {card.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                  {card.description}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
                  <button
                    type="button"
                    disabled={!registrationOpen}
                    onClick={() => onNavigate('/daftar', { unit: card.unit })}
                    className="flex-1 whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
                  >
                    Daftar Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="flex-1 whitespace-nowrap rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    Login Orang Tua
                  </button>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      </section>

      {/* INFORMASI KUOTA PENDAFTARAN */}
      <section
        id="kuota-psb"
        className="border-y border-stone-200/80 bg-white py-14 dark:border-stone-800 dark:bg-[#0E1712] lg:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                Statistik Penerimaan Real-Time
              </p>
              <h2 className="mt-1.5 font-serif-display text-2xl font-bold text-stone-950 sm:text-3xl dark:text-stone-50">
                Informasi Kuota Pendaftaran
              </h2>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Hanya menghitung calon siswa yang telah menyelesaikan pendaftaran dan terverifikasi tanpa menampilkan data pribadi siswa.
            </p>
          </div>

          {error && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Summary KPI Strip */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-5 dark:border-stone-800 dark:bg-[#131F18]">
              <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                <span className="text-xs font-medium">Total Pendaftar Terverifikasi</span>
                <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="font-mono-tabular mt-2 text-3xl font-bold text-stone-950 dark:text-stone-50">
                {loading ? '—' : overview?.total_verified_registrants ?? 0}
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-5 dark:border-stone-800 dark:bg-[#131F18]">
              <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                <span className="text-xs font-medium">Total Formulir Masuk</span>
                <Users className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="font-mono-tabular mt-2 text-3xl font-bold text-stone-950 dark:text-stone-50">
                {loading ? '—' : overview?.total_submitted_registrants ?? 0}
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-5 dark:border-stone-800 dark:bg-[#131F18]">
              <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                <span className="text-xs font-medium">Periode Pendaftaran</span>
                <Calendar className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="font-mono-tabular mt-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                {settings ? `${settings.registration_start} s.d. ${settings.registration_end}` : '—'}
              </p>
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                Tahun Ajaran {settings?.academic_year || '2026/2027'}
              </p>
            </div>
          </div>

          {/* Per-Unit Progress Bars */}
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {(overview?.quotas || []).map((q) => {
              const pct = q.quota > 0 ? Math.min(100, Math.round((q.verified_count / q.quota) * 100)) : 0;
              return (
                <div
                  key={q.unit}
                  className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#131F18]"
                >
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
                      {q.unit}
                    </h3>
                    <span className="font-mono-tabular text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                      {pct}% terisi
                    </span>
                  </div>

                  <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                    <div
                      className="h-full rounded-full bg-emerald-700 transition-all duration-500 dark:bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs text-stone-600 dark:text-stone-300">
                    <div className="flex justify-between">
                      <span>Pendaftar terverifikasi</span>
                      <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                        {q.verified_count} siswa
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Total kuota unit</span>
                      <span className="font-mono-tabular font-semibold text-stone-900 dark:text-stone-100">
                        {q.quota} kursi
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-stone-100 pt-1.5 dark:border-stone-800">
                      <span>Kuota tersedia</span>
                      <span className="font-mono-tabular font-bold text-amber-700 dark:text-amber-400">
                        {q.remaining_quota} kursi
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* INFORMASI PSB: ALUR, BIAYA, PENGUMUMAN */}
      <section id="informasi-psb" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Alur & Biaya */}
          <div className="space-y-8 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                Panduan Pendaftaran
              </p>
              <h2 className="mt-1.5 font-serif-display text-2xl font-bold text-stone-950 dark:text-stone-50">
                Informasi PSB & Biaya Formulir
              </h2>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
              <h3 className="flex items-center gap-2 text-base font-bold text-stone-950 dark:text-stone-50">
                <ClipboardList className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>5 Tahapan Pendaftaran Online</span>
              </h3>
              <ol className="mt-4 space-y-3 text-sm text-stone-600 dark:text-stone-300">
                <li className="flex gap-3">
                  <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">01.</span>
                  <span>Buat akun orang tua menggunakan email aktif dan username unik.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">02.</span>
                  <span>Pilih jalur pendaftaran (Beasiswa Prestasi, Early Bird, Pindahan, Gelombang 1/2) dan sumber informasi.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">03.</span>
                  <span>Lengkapi data calon peserta didik, unit, dan jenjang pendidikan.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">04.</span>
                  <span>Isi data Ayah dan Ibu beserta nomor telepon WhatsApp aktif format Indonesia.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">05.</span>
                  <span>Transfer biaya formulir ke rekening resmi Yayasan Masdalifah dan unggah bukti transfer.</span>
                </li>
              </ol>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-bold text-stone-950 dark:text-stone-50">
                  <CreditCard className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Biaya Formulir Pendaftaran</span>
                </h3>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {settings?.bank_name || 'BSI'} · {settings?.account_number || '7325237621'}
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <th className="py-2.5">Unit / Jenjang</th>
                      <th className="py-2.5 text-right">Biaya Formulir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {(overview?.fees || []).map((f) => (
                      <tr key={f.id}>
                        <td className="py-2.5 font-medium text-stone-800 dark:text-stone-200">
                          {f.unit === 'Pra Dasar' ? `Pra Dasar — ${f.education_level}` : f.unit}
                        </td>
                        <td className="font-mono-tabular py-2.5 text-right font-semibold text-stone-900 dark:text-stone-100">
                          {formatCurrencyIDR(f.fee_amount)}
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td className="py-2.5 font-medium text-amber-800 dark:text-amber-300">
                        Tambahan Layanan Inklusi
                      </td>
                      <td className="font-mono-tabular py-2.5 text-right font-semibold text-amber-800 dark:text-amber-300">
                        +{formatCurrencyIDR(overview?.fees?.[0]?.additional_inclusion_fee ?? 200000)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Pengumuman Sekolah & Rekening */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
              <h3 className="flex items-center gap-2 text-base font-bold text-stone-950 dark:text-stone-50">
                <Megaphone className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                <span>Pengumuman Sekolah</span>
              </h3>
              <div className="mt-4 space-y-4">
                {(overview?.announcements || []).length === 0 ? (
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    Belum ada pengumuman aktif saat ini.
                  </p>
                ) : (
                  (overview?.announcements || []).map((ann) => (
                    <div
                      key={ann.id}
                      className="border-b border-stone-100 pb-4 last:border-b-0 last:pb-0 dark:border-stone-800"
                    >
                      <p className="text-xs text-stone-400">{ann.created_at.slice(0, 10)}</p>
                      <h4 className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {ann.title}
                      </h4>
                      <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                        {ann.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-950 p-6 text-white dark:border-emerald-800">
              <div className="flex items-center gap-2 text-amber-300">
                <Landmark className="h-5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Rekening Resmi Pembayaran PSB
                </span>
              </div>
              <p className="mt-3 text-lg font-bold">
                {settings?.bank_name || 'BSI (Bank Syariah Indonesia)'}
              </p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold tracking-wider text-amber-300">
                {settings?.account_number || '7325237621'}
              </p>
              <p className="mt-1 text-sm text-emerald-100">
                a.n. {settings?.account_holder || 'Yayasan Masdalifah'}
              </p>
              <div className="mt-5 flex items-start gap-2 border-t border-emerald-800 pt-4 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  Nota resmi berstatus lunas hanya diterbitkan setelah tim administrasi memverifikasi mutasi rekening.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="border-t border-stone-200 bg-white py-10 dark:border-stone-800 dark:bg-[#0B120E]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                PSB Online Sekolah IAS Al-Jannah
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Jl. Jambore No. 4, Harjamukti, Cimanggis, Kota Depok · Tahun Ajaran {settings?.academic_year || '2026/2027'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-stone-600 dark:text-stone-400">
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              Formulir Pendaftaran
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              Login Orang Tua
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin/login')}
              className="hover:text-emerald-800 dark:hover:text-emerald-400"
            >
              Portal Administrator
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
