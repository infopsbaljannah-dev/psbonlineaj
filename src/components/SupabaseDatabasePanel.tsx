import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpenCheck,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Play,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import initialSchemaSql from '../../supabase/migrations/001_initial_schema.sql?raw';
import dossierMigrationSql from '../../supabase/migrations/002_post_verification_dossier.sql?raw';
import autoConfirmMigrationSql from '../../supabase/migrations/003_auto_confirm_parent_auth.sql?raw';
import seedSql from '../../supabase/seed.sql?raw';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { SupabaseTableDiagnostic } from '../lib/supabaseClient';
import { psbService } from '../services/psbService';
import type {
  AcademicYearSummary,
  BackupLogEntry,
  SqlQueryResult,
  SupabaseConnectionConfig,
} from '../types/psb';
import { extractSupabaseProjectRef } from '../utils/supabaseAdminLogic';

type DbSubTab = 'koneksi' | 'sql' | 'backup' | 'panduan';

interface SupabaseDatabasePanelProps {
  currentAcademicYear: string;
}

const SQL_TEMPLATES: Array<{
  id: string;
  label: string;
  category: 'Query Pratinjau' | 'Migrasi Supabase';
  sql: string;
}> = [
  {
    id: 'preview-regs',
    label: 'Query: Daftar Pendaftar Tahun Ajaran Aktif',
    category: 'Query Pratinjau',
    sql: "SELECT registration_number, student_name, unit, registration_path, registration_status, academic_year, created_at FROM registrations WHERE academic_year = '2026/2027' ORDER BY created_at DESC LIMIT 50;",
  },
  {
    id: 'preview-pending-pay',
    label: 'Query: Pembayaran Menunggu Verifikasi',
    category: 'Query Pratinjau',
    sql: "SELECT payment_number, payment_amount, payment_status, proof_file_name, created_at FROM payments WHERE payment_status = 'pending_verification' ORDER BY created_at DESC LIMIT 50;",
  },
  {
    id: 'preview-quotas',
    label: 'Query: Kuota & Tarif Pendaftaran',
    category: 'Query Pratinjau',
    sql: 'SELECT academic_year, unit, quota, updated_at FROM school_quotas ORDER BY unit ASC LIMIT 20;',
  },
  {
    id: 'preview-profiles',
    label: 'Query: Daftar Akun Pengguna (Tanpa Password)',
    category: 'Query Pratinjau',
    sql: 'SELECT username, email, role, is_active, created_at FROM profiles ORDER BY created_at DESC LIMIT 50;',
  },
  {
    id: 'mig-fix-perm',
    label: 'Fix: Permission Denied & Single JSON Object (GRANT, RLS, Backfill & Seed)',
    category: 'Migrasi Supabase',
    sql: `-- Perbaikan: "permission denied for table school_settings" & "Cannot coerce the result to a single JSON object"\n-- Jalankan di Supabase Dashboard -> SQL Editor -> New query -> Run\n\ngrant usage on schema public to anon, authenticated;\n\n-- 1. Izin baca publik (anon) hanya untuk tabel katalog non-PII\ngrant select on\n  public.school_settings,\n  public.school_quotas,\n  public.registration_fees,\n  public.announcements\nto anon;\n\n-- 2. Izin tabel untuk pengguna login (authenticated), tetap dibatasi RLS\ngrant select, insert, update, delete on\n  public.profiles,\n  public.parent_profiles,\n  public.registrations,\n  public.payments,\n  public.payment_status_history,\n  public.school_settings,\n  public.school_quotas,\n  public.registration_fees,\n  public.announcements\nto authenticated;\n\ngrant usage, select on sequence\n  public.registration_number_seq,\n  public.payment_number_seq\nto authenticated;\n\ngrant execute on function public.get_public_quota_stats(text) to anon, authenticated;\ngrant execute on function public.resolve_login_email(text) to anon, authenticated;\ngrant execute on function public.is_admin() to anon, authenticated;\ngrant execute on function public.create_registration_with_payment(jsonb) to authenticated;\n\n-- 3. Pastikan RLS & policy baca publik aktif di tabel katalog\nalter table public.school_settings enable row level security;\nalter table public.school_quotas enable row level security;\nalter table public.registration_fees enable row level security;\nalter table public.announcements enable row level security;\n\ndrop policy if exists "Public read school_settings" on public.school_settings;\ncreate policy "Public read school_settings" on public.school_settings for select using (true);\n\ndrop policy if exists "Public read school_quotas" on public.school_quotas;\ncreate policy "Public read school_quotas" on public.school_quotas for select using (true);\n\ndrop policy if exists "Public read registration_fees" on public.registration_fees;\ncreate policy "Public read registration_fees" on public.registration_fees for select using (true);\n\ndrop policy if exists "Public read active announcements" on public.announcements;\ncreate policy "Public read active announcements" on public.announcements\n  for select using (is_active = true or public.is_admin());\n\n-- 4. Sinkronkan akun auth.users yang belum memiliki profil & pastikan baris awal school_settings ada\ninsert into public.profiles (id, email, username, role, is_active)\nselect\n  u.id,\n  lower(u.email),\n  coalesce(nullif(trim(u.raw_user_meta_data->>'username'), ''), split_part(u.email, '@', 1) || '_' || substr(u.id::text, 1, 6)),\n  'parent',\n  true\nfrom auth.users u\nwhere u.email is not null\non conflict (id) do nothing;\n\ninsert into public.school_settings (academic_year, registration_open, registration_start, registration_end)\nvalues ('2026/2027', true, '2026-09-01', '2027-06-30')\non conflict (academic_year) do nothing;`,
  },
  {
    id: 'mig-schema',
    label: 'Migrasi: Skema Lengkap, RLS, RPC & Storage (001_initial_schema.sql)',
    category: 'Migrasi Supabase',
    sql: initialSchemaSql,
  },
  {
    id: 'mig-dossier-002',
    label: 'Migrasi 002: Kelengkapan Data Siswa, Kesehatan, Dokumen & Login (002_post_verification_dossier.sql)',
    category: 'Migrasi Supabase',
    sql: dossierMigrationSql,
  },
  {
    id: 'mig-auto-confirm-003',
    label: 'Migrasi 003: Auto-Konfirmasi Akun Ortu Tanpa Email (003_auto_confirm_parent_auth.sql)',
    category: 'Migrasi Supabase',
    sql: autoConfirmMigrationSql,
  },
  {
    id: 'mig-seed',
    label: 'Migrasi: Data Awal Tahun Ajaran 2026/2027 (seed.sql)',
    category: 'Migrasi Supabase',
    sql: seedSql,
  },
  {
    id: 'mig-admin',
    label: 'Migrasi: Tetapkan Administrator (admin psb aj & admin1 psb)',
    category: 'Migrasi Supabase',
    sql: `-- Pastikan akun admin sudah didaftarkan di Authentication -> Users terlebih dahulu:\n-- 1) infopsbaljannah@gmail.com -> username: admin psb aj\n-- 2) admin1psb@ias-aljannah.sch.id -> username: admin1 psb\n\ninsert into public.profiles (id, email, username, role, is_active)\nselect u.id, lower(u.email),\n  case\n    when lower(u.email) = lower('infopsbaljannah@gmail.com') then 'admin psb aj'\n    when lower(u.email) = lower('admin1psb@ias-aljannah.sch.id') then 'admin1 psb'\n    else split_part(u.email, '@', 1)\n  end,\n  'admin', true\nfrom auth.users u\nwhere lower(u.email) in (lower('infopsbaljannah@gmail.com'), lower('admin1psb@ias-aljannah.sch.id'))\non conflict (id) do update\nset role = 'admin', username = excluded.username, is_active = true;\n\nselect id, email, username, role, is_active from public.profiles where role = 'admin';`,
  },
  {
    id: 'mig-new-year',
    label: 'Migrasi: Buka Tahun Ajaran Baru (Template 2027/2028)',
    category: 'Migrasi Supabase',
    sql: `-- Template pembukaan tahun ajaran baru di Supabase PostgreSQL\ninsert into public.school_settings (academic_year, registration_open, registration_start, registration_end)\nvalues ('2027/2028', true, '2027-09-01', '2028-06-30')\non conflict (academic_year) do nothing;\n\ninsert into public.school_quotas (academic_year, unit, quota)\nvalues\n  ('2027/2028', 'Pra Dasar', 60),\n  ('2027/2028', 'SD', 112),\n  ('2027/2028', 'SMP', 96),\n  ('2027/2028', 'SMA', 96)\non conflict (academic_year, unit) do nothing;`,
  },
];

function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SupabaseDatabasePanel({ currentAcademicYear }: SupabaseDatabasePanelProps) {
  const { token, user } = useAuth();
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<DbSubTab>('koneksi');
  const [loading, setLoading] = useState(true);

  // Connection state
  const [config, setConfig] = useState<SupabaseConnectionConfig>({
    supabase_url: '',
    supabase_anon_key: '',
    project_label: 'PSB Online Sekolah IAS Al-Jannah',
    runtime_enabled: false,
    last_tested_at: null,
    last_test_status: 'untested',
    last_test_message: 'Belum diuji.',
    updated_at: '',
  });
  const [envConfigured, setEnvConfigured] = useState(false);
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [tableDiagnostics, setTableDiagnostics] = useState<SupabaseTableDiagnostic[]>([]);

  // SQL Editor state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('preview-regs');
  const [sqlText, setSqlText] = useState<string>(SQL_TEMPLATES[0].sql);
  const [runningSql, setRunningSql] = useState(false);
  const [sqlResult, setSqlResult] = useState<SqlQueryResult | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);

  // Backup state
  const [academicYears, setAcademicYears] = useState<AcademicYearSummary[]>([]);
  const [selectedBackupYear, setSelectedBackupYear] = useState<string>(currentAcademicYear || '2026/2027');
  const [backupLogs, setBackupLogs] = useState<BackupLogEntry[]>([]);
  const [exportingFormat, setExportingFormat] = useState<'json' | 'sql' | 'csv' | null>(null);

  const loadDbAdmin = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const overview = await psbService.getSupabaseAdminOverview(token);
      setConfig(overview.config);
      setEnvConfigured(overview.envConfigured);
      setBackupLogs(overview.backupLogs);
      setAcademicYears(overview.academicYears);
      if (overview.academicYears.length > 0) {
        const current = overview.academicYears.find((y) => y.is_current) || overview.academicYears[0];
        setSelectedBackupYear((prev) =>
          overview.academicYears.some((y) => y.academic_year === prev) || prev === 'ALL'
            ? prev
            : current.academic_year
        );
      }
    } catch (err) {
      showToast(
        'Gagal memuat pengaturan database',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadDbAdmin();
  }, [loadDbAdmin]);

  const projectRef = useMemo(
    () => extractSupabaseProjectRef(config.supabase_url),
    [config.supabase_url]
  );

  const supabaseSqlDashboardUrl = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}/sql/new`
    : 'https://supabase.com/dashboard';

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingConfig(true);
    try {
      const res = await psbService.saveSupabaseConfig(token, config);
      setConfig(res.config);
      showToast('Konfigurasi Supabase disimpan', 'Pengaturan koneksi database berhasil diperbarui.', 'success');
    } catch (err) {
      showToast(
        'Gagal menyimpan konfigurasi',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    if (!config.supabase_url.trim() || !config.supabase_anon_key.trim()) {
      showToast(
        'Lengkapi kredensial koneksi',
        'Isi Supabase Project URL dan Anon/Public Key terlebih dahulu.',
        'error'
      );
      return;
    }
    setTestingConn(true);
    try {
      const probe = await psbService.testSupabaseConnection(
        config.supabase_url,
        config.supabase_anon_key
      );
      setTableDiagnostics(probe.tables);
      const nextConfig: SupabaseConnectionConfig = {
        ...config,
        last_tested_at: new Date().toISOString(),
        last_test_status: probe.status,
        last_test_message: probe.message,
      };
      setConfig(nextConfig);

      if (token) {
        const saved = await psbService.saveSupabaseConfig(token, nextConfig);
        setConfig(saved.config);
      }

      const hasPermissionDenied = probe.tables.some((t) => t.status === 'permission_denied');
      showToast(
        probe.ok
          ? 'Uji koneksi selesai'
          : hasPermissionDenied
          ? 'Peringatan Izin Tabel (Permission Denied)'
          : 'Koneksi gagal',
        probe.message,
        probe.status === 'connected' ? 'success' : probe.status === 'schema_missing' || hasPermissionDenied ? 'info' : 'error'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.';
      setConfig((prev) => ({
        ...prev,
        last_tested_at: new Date().toISOString(),
        last_test_status: 'error',
        last_test_message: msg,
      }));
      showToast('Uji koneksi gagal', msg, 'error');
    } finally {
      setTestingConn(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin`, 'Teks telah disalin ke clipboard.', 'success');
    } catch {
      showToast('Gagal menyalin otomatis', 'Silakan salin teks secara manual.', 'info');
    }
  };

  const handleTemplateChange = (id: string) => {
    setSelectedTemplateId(id);
    const tpl = SQL_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setSqlText(tpl.sql);
      setSqlError(null);
      setSqlResult(null);
    }
  };

  const handleOpenPermissionFixSql = () => {
    const tpl = SQL_TEMPLATES.find((t) => t.id === 'mig-fix-perm');
    if (tpl) {
      setSelectedTemplateId(tpl.id);
      setSqlText(tpl.sql);
      setSqlError(null);
      setSqlResult(null);
    }
    setSubTab('sql');
  };

  const handleOpenAutoConfirmSql = () => {
    const tpl = SQL_TEMPLATES.find((t) => t.id === 'mig-auto-confirm-003');
    if (tpl) {
      setSelectedTemplateId(tpl.id);
      setSqlText(tpl.sql);
      setSqlError(null);
      setSqlResult(null);
    }
    setSubTab('sql');
  };

  const handleRunSql = async () => {
    if (!token) return;
    setRunningSql(true);
    setSqlError(null);
    try {
      const result = await psbService.runAdminSqlQuery(token, sqlText);
      setSqlResult(result);
    } catch (err) {
      setSqlResult(null);
      setSqlError(err instanceof Error ? err.message : 'Query gagal dijalankan.');
    } finally {
      setRunningSql(false);
    }
  };

  const handleExportSqlResultCsv = () => {
    if (!sqlResult || sqlResult.rows.length === 0) return;
    const escapeCell = (val: unknown) => {
      let s = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      sqlResult.columns.map(escapeCell).join(','),
      ...sqlResult.rows.map((row) => sqlResult.columns.map((c) => escapeCell(row[c])).join(',')),
    ];
    triggerTextDownload(
      `hasil-sql-psb-${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + lines.join('\r\n'),
      'text/csv;charset=utf-8'
    );
  };

  const handleBackupDownload = async (format: 'json' | 'sql' | 'csv') => {
    if (!token) return;
    setExportingFormat(format);
    try {
      const res = await psbService.exportAcademicYearBackup(
        token,
        selectedBackupYear,
        format,
        user?.username || 'admin psb aj'
      );
      triggerTextDownload(res.filename, res.content, res.mimeType);
      if (res.backupLogs) {
        setBackupLogs(res.backupLogs);
      }
      showToast(
        `Backup ${format.toUpperCase()} berhasil diunduh`,
        `Arsip tahun ajaran ${selectedBackupYear === 'ALL' ? 'Semua Tahun' : selectedBackupYear} siap disimpan.`,
        'success'
      );
    } catch (err) {
      showToast(
        'Gagal membuat backup database',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const envSnippet = `VITE_SUPABASE_URL="${config.supabase_url || 'https://YOUR_PROJECT_REF.supabase.co'}"\nVITE_SUPABASE_ANON_KEY="${config.supabase_anon_key || 'YOUR_SUPABASE_ANON_PUBLIC_KEY'}"`;

  const selectedYearStats = useMemo(() => {
    if (selectedBackupYear === 'ALL') {
      return academicYears.reduce(
        (acc, y) => ({
          registrations_count: acc.registrations_count + y.registrations_count,
          verified_count: acc.verified_count + y.verified_count,
          payments_count: acc.payments_count + y.payments_count,
          quotas_count: acc.quotas_count + y.quotas_count,
          fees_count: acc.fees_count + y.fees_count,
        }),
        { registrations_count: 0, verified_count: 0, payments_count: 0, quotas_count: 0, fees_count: 0 }
      );
    }
    return (
      academicYears.find((y) => y.academic_year === selectedBackupYear) || {
        registrations_count: 0,
        verified_count: 0,
        payments_count: 0,
        quotas_count: 0,
        fees_count: 0,
      }
    );
  }, [academicYears, selectedBackupYear]);

  if (loading) {
    return (
      <div className="flex h-56 items-center justify-center gap-2 text-sm text-stone-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
        <span>Memuat pengaturan database Supabase & arsip tahun ajaran...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Runtime Mode Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#121D17]">
          <p className="text-xs text-stone-500 dark:text-stone-400">Mode Database Aktif</p>
          <p className="mt-1.5 flex items-center gap-2 text-sm font-bold text-stone-950 dark:text-stone-50">
            <Database className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>
              {psbService.isSupabaseMode()
                ? envConfigured
                  ? 'Supabase Online (.env Produksi)'
                  : 'Supabase Online (Runtime Browser)'
                : 'Server Lokal Express + JSON Store'}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#121D17]">
          <p className="text-xs text-stone-500 dark:text-stone-400">Status Uji Koneksi Supabase</p>
          <p className="mt-1.5 flex items-center gap-2 text-sm font-bold">
            {config.last_test_status === 'connected' ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="text-emerald-800 dark:text-emerald-300">Terhubung & Siap</span>
              </>
            ) : config.last_test_status === 'schema_missing' ? (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="text-amber-800 dark:text-amber-300">Tabel Migrasi Belum Ada</span>
              </>
            ) : config.last_test_status === 'error' ? (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span className="text-red-700 dark:text-red-400">Koneksi Gagal</span>
              </>
            ) : (
              <>
                <PlugZap className="h-4 w-4 shrink-0 text-stone-500" />
                <span className="text-stone-700 dark:text-stone-300">Belum Diuji</span>
              </>
            )}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#121D17]">
          <p className="text-xs text-stone-500 dark:text-stone-400">Arsip Tahun Ajaran Tersedia</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-stone-950 dark:text-stone-50">
            {academicYears.length} Tahun
          </p>
        </div>
      </div>

      {/* Sub-navigation Segmented Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-stone-200 bg-stone-100/80 p-1.5 dark:border-stone-800 dark:bg-[#111C16]">
        {(
          [
            { id: 'koneksi', label: 'Koneksi Supabase', icon: PlugZap },
            { id: 'sql', label: 'SQL Editor', icon: FileCode2 },
            { id: 'backup', label: 'Backup Per Tahun Ajaran', icon: Archive },
            { id: 'panduan', label: 'Panduan Integrasi', icon: BookOpenCheck },
          ] as Array<{ id: DbSubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: KONEKSI DATABASE ONLINE SUPABASE */}
      {subTab === 'koneksi' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveConfig}
            className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
              <div>
                <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                  Konfigurasi Koneksi Database Online Supabase
                </h2>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Hubungkan aplikasi PSB ke PostgreSQL, Authentication, dan Storage Supabase menggunakan Project URL & Anon Public Key.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConn}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-700 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                >
                  {testingConn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{testingConn ? 'Menguji...' : 'Uji Koneksi Online'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
                >
                  {savingConfig ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Simpan Konfigurasi</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label htmlFor="supabase-label" className="mb-1.5 block text-xs font-semibold">
                  Nama / Label Proyek
                </label>
                <input
                  id="supabase-label"
                  type="text"
                  value={config.project_label}
                  onChange={(e) => setConfig({ ...config, project_label: e.target.value })}
                  placeholder="PSB Online Sekolah IAS Al-Jannah"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <div>
                <label htmlFor="supabase-url" className="mb-1.5 block text-xs font-semibold">
                  Supabase Project URL (HTTPS)
                </label>
                <input
                  id="supabase-url"
                  type="url"
                  value={config.supabase_url}
                  onChange={(e) => setConfig({ ...config, supabase_url: e.target.value })}
                  placeholder="https://abcdefghijkl.supabase.co"
                  className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="supabase-anon-key" className="mb-1.5 block text-xs font-semibold">
                  Supabase Anon / Public Key
                </label>
                <div className="relative">
                  <input
                    id="supabase-anon-key"
                    type={showAnonKey ? 'text' : 'password'}
                    value={config.supabase_anon_key}
                    onChange={(e) => setConfig({ ...config, supabase_anon_key: e.target.value })}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAnonKey((v) => !v)}
                    aria-label={showAnonKey ? 'Sembunyikan Anon Key' : 'Tampilkan Anon Key'}
                    className="absolute right-2.5 top-2 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    {showAnonKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    Gunakan hanya kunci <strong>anon public</strong>. Jangan pernah memasukkan <strong>service_role</strong> key ke browser.
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800 dark:bg-[#0E1712]">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={config.runtime_enabled}
                  onChange={(e) => setConfig({ ...config, runtime_enabled: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-stone-900 dark:text-stone-100">
                    Aktifkan Koneksi Runtime Browser (Opsional selain .env)
                  </strong>
                  <span className="text-stone-500 dark:text-stone-400">
                    Jika diaktifkan &amp; disimpan, browser ini akan mengarahkan operasi PSB ke Project Supabase di atas setelah halaman dimuat ulang (pastikan akun admin sudah dibuat di Supabase Auth).
                  </span>
                </span>
              </label>

              <button
                type="button"
                onClick={() => handleCopyText(envSnippet, 'Cuplikan .env')}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-stone-100 dark:border-stone-700 dark:bg-[#121D17] dark:hover:bg-stone-800"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Salin .env</span>
              </button>
            </div>

            {/* Connection test result message */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-4 text-xs dark:border-stone-800 dark:bg-[#0E1712]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-stone-700 dark:text-stone-200">
                  Hasil Pemeriksaan Koneksi
                </span>
                {config.last_tested_at && (
                  <span className="font-mono-tabular text-[11px] text-stone-500">
                    Terakhir diuji: {config.last_tested_at.slice(0, 19).replace('T', ' ')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-stone-600 dark:text-stone-300">{config.last_test_message}</p>
            </div>

            {/* Direct Admin Verification Without Manual Supabase Auth Confirmation */}
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/70 dark:bg-emerald-950/30">
              <div className="space-y-1">
                <p className="font-bold text-emerald-950 dark:text-emerald-200">
                  Verifikasi Orang Tua Langsung dari Menu Admin (Tanpa Konfirmasi Manual di Supabase Auth)
                </p>
                <p className="text-emerald-900/80 dark:text-emerald-200/80">
                  Jalankan <strong>Migrasi 003</strong> sekali di SQL Editor Supabase agar pendaftar baru otomatis terkonfirmasi dan orang tua dapat langsung login begitu diverifikasi di Menu Admin.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAutoConfirmSql}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Buka SQL Migrasi 003</span>
              </button>
            </div>
          </form>

          {/* Table Diagnostics */}
          {tableDiagnostics.length > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-stone-950 dark:text-stone-50">
                  Status Skema Tabel &amp; Kebijakan RLS Supabase
                </h3>
                {tableDiagnostics.some((item) => item.status === 'permission_denied') && (
                  <button
                    type="button"
                    onClick={handleOpenPermissionFixSql}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>Buka SQL Perbaikan Permission</span>
                  </button>
                )}
              </div>

              {tableDiagnostics.some((item) => item.status === 'permission_denied') && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  Terdeteksi peringatan <strong>permission denied</strong> pada tabel publik (mis.{' '}
                  <code className="font-mono-tabular">school_settings</code>). Jalankan skrip{' '}
                  <strong>GRANT</strong> &amp; policy baca publik melalui tombol{' '}
                  <strong>Buka SQL Perbaikan Permission</strong> lalu eksekusi di SQL Editor Dashboard Supabase.
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <th className="py-2.5 pr-4">Nama Tabel</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {tableDiagnostics.map((item) => (
                      <tr key={item.table}>
                        <td className="font-mono-tabular py-2.5 pr-4 font-semibold">
                          public.{item.table}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold">
                          {item.status === 'ready' && (
                            <span className="text-emerald-700 dark:text-emerald-400">Siap</span>
                          )}
                          {item.status === 'restricted' && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Aktif (RLS)
                            </span>
                          )}
                          {item.status === 'missing' && (
                            <span className="text-amber-700 dark:text-amber-400">
                              Belum Dibuat
                            </span>
                          )}
                          {item.status === 'permission_denied' && (
                            <span className="text-amber-700 dark:text-amber-400">
                              Izin GRANT Belum Aktif
                            </span>
                          )}
                          {item.status === 'error' && (
                            <span className="text-red-600 dark:text-red-400">Error</span>
                          )}
                        </td>
                        <td className="py-2.5 text-stone-600 dark:text-stone-300">{item.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: SQL EDITOR */}
      {subTab === 'sql' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
              <div>
                <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                  SQL Editor & Skrip Migrasi Supabase
                </h2>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Jalankan query SELECT untuk memeriksa data PSB secara langsung, atau salin skrip migrasi lengkap untuk dijalankan di SQL Editor Supabase.
                </p>
              </div>

              <a
                href={supabaseSqlDashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Buka SQL Editor Supabase</span>
              </a>
            </div>

            {/* Template Selector & Action Bar */}
            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex-1">
                <label htmlFor="sql-template-select" className="mb-1 block text-xs font-semibold">
                  Pilih Template SQL Siap Pakai
                </label>
                <select
                  id="sql-template-select"
                  value={selectedTemplateId}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium dark:border-stone-700 dark:bg-[#0B120E]"
                >
                  <optgroup label="Query Pratinjau (Dapat Dijalankan Langsung)">
                    {SQL_TEMPLATES.filter((t) => t.category === 'Query Pratinjau').map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Skrip Migrasi & Pengaturan Supabase">
                    {SQL_TEMPLATES.filter((t) => t.category === 'Migrasi Supabase').map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:pt-5">
                <button
                  type="button"
                  onClick={handleRunSql}
                  disabled={runningSql}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
                >
                  {runningSql ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>Jalankan Query (SELECT)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyText(sqlText, 'Skrip SQL')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Salin SQL</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerTextDownload(
                      `psb-aljannah-${selectedTemplateId}.sql`,
                      sqlText,
                      'application/sql;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh .sql</span>
                </button>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="sql-editor-input" className="sr-only">
                Editor Kode SQL
              </label>
              <textarea
                id="sql-editor-input"
                rows={12}
                value={sqlText}
                onChange={(e) => setSqlText(e.target.value)}
                spellCheck={false}
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-stone-950 p-4 text-xs leading-relaxed text-emerald-100 focus:border-emerald-500 focus:outline-none dark:border-stone-700"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                <span>
                  Tabel tersedia: registrations, payments, payment_status_history, parent_profiles, school_settings, school_quotas, registration_fees, announcements, profiles
                </span>
                <span className="font-mono-tabular">
                  {sqlText.split('\n').length} baris · {sqlText.length} karakter
                </span>
              </div>
            </div>

            {sqlError && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {sqlError}
              </div>
            )}
          </div>

          {/* SQL Output Grid */}
          {sqlResult && (
            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-bold text-stone-950 dark:text-stone-50">
                    Hasil Query SQL
                  </span>
                  <span className="font-mono-tabular text-emerald-800 dark:text-emerald-400">
                    {sqlResult.rowCount} baris · {sqlResult.executionMs} ms
                  </span>
                </div>
                {sqlResult.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportSqlResultCsv}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Hasil CSV</span>
                  </button>
                )}
              </div>

              {sqlResult.rows.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500">
                  Query berhasil dijalankan, 0 baris data ditemukan.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-600 dark:border-stone-800 dark:bg-[#0E1712] dark:text-stone-300">
                        {sqlResult.columns.map((col) => (
                          <th key={col} className="whitespace-nowrap px-3.5 py-2.5">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {sqlResult.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30">
                          {sqlResult.columns.map((col) => {
                            const val = row[col];
                            const formatted =
                              val === null || val === undefined
                                ? '—'
                                : typeof val === 'object'
                                ? JSON.stringify(val)
                                : String(val);
                            return (
                              <td
                                key={col}
                                className="font-mono-tabular max-w-[260px] truncate whitespace-nowrap px-3.5 py-2 text-stone-800 dark:text-stone-200"
                                title={formatted}
                              >
                                {formatted}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: BACKUP DATABASE PER TAHUN AJARAN */}
      {subTab === 'backup' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
            <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
              <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                Backup & Arsip Database Per Tahun Ajaran
              </h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Pilih tahun ajaran untuk mengunduh cadangan penuh data pendaftar, profil orang tua, pembayaran, kuota, dan tarif formulir dalam format JSON, SQL PostgreSQL, atau Excel/CSV.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <div>
                  <label htmlFor="backup-year-select" className="mb-1.5 block text-xs font-semibold">
                    Pilih Tahun Ajaran Backup
                  </label>
                  <select
                    id="backup-year-select"
                    value={selectedBackupYear}
                    onChange={(e) => setSelectedBackupYear(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-semibold dark:border-stone-700 dark:bg-[#0B120E]"
                  >
                    {academicYears.map((y) => (
                      <option key={y.academic_year} value={y.academic_year}>
                        Tahun Ajaran {y.academic_year} {y.is_current ? '(Aktif)' : ''} — {y.registrations_count} pendaftar
                      </option>
                    ))}
                    <option value="ALL">Semua Tahun Ajaran (Backup Penuh)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#0E1712]">
                    <p className="text-[11px] text-stone-500">Data Pendaftar</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold">
                      {selectedYearStats.registrations_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#0E1712]">
                    <p className="text-[11px] text-stone-500">Terverifikasi</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold text-emerald-800 dark:text-emerald-400">
                      {selectedYearStats.verified_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#0E1712]">
                    <p className="text-[11px] text-stone-500">Transaksi Bayar</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold">
                      {selectedYearStats.payments_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#0E1712]">
                    <p className="text-[11px] text-stone-500">Kuota & Tarif</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold">
                      {selectedYearStats.quotas_count + selectedYearStats.fees_count}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <p className="text-xs font-semibold text-stone-700 dark:text-stone-200">
                  Pilih Format Unduhan Arsip
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleBackupDownload('json')}
                    className="flex flex-col items-start justify-between rounded-xl border border-stone-200 bg-stone-50 p-4 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-60 dark:border-stone-800 dark:bg-[#0E1712] dark:hover:border-emerald-700 dark:hover:bg-[#16281F]"
                  >
                    <FileJson className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                    <div className="mt-3">
                      <p className="text-sm font-bold">Backup JSON</p>
                      <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        Arsip terstruktur lengkap seluruh relasi tabel tahun ajaran.
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                      {exportingFormat === 'json' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Unduh .json</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleBackupDownload('sql')}
                    className="flex flex-col items-start justify-between rounded-xl border border-stone-200 bg-stone-50 p-4 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-60 dark:border-stone-800 dark:bg-[#0E1712] dark:hover:border-emerald-700 dark:hover:bg-[#16281F]"
                  >
                    <FileCode2 className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                    <div className="mt-3">
                      <p className="text-sm font-bold">Dump SQL Supabase</p>
                      <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        Skrip PostgreSQL siap impor ke tabel arsip & kuota Supabase.
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-400">
                      {exportingFormat === 'sql' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Unduh .sql</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleBackupDownload('csv')}
                    className="flex flex-col items-start justify-between rounded-xl border border-stone-200 bg-stone-50 p-4 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-60 dark:border-stone-800 dark:bg-[#0E1712] dark:hover:border-emerald-700 dark:hover:bg-[#16281F]"
                  >
                    <FileSpreadsheet className="h-5 w-5 text-sky-700 dark:text-sky-400" />
                    <div className="mt-3">
                      <p className="text-sm font-bold">Rekap Excel / CSV</p>
                      <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        Data tabular calon siswa & status bayar untuk rekapitulasi panitia.
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-sky-800 dark:text-sky-400">
                      {exportingFormat === 'csv' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Unduh .csv</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Backup History Log */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
            <h3 className="text-sm font-bold text-stone-950 dark:text-stone-50">
              Riwayat Backup Database Terbaru
            </h3>
            {backupLogs.length === 0 ? (
              <p className="mt-4 text-xs text-stone-500">
                Belum ada riwayat backup yang dibuat pada sesi server ini.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <th className="py-2.5 pr-4">Nama Berkas</th>
                      <th className="py-2.5 pr-4">Tahun Ajaran</th>
                      <th className="py-2.5 pr-4">Format</th>
                      <th className="py-2.5 pr-4 text-right">Jumlah Siswa</th>
                      <th className="py-2.5 pr-4">Operator</th>
                      <th className="py-2.5">Waktu Backup</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {backupLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="font-mono-tabular py-2.5 pr-4 font-medium">{log.filename}</td>
                        <td className="font-mono-tabular py-2.5 pr-4">
                          {log.academic_year === 'ALL' ? 'Semua Tahun' : log.academic_year}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold uppercase">{log.format}</td>
                        <td className="font-mono-tabular py-2.5 pr-4 text-right">
                          {log.record_count}
                        </td>
                        <td className="py-2.5 pr-4">{log.created_by}</td>
                        <td className="font-mono-tabular py-2.5 text-stone-500">
                          {log.created_at.slice(0, 19).replace('T', ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: PANDUAN INTEGRASI SUPABASE */}
      {subTab === 'panduan' && (
        <div className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
          <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
            <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
              Panduan Integrasi Aplikasi PSB dengan Supabase
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Ikuti 6 langkah terurut di bawah ini untuk menghubungkan PSB Online Sekolah IAS Al-Jannah ke database online Supabase produksi.
            </p>
          </div>

          <ol className="space-y-4 text-xs leading-relaxed text-stone-700 dark:text-stone-300">
            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                01. Buat Project Supabase Baru
              </p>
              <p className="mt-1">
                Masuk ke Dashboard Supabase, klik <strong>New Project</strong>, pilih region{' '}
                <strong>Southeast Asia (Singapore / ap-southeast-1)</strong>, dan simpan password database di password manager sekolah.
              </p>
            </li>

            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                02. Jalankan Skrip Tabel, RLS, Auto-Konfirmasi &amp; Storage
              </p>
              <p className="mt-1">
                Buka tab <strong>SQL Editor</strong> di panel ini, pilih template{' '}
                <strong>Migrasi: Skema Lengkap, RLS, RPC &amp; Storage (001_initial_schema.sql)</strong>, klik <strong>Salin SQL</strong>, lalu jalankan di <strong>Supabase Dashboard → SQL Editor → New query</strong>. Setelah berhasil, jalankan <strong>Migrasi 002</strong>, <strong>Migrasi 003 (Auto-Konfirmasi Akun Ortu)</strong>, dan <strong>seed.sql</strong>.
              </p>
            </li>

            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                03. Verifikasi Langsung dari Menu Admin (Tanpa Konfirmasi User Supabase)
              </p>
              <p className="mt-1">
                Setelah <strong>Migrasi 003</strong> dijalankan di SQL Editor Supabase, administrator tidak perlu lagi membuka menu <strong>Authentication → Users / Providers</strong> untuk mengkonfirmasi email orang tua secara manual. Cukup klik <strong>Verifikasi</strong> di Menu Admin maka orang tua dapat langsung login. Pastikan bucket privat <strong>payment-proofs</strong> dan <strong>student-documents</strong> berstatus <strong>Private</strong>.
              </p>
            </li>

            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                04. Buat &amp; Tetapkan Akun Administrator Resmi
              </p>
              <p className="mt-1">
                Daftarkan email admin (<code className="font-mono-tabular">infopsbaljannah@gmail.com</code> atau <code className="font-mono-tabular">admin1psb@ias-aljannah.sch.id</code>) di <strong>Authentication → Users → Add user</strong>, lalu jalankan template SQL{' '}
                <strong>Migrasi: Tetapkan Administrator (admin psb aj &amp; admin1 psb)</strong> di SQL Editor Supabase agar role berubah menjadi <code className="font-mono-tabular">admin</code>.
              </p>
            </li>

            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                05. Isi &amp; Uji Koneksi di Form Koneksi Supabase
              </p>
              <p className="mt-1">
                Buka <strong>Project Settings → Data API / API</strong> di Supabase, salin <strong>Project URL</strong> dan kunci <strong>anon public</strong> ke tab <strong>Koneksi Supabase</strong> di sebelah, lalu klik <strong>Uji Koneksi Online</strong> untuk memverifikasi seluruh 7 tabel inti.
              </p>
            </li>

            <li className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <p className="text-sm font-bold text-stone-950 dark:text-stone-50">
                06. Pasang Environment Variables (.env / Hosting) untuk Produksi
              </p>
              <p className="mt-1">
                Untuk menyambungkan aplikasi secara permanen bagi seluruh orang tua, salin konfigurasi berikut ke panel Environment Variables hosting (atau file <code className="font-mono-tabular">.env</code>) lalu rebuild aplikasi:
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg bg-stone-950 p-3 text-[11px] text-emerald-100">
                <pre className="font-mono-tabular overflow-x-auto">
                  {`VITE_SUPABASE_URL="${config.supabase_url || 'https://YOUR_PROJECT_REF.supabase.co'}"\nVITE_SUPABASE_ANON_KEY="${config.supabase_anon_key ? '•••••••• (tersimpan di form)' : 'YOUR_SUPABASE_ANON_PUBLIC_KEY'}"`}
                </pre>
                <button
                  type="button"
                  onClick={() => handleCopyText(envSnippet, 'Environment Variables')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900"
                >
                  <Copy className="h-3 w-3" />
                  <span>Salin</span>
                </button>
              </div>
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
