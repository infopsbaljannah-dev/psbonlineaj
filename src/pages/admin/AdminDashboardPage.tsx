import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  Eye,
  FileText,
  HeartPulse,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Paperclip,
  Plus,
  Printer,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PdfReceiptModal } from '../../components/PdfReceiptModal';
import { ProofPreviewModal } from '../../components/ProofPreviewModal';
import {
  PaymentStatusIndicator,
  RegistrationStatusIndicator,
} from '../../components/StatusText';
import { SupabaseDatabasePanel } from '../../components/SupabaseDatabasePanel';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { psbService, type AdminDashboardPayload } from '../../services/psbService';
import type {
  EducationUnit,
  PraDasarMultiFeeRule,
  RegistrationFeeConfig,
  RegistrationPath,
  RegistrationRecord,
  SchoolQuota,
  SchoolSettings,
  UserRole,
} from '../../types/psb';
import {
  computeDossierCompletion,
  exportRegistrationsToCSV,
  formatCurrencyIDR,
  isRegistrationVerified,
  STANDARD_DOCUMENT_SLOTS,
} from '../../utils/psbLogic';

type AdminTab = 'statistik' | 'pendaftar' | 'verifikasi' | 'pengaturan' | 'akun' | 'database';

interface AdminDashboardPageProps {
  onNavigate: (path: string) => void;
}

const ALL_PATHS: RegistrationPath[] = [
  'Beasiswa Prestasi',
  'Early Bird',
  'Pindahan',
  'Gelombang 1',
  'Gelombang 2',
];

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const { user, token, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('statistik');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters for Data Pendaftar
  const [searchQuery, setSearchQuery] = useState('');
  const [filterUnit, setFilterUnit] = useState<string>('ALL');
  const [filterLevel, setFilterLevel] = useState<string>('ALL');
  const [filterPath, setFilterPath] = useState<string>('ALL');
  const [filterPayStatus, setFilterPayStatus] = useState<string>('ALL');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Detail & Receipt Modals
  const [detailTarget, setDetailTarget] = useState<RegistrationRecord | null>(null);
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    mode: 'receipt' | 'form';
    reg: RegistrationRecord | null;
  }>({ open: false, mode: 'receipt', reg: null });
  const [proofModal, setProofModal] = useState<{
    open: boolean;
    filePath: string | null;
    fileName: string | null;
    fileMime: string | null;
    title?: string | null;
  }>({ open: false, filePath: null, fileName: null, fileMime: null, title: null });

  // Payment & Account Verification State
  const [verifyTarget, setVerifyTarget] = useState<{
    reg: RegistrationRecord;
    decision: 'verified' | 'rejected';
  } | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyingRowId, setVerifyingRowId] = useState<string | null>(null);
  const [verifyingAccountId, setVerifyingAccountId] = useState<string | null>(null);

  // Settings Form State
  const [editSettings, setEditSettings] = useState<SchoolSettings | null>(null);
  const [editQuotas, setEditQuotas] = useState<SchoolQuota[]>([]);
  const [editFees, setEditFees] = useState<RegistrationFeeConfig[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);

  // Announcements state
  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnContent, setNewAnnContent] = useState('');
  const [savingAnn, setSavingAnn] = useState(false);

  // Account management confirmation
  const [userConfirm, setUserConfirm] = useState<{
    userId: string;
    username: string;
    action: 'toggle_active' | 'toggle_role';
    nextActive?: boolean;
    nextRole?: UserRole;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const payload = await psbService.getAdminDashboard(token);
      setData(payload);
      setEditSettings(payload.overview.settings);
      setEditQuotas(payload.allQuotas);
      setEditFees(payload.allFees);
      setDetailTarget((prev) =>
        prev ? payload.registrations.find((item) => item.id === prev.id) || null : null
      );
      return payload;
    } catch (err) {
      showToast(
        'Gagal memuat dashboard admin',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const registrations = data?.registrations || [];

  const stats = useMemo(() => {
    const units: EducationUnit[] = ['Pra Dasar', 'SD', 'SMP', 'SMA'];
    const byUnit = Object.fromEntries(
      units.map((u) => [u, registrations.filter((r) => r.unit === u).length])
    ) as Record<EducationUnit, number>;

    const pendingPay = registrations.filter(
      (r) => r.payment?.payment_status === 'pending_verification'
    ).length;
    const verifiedPay = registrations.filter(
      (r) => r.payment?.payment_status === 'verified'
    ).length;
    const rejectedPay = registrations.filter(
      (r) => r.payment?.payment_status === 'rejected'
    ).length;

    const byPath = ALL_PATHS.map((p) => ({
      path: p,
      count: registrations.filter((r) => r.registration_path === p).length,
    }));

    // Group registrations by date (YYYY-MM-DD) sorted ascending
    const dateMap = new Map<string, number>();
    for (const r of registrations) {
      const day = r.created_at.slice(0, 10);
      dateMap.set(day, (dateMap.get(day) || 0) + 1);
    }
    const timeline = Array.from(dateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, count]) => ({ date, count }));

    return {
      total: registrations.length,
      byUnit,
      pendingPay,
      verifiedPay,
      rejectedPay,
      byPath,
      timeline,
    };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    return registrations.filter((r) => {
      const q = searchQuery.trim().toLowerCase();
      if (
        q &&
        !r.student_name.toLowerCase().includes(q) &&
        !r.registration_number.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (filterUnit !== 'ALL' && r.unit !== filterUnit) return false;
      if (
        filterLevel !== 'ALL' &&
        !r.education_levels.some((l) => l.toLowerCase() === filterLevel.toLowerCase())
      ) {
        return false;
      }
      if (filterPath !== 'ALL' && r.registration_path !== filterPath) return false;
      if (filterPayStatus !== 'ALL' && (r.payment?.payment_status || 'unpaid') !== filterPayStatus) {
        return false;
      }
      const regDate = r.created_at.slice(0, 10);
      if (filterDateFrom && regDate < filterDateFrom) return false;
      if (filterDateTo && regDate > filterDateTo) return false;
      return true;
    });
  }, [
    registrations,
    searchQuery,
    filterUnit,
    filterLevel,
    filterPath,
    filterPayStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRegistrations.length / pageSize));
  const paginatedRegistrations = filteredRegistrations.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const uniqueLevels = useMemo(() => {
    const set = new Set<string>();
    for (const r of registrations) {
      for (const l of r.education_levels) set.add(l);
    }
    return Array.from(set);
  }, [registrations]);

  const handleExportCsv = () => {
    const csv = exportRegistrationsToCSV(filteredRegistrations);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data-pendaftar-psb-aljannah-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Ekspor CSV berhasil', `${filteredRegistrations.length} data pendaftar diunduh.`, 'success');
  };

  const handleVerifyDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !verifyTarget?.reg.payment) return;
    if (verifyTarget.decision === 'rejected' && !adminNoteInput.trim()) {
      showToast('Catatan wajib diisi', 'Tuliskan alasan penolakan untuk orang tua.', 'error');
      return;
    }
    setVerifying(true);
    try {
      await psbService.verifyPayment(
        token,
        verifyTarget.reg.payment.id,
        verifyTarget.decision,
        adminNoteInput.trim()
      );
      setVerifyTarget(null);
      setAdminNoteInput('');
      await loadDashboard();
      showToast(
        verifyTarget.decision === 'verified' ? 'Pembayaran disetujui' : 'Pembayaran ditolak',
        undefined,
        'success'
      );
    } catch (err) {
      showToast('Gagal memproses verifikasi', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editSettings) return;
    setSavingSettings(true);
    try {
      await psbService.saveSchoolSettings(token, {
        settings: editSettings,
        quotas: editQuotas,
        fees: editFees,
      });
      await loadDashboard();
      showToast('Pengaturan PSB disimpan', 'Kuota, biaya, dan periode telah diperbarui.', 'success');
    } catch (err) {
      showToast('Gagal menyimpan pengaturan', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newAnnTitle.trim() || !newAnnContent.trim()) return;
    setSavingAnn(true);
    try {
      await psbService.createAnnouncement(token, {
        title: newAnnTitle.trim(),
        content: newAnnContent.trim(),
        is_active: true,
      });
      setNewAnnTitle('');
      setNewAnnContent('');
      await loadDashboard();
      showToast('Pengumuman ditambahkan', undefined, 'success');
    } catch (err) {
      showToast('Gagal menambah pengumuman', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleToggleAnnouncement = async (id: string, is_active: boolean) => {
    if (!token) return;
    try {
      await psbService.updateAnnouncement(token, id, { is_active: !is_active });
      await loadDashboard();
    } catch (err) {
      showToast('Gagal mengubah status pengumuman', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!token) return;
    try {
      await psbService.deleteAnnouncement(token, id);
      await loadDashboard();
      showToast('Pengumuman dihapus', undefined, 'info');
    } catch (err) {
      showToast('Gagal menghapus pengumuman', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleConfirmUserAction = async () => {
    if (!token || !userConfirm) return;
    try {
      await psbService.updateUserAccount(token, userConfirm.userId, {
        is_active: userConfirm.action === 'toggle_active' ? userConfirm.nextActive : undefined,
        role: userConfirm.action === 'toggle_role' ? userConfirm.nextRole : undefined,
      });
      setUserConfirm(null);
      await loadDashboard();
      showToast('Akun diperbarui', undefined, 'success');
    } catch (err) {
      showToast('Gagal memperbarui akun', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleVerifyFromList = async (reg: RegistrationRecord) => {
    if (!token) return;
    setVerifyingRowId(reg.id);
    try {
      await psbService.updateRegistrationStatus(token, reg.id, 'verified', false, {
        verify_payment: true,
      });
      await loadDashboard();
      showToast(
        'Pendaftaran & akun diverifikasi',
        `Orang tua untuk ${reg.student_name} (${reg.registration_number}) kini sudah dapat login.`,
        'success'
      );
    } catch (err) {
      showToast(
        'Gagal memverifikasi pendaftaran',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setVerifyingRowId(null);
    }
  };

  const handleVerifyParentAccount = async (userId: string, username: string) => {
    if (!token) return;
    setVerifyingAccountId(userId);
    try {
      await psbService.verifyParentAccountAdmin(token, userId);
      await loadDashboard();
      showToast(
        'Akun orang tua diverifikasi',
        `Akun "${username}" telah diaktifkan dan pendaftaran disetujui untuk login.`,
        'success'
      );
    } catch (err) {
      showToast(
        'Gagal memverifikasi akun orang tua',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setVerifyingAccountId(null);
    }
  };

  const handleLogoutConfirm = async () => {
    await logout();
    setLogoutConfirmOpen(false);
    onNavigate('/');
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'statistik', label: 'Dashboard Statistik', icon: BarChart3 },
    { id: 'pendaftar', label: 'Data Pendaftar', icon: Users },
    {
      id: 'verifikasi',
      label: 'Verifikasi Pembayaran',
      icon: CreditCard,
      badge: stats.pendingPay,
    },
    { id: 'pengaturan', label: 'Pengaturan PSB', icon: Settings },
    { id: 'akun', label: 'Manajemen Akun', icon: ShieldCheck },
    { id: 'database', label: 'Database Supabase', icon: Database },
  ];

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900 dark:bg-[#0B120E] dark:text-stone-100">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-68 flex-col border-r border-stone-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 dark:border-stone-800 dark:bg-[#111C16] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-stone-200 px-5 dark:border-stone-800">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <BrandLogo className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-emerald-950 dark:text-stone-100">
                ADMIN PSB AL-JANNAH
              </p>
              <p className="truncate text-[11px] text-amber-700 dark:text-amber-400">
                Panel Administrator
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup sidebar"
            className="rounded-lg p-1.5 text-stone-500 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Navigasi Admin PSB" className="flex-1 space-y-1 p-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-bold ${
                      active ? 'text-amber-300' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-stone-200 p-4 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-16 items-center justify-between border-b border-stone-200 bg-white px-4 sm:px-6 dark:border-stone-800 dark:bg-[#111C16]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu admin"
              className="rounded-lg border border-stone-200 p-2 lg:hidden dark:border-stone-700"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-bold">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <span className="hidden text-xs font-medium text-stone-600 sm:inline dark:text-stone-300">
              Admin: {user?.username}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-stone-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span>Memuat data administrasi PSB...</span>
            </div>
          ) : (
            <>
              {/* TAB A: DASHBOARD STATISTIK */}
              {activeTab === 'statistik' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                    <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#121D17]">
                      <p className="text-xs text-stone-500">Total Pendaftar</p>
                      <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-stone-950 dark:text-stone-50">
                        {stats.total}
                      </p>
                    </div>
                    {(['Pra Dasar', 'SD', 'SMP', 'SMA'] as EducationUnit[]).map((u) => (
                      <div
                        key={u}
                        className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#121D17]"
                      >
                        <p className="text-xs text-stone-500">Unit {u}</p>
                        <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-emerald-800 dark:text-emerald-400">
                          {stats.byUnit[u]}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                      <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                        Menunggu Verifikasi Pembayaran
                      </p>
                      <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-amber-900 dark:text-amber-200">
                        {stats.pendingPay}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                      <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        Pembayaran Terverifikasi
                      </p>
                      <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-emerald-900 dark:text-emerald-200">
                        {stats.verifiedPay}
                      </p>
                    </div>
                    <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                      <p className="text-xs font-medium text-red-800 dark:text-red-300">
                        Pembayaran Ditolak
                      </p>
                      <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-red-900 dark:text-red-200">
                        {stats.rejectedPay}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Jalur Breakdown */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-5 dark:border-stone-800 dark:bg-[#121D17]">
                      <h2 className="text-sm font-bold">Statistik Berdasarkan Jalur</h2>
                      <div className="mt-4 space-y-3">
                        {stats.byPath.map((item) => {
                          const pct =
                            stats.total > 0 ? Math.round((item.count / stats.total) * 100) : 0;
                          return (
                            <div key={item.path}>
                              <div className="flex justify-between text-xs">
                                <span className="font-medium">{item.path}</span>
                                <span className="font-mono-tabular font-semibold">
                                  {item.count} ({pct}%)
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800">
                                <div
                                  className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Time-series Bar Chart */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-7 dark:border-stone-800 dark:bg-[#121D17]">
                      <h2 className="text-sm font-bold">Grafik Pendaftaran Berdasarkan Waktu</h2>
                      {stats.timeline.length === 0 ? (
                        <p className="mt-8 text-center text-xs text-stone-500">
                          Belum ada data pendaftaran.
                        </p>
                      ) : (
                        <div className="mt-6">
                          <div className="flex h-44 items-end gap-3 border-b border-stone-200 pb-2 dark:border-stone-800">
                            {(() => {
                              const maxCount = Math.max(...stats.timeline.map((t) => t.count), 1);
                              return stats.timeline.map((t) => {
                                const heightPct = Math.max(12, Math.round((t.count / maxCount) * 100));
                                return (
                                  <div
                                    key={t.date}
                                    className="flex flex-1 flex-col items-center gap-1.5"
                                  >
                                    <span className="font-mono-tabular text-[11px] font-bold text-emerald-800 dark:text-emerald-400">
                                      {t.count}
                                    </span>
                                    <div
                                      className="w-full max-w-[36px] rounded-t-md bg-emerald-700 transition-all dark:bg-emerald-500"
                                      style={{ height: `${heightPct}%` }}
                                      title={`${t.date}: ${t.count} pendaftar`}
                                    />
                                  </div>
                                );
                              });
                            })()}
                          </div>
                          <div className="mt-2 flex gap-3">
                            {stats.timeline.map((t) => (
                              <div
                                key={t.date}
                                className="font-mono-tabular flex-1 truncate text-center text-[10px] text-stone-500"
                              >
                                {t.date.slice(5)}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB B: DATA PENDAFTAR */}
              {activeTab === 'pendaftar' && (
                <div className="space-y-5">
                  <div className="no-print rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#121D17]">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                      <div className="relative lg:col-span-2">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setPage(1);
                          }}
                          placeholder="Cari nama siswa atau no. PSB..."
                          aria-label="Cari pendaftar"
                          className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>

                      <select
                        aria-label="Filter Unit"
                        value={filterUnit}
                        onChange={(e) => {
                          setFilterUnit(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                      >
                        <option value="ALL">Semua Unit</option>
                        <option value="Pra Dasar">Pra Dasar</option>
                        <option value="SD">SD</option>
                        <option value="SMP">SMP</option>
                        <option value="SMA">SMA</option>
                      </select>

                      <select
                        aria-label="Filter Jenjang"
                        value={filterLevel}
                        onChange={(e) => {
                          setFilterLevel(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                      >
                        <option value="ALL">Semua Jenjang</option>
                        {uniqueLevels.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filter Jalur"
                        value={filterPath}
                        onChange={(e) => {
                          setFilterPath(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                      >
                        <option value="ALL">Semua Jalur</option>
                        {ALL_PATHS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filter Status Pembayaran"
                        value={filterPayStatus}
                        onChange={(e) => {
                          setFilterPayStatus(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                      >
                        <option value="ALL">Semua Status Bayar</option>
                        <option value="unpaid">Belum Upload</option>
                        <option value="pending_verification">Menunggu Verifikasi</option>
                        <option value="verified">Terverifikasi</option>
                        <option value="rejected">Ditolak</option>
                      </select>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3 dark:border-stone-800">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-stone-500">Tanggal daftar:</span>
                        <input
                          type="date"
                          aria-label="Tanggal mulai"
                          value={filterDateFrom}
                          onChange={(e) => setFilterDateFrom(e.target.value)}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                        <span>s.d.</span>
                        <input
                          type="date"
                          aria-label="Tanggal akhir"
                          value={filterDateTo}
                          onChange={(e) => setFilterDateTo(e.target.value)}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export Excel / CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Cetak Data</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#121D17]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                          <th className="px-3 py-3">No. PSB</th>
                          <th className="px-3 py-3">Nama Siswa</th>
                          <th className="px-3 py-3">Unit & Jenjang</th>
                          <th className="px-3 py-3">Jalur</th>
                          <th className="px-3 py-3">Status Daftar</th>
                          <th className="px-3 py-3">Status Bayar</th>
                          <th className="px-3 py-3">Kelengkapan</th>
                          <th className="px-3 py-3 text-right">Biaya</th>
                          <th className="no-print px-3 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {paginatedRegistrations.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-3 py-10 text-center text-stone-500">
                              Tidak ada data pendaftar yang sesuai dengan filter.
                            </td>
                          </tr>
                        ) : (
                          paginatedRegistrations.map((reg) => {
                            const verified = isRegistrationVerified(reg);
                            const completion = computeDossierCompletion(reg, reg.parent_profile);
                            return (
                              <tr
                                key={reg.id}
                                className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40"
                              >
                                <td className="font-mono-tabular whitespace-nowrap px-3 py-2.5 font-semibold text-emerald-800 dark:text-emerald-400">
                                  {reg.registration_number}
                                </td>
                                <td className="px-3 py-2.5">
                                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                                    {reg.student_name}
                                  </p>
                                  <p className="text-[11px] text-stone-500">
                                    {reg.created_at.slice(0, 10)}
                                  </p>
                                </td>
                                <td className="px-3 py-2.5">
                                  <p className="font-medium">{reg.unit}</p>
                                  <p className="text-[11px] text-stone-500">
                                    {reg.education_levels.join(', ')}
                                  </p>
                                </td>
                                <td className="px-3 py-2.5">{reg.registration_path}</td>
                                <td className="px-3 py-2.5">
                                  <RegistrationStatusIndicator status={reg.registration_status} />
                                </td>
                                <td className="px-3 py-2.5">
                                  <PaymentStatusIndicator
                                    status={reg.payment?.payment_status || 'unpaid'}
                                  />
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5">
                                  {!verified ? (
                                    <span className="text-[11px] text-stone-400">Belum Verifikasi</span>
                                  ) : completion.percentage === 100 ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                      Lengkap 100%
                                    </span>
                                  ) : (
                                    <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                      Berkas: {completion.percentage}%
                                    </span>
                                  )}
                                </td>
                                <td className="font-mono-tabular whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                                  {formatCurrencyIDR(reg.payment?.payment_amount || 0)}
                                </td>
                                <td className="no-print whitespace-nowrap px-3 py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    {!verified && (
                                      <button
                                        type="button"
                                        disabled={verifyingRowId === reg.id}
                                        onClick={() => handleVerifyFromList(reg)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2 py-1 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                                      >
                                        <UserCheck className="h-3.5 w-3.5" />
                                        <span>
                                          {verifyingRowId === reg.id ? 'Proses...' : 'Verifikasi'}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setDetailTarget(reg)}
                                      className="rounded-lg border border-stone-300 px-2 py-1 font-semibold hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
                                    >
                                      Detail
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPdfModal({ open: true, mode: 'receipt', reg })
                                      }
                                      className="rounded-lg bg-emerald-800 px-2 py-1 font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                                    >
                                      Nota
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>

                    {/* Pagination */}
                    <div className="no-print flex items-center justify-between border-t border-stone-200 px-4 py-3 text-xs dark:border-stone-800">
                      <span className="text-stone-500">
                        Menampilkan {paginatedRegistrations.length} dari {filteredRegistrations.length} pendaftar
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-stone-300 px-3 py-1 disabled:opacity-50 dark:border-stone-700"
                        >
                          Sebelumnya
                        </button>
                        <span className="font-mono-tabular">
                          {page} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={page >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                          className="rounded-lg border border-stone-300 px-3 py-1 disabled:opacity-50 dark:border-stone-700"
                        >
                          Berikutnya
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB C: VERIFIKASI PEMBAYARAN */}
              {activeTab === 'verifikasi' && (
                <div className="space-y-4">
                  {registrations.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500 dark:border-stone-800 dark:bg-[#121D17]">
                      Belum ada transaksi pembayaran yang masuk.
                    </div>
                  ) : (
                    registrations.map((reg) => {
                      const pay = reg.payment;
                      if (!pay) return null;
                      return (
                        <div
                          key={reg.id}
                          className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-[#121D17]"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                              <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">
                                {reg.registration_number}
                              </span>
                              <span>·</span>
                              <span className="font-mono-tabular">{pay.payment_number}</span>
                              <span>·</span>
                              <PaymentStatusIndicator status={pay.payment_status} />
                            </div>
                            <h3 className="text-base font-bold">{reg.student_name}</h3>
                            <p className="text-xs text-stone-600 dark:text-stone-300">
                              {reg.unit} ({reg.education_levels.join(', ')}) · Nominal:{' '}
                              <strong className="font-mono-tabular">
                                {formatCurrencyIDR(pay.payment_amount)}
                              </strong>{' '}
                              · File: {pay.proof_file_name || 'Belum diunggah'}
                            </p>
                            {pay.admin_notes && (
                              <p className="text-xs text-stone-500">
                                Catatan: {pay.admin_notes}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setProofModal({
                                  open: true,
                                  filePath: pay.proof_file_path,
                                  fileName: pay.proof_file_name,
                                  fileMime: pay.proof_file_mime,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>Lihat Bukti</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setVerifyTarget({ reg, decision: 'verified' });
                                setAdminNoteInput('Pembayaran terverifikasi sesuai mutasi BSI.');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Setujui</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setVerifyTarget({ reg, decision: 'rejected' });
                                setAdminNoteInput('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB D: PENGATURAN PSB */}
              {activeTab === 'pengaturan' && editSettings && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSaveSettings}
                    className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
                      <h2 className="text-base font-bold">Konfigurasi Umum, Kuota & Biaya PSB</h2>
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                      >
                        {savingSettings ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        <span>Simpan Pengaturan</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-medium">Tahun Ajaran</label>
                        <input
                          type="text"
                          value={editSettings.academic_year}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, academic_year: e.target.value })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Tanggal Mulai</label>
                        <input
                          type="date"
                          value={editSettings.registration_start}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, registration_start: e.target.value })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Tanggal Selesai</label>
                        <input
                          type="date"
                          value={editSettings.registration_end}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, registration_end: e.target.value })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Status Pendaftaran</label>
                        <select
                          value={editSettings.registration_open ? 'open' : 'closed'}
                          onChange={(e) =>
                            setEditSettings({
                              ...editSettings,
                              registration_open: e.target.value === 'open',
                            })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        >
                          <option value="open">Dibuka</option>
                          <option value="closed">Ditutup</option>
                        </select>
                      </div>
                    </div>

                    {/* Bank & Multi-Select Pra Dasar Fee Rule */}
                    <div className="grid grid-cols-1 gap-4 border-t border-stone-100 pt-4 sm:grid-cols-4 dark:border-stone-800">
                      <div>
                        <label className="mb-1 block text-xs font-medium">Bank Tujuan</label>
                        <input
                          type="text"
                          value={editSettings.bank_name}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, bank_name: e.target.value })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Nomor Rekening</label>
                        <input
                          type="text"
                          value={editSettings.account_number}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, account_number: e.target.value })
                          }
                          className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Atas Nama</label>
                        <input
                          type="text"
                          value={editSettings.account_holder}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, account_holder: e.target.value })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Aturan Pilihan Ganda Pra Dasar
                        </label>
                        <select
                          value={editSettings.pra_dasar_multi_fee_rule}
                          onChange={(e) =>
                            setEditSettings({
                              ...editSettings,
                              pra_dasar_multi_fee_rule: e.target.value as PraDasarMultiFeeRule,
                            })
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        >
                          <option value="highest">1 Biaya Tertinggi (Default)</option>
                          <option value="first">Tarif Jenjang Pertama</option>
                          <option value="sum_non_inclusion">Jumlahkan Semua Jenjang</option>
                        </select>
                      </div>
                    </div>

                    {/* Available Paths */}
                    <div className="border-t border-stone-100 pt-4 dark:border-stone-800">
                      <span className="mb-2 block text-xs font-semibold">
                        Jalur Pendaftaran Tersedia
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {ALL_PATHS.map((p) => {
                          const checked = editSettings.available_paths.includes(p);
                          return (
                            <label
                              key={p}
                              className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 px-3 py-1.5 text-xs dark:border-stone-700"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? editSettings.available_paths.filter((x) => x !== p)
                                    : [...editSettings.available_paths, p];
                                  if (next.length > 0) {
                                    setEditSettings({ ...editSettings, available_paths: next });
                                  }
                                }}
                              />
                              <span>{p}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Quotas */}
                    <div className="border-t border-stone-100 pt-4 dark:border-stone-800">
                      <span className="mb-2 block text-xs font-semibold">Kuota Maksimal Per Unit</span>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {editQuotas.map((q) => (
                          <div key={q.id}>
                            <label className="mb-1 block text-xs text-stone-500">{q.unit}</label>
                            <input
                              type="number"
                              min={0}
                              value={q.quota}
                              onChange={(e) =>
                                setEditQuotas((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id
                                      ? { ...item, quota: Math.max(0, Number(e.target.value)) }
                                      : item
                                  )
                                )
                              }
                              className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Fees */}
                    <div className="border-t border-stone-100 pt-4 dark:border-stone-800">
                      <span className="mb-2 block text-xs font-semibold">
                        Biaya Formulir Per Jenjang & Tambahan Inklusi (IDR)
                      </span>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {editFees.map((f) => (
                          <div key={f.id}>
                            <label className="mb-1 block text-xs text-stone-500">
                              {f.unit} — {f.education_level}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={50000}
                              value={f.fee_amount}
                              onChange={(e) =>
                                setEditFees((prev) =>
                                  prev.map((item) =>
                                    item.id === f.id
                                      ? { ...item, fee_amount: Math.max(0, Number(e.target.value)) }
                                      : item
                                  )
                                )
                              }
                              className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                            />
                          </div>
                        ))}
                        <div>
                          <label className="mb-1 block text-xs font-medium text-amber-700 dark:text-amber-400">
                            Tambahan Layanan Inklusi
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={50000}
                            value={editFees[0]?.additional_inclusion_fee ?? 200000}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value));
                              setEditFees((prev) =>
                                prev.map((item) => ({ ...item, additional_inclusion_fee: val }))
                              );
                            }}
                            className="font-mono-tabular w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm dark:border-amber-800 dark:bg-[#0B120E]"
                          />
                        </div>
                      </div>
                    </div>
                  </form>

                  {/* Announcements Management */}
                  <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
                    <h2 className="text-base font-bold">Informasi Pengumuman Sekolah</h2>
                    <form onSubmit={handleCreateAnnouncement} className="mt-4 space-y-3">
                      <input
                        type="text"
                        required
                        placeholder="Judul pengumuman baru"
                        value={newAnnTitle}
                        onChange={(e) => setNewAnnTitle(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                      <textarea
                        rows={2}
                        required
                        placeholder="Isi pengumuman untuk orang tua..."
                        value={newAnnContent}
                        onChange={(e) => setNewAnnContent(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                      <button
                        type="submit"
                        disabled={savingAnn}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{savingAnn ? 'Menyimpan...' : 'Terbitkan Pengumuman'}</span>
                      </button>
                    </form>

                    <div className="mt-6 space-y-3">
                      {(data?.allAnnouncements || []).map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200 p-4 sm:flex-row sm:items-center dark:border-stone-800"
                        >
                          <div>
                            <p className="text-xs text-stone-400">
                              {a.created_at.slice(0, 10)} · {a.is_active ? 'Aktif' : 'Nonaktif'}
                            </p>
                            <p className="text-sm font-semibold">{a.title}</p>
                            <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
                              {a.content}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleAnnouncement(a.id, a.is_active)}
                              className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold dark:border-stone-700"
                            >
                              {a.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnouncement(a.id)}
                              aria-label={`Hapus pengumuman ${a.title}`}
                              className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB E: MANAJEMEN AKUN */}
              {activeTab === 'akun' && (
                <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#121D17]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                        <th className="px-4 py-3">Username & Email</th>
                        <th className="px-4 py-3">Nama Orang Tua</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {(data?.users || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                            Belum ada akun pengguna terdaftar.
                          </td>
                        </tr>
                      ) : (
                        (data?.users || []).map((u) => {
                          const regCount = u.registrations_count ?? 0;
                          const verifiedCount = u.verified_registrations_count ?? 0;
                          const isPendingVerification =
                            u.role === 'parent' && regCount > 0 && verifiedCount === 0;
                          const canVerifyAccount = u.role === 'parent' && verifiedCount === 0;
                          return (
                            <tr key={u.id}>
                              <td className="px-4 py-3">
                                <p className="font-semibold">{u.username}</p>
                                <p className="text-[11px] text-stone-500">{u.email}</p>
                              </td>
                              <td className="px-4 py-3 text-stone-600 dark:text-stone-300">
                                <p>{u.father_name ? `${u.father_name} / ${u.mother_name}` : '—'}</p>
                                {u.role === 'parent' && (
                                  <p className="text-[11px] text-stone-500">
                                    {regCount} pendaftaran ({verifiedCount} terverifikasi)
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 font-semibold uppercase">{u.role}</td>
                              <td className="px-4 py-3">
                                {!u.is_active ? (
                                  <span className="font-semibold text-red-600 dark:text-red-400">
                                    Nonaktif
                                  </span>
                                ) : isPendingVerification ? (
                                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                                    Menunggu Verifikasi
                                  </span>
                                ) : u.role === 'parent' ? (
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    Terverifikasi & Aktif
                                  </span>
                                ) : (
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    Aktif
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex flex-wrap justify-end gap-2">
                                  {canVerifyAccount && (
                                    <button
                                      type="button"
                                      disabled={verifyingAccountId === u.id}
                                      onClick={() => handleVerifyParentAccount(u.id, u.username)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
                                    >
                                      <UserCheck className="h-3.5 w-3.5" />
                                      <span>
                                        {verifyingAccountId === u.id
                                          ? 'Memproses...'
                                          : 'Verifikasi Akun'}
                                      </span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={u.id === user?.id}
                                    onClick={() =>
                                      setUserConfirm({
                                        userId: u.id,
                                        username: u.username,
                                        action: 'toggle_active',
                                        nextActive: !u.is_active,
                                      })
                                    }
                                    className="rounded-lg border border-stone-300 px-2.5 py-1 font-semibold disabled:opacity-40 dark:border-stone-700"
                                  >
                                    {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={u.id === user?.id}
                                    onClick={() =>
                                      setUserConfirm({
                                        userId: u.id,
                                        username: u.username,
                                        action: 'toggle_role',
                                        nextRole: u.role === 'admin' ? 'parent' : 'admin',
                                      })
                                    }
                                    className="rounded-lg border border-stone-300 px-2.5 py-1 font-semibold disabled:opacity-40 dark:border-stone-700"
                                  >
                                    {u.role === 'admin' ? 'Jadikan Parent' : 'Jadikan Admin'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB F: PENGATURAN DATABASE SUPABASE */}
              {activeTab === 'database' && (
                <SupabaseDatabasePanel
                  currentAcademicYear={data?.overview.settings.academic_year || '2026/2027'}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* VERIFY / REJECT MODAL */}
      {verifyTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Verifikasi Pembayaran"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleVerifyDecision}
            className="w-full max-w-md space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#131F18]"
          >
            <h3 className="text-base font-bold">
              {verifyTarget.decision === 'verified'
                ? 'Setujui Pembayaran Formulir'
                : 'Tolak Pembayaran Formulir'}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Pendaftar: <strong>{verifyTarget.reg.student_name}</strong> (
              {verifyTarget.reg.registration_number}) ·{' '}
              <strong className="font-mono-tabular">
                {formatCurrencyIDR(verifyTarget.reg.payment?.payment_amount || 0)}
              </strong>
            </p>
            <div>
              <label htmlFor="admin-note" className="mb-1 block text-xs font-medium">
                {verifyTarget.decision === 'rejected'
                  ? 'Catatan Alasan Penolakan (Wajib) *'
                  : 'Catatan Verifikasi (Opsional)'}
              </label>
              <textarea
                id="admin-note"
                rows={3}
                required={verifyTarget.decision === 'rejected'}
                value={adminNoteInput}
                onChange={(e) => setAdminNoteInput(e.target.value)}
                placeholder={
                  verifyTarget.decision === 'rejected'
                    ? 'Contoh: Nominal transfer kurang atau bukti buram, mohon unggah ulang.'
                    : 'Pembayaran sesuai mutasi Bank BSI.'
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold dark:border-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={verifying}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                  verifyTarget.decision === 'verified' ? 'bg-emerald-800' : 'bg-red-600'
                }`}
              >
                {verifying
                  ? 'Menyimpan...'
                  : verifyTarget.decision === 'verified'
                  ? 'Konfirmasi Setujui'
                  : 'Konfirmasi Tolak'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detail Data Pendaftar"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#131F18]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-base font-bold">
                  Data Lengkap — {detailTarget.registration_number}
                </h3>
                <RegistrationStatusIndicator status={detailTarget.registration_status} />
                <PaymentStatusIndicator
                  status={detailTarget.payment?.payment_status || 'unpaid'}
                />
              </div>
              <button type="button" onClick={() => setDetailTarget(null)} aria-label="Tutup detail">
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const summary = computeDossierCompletion(detailTarget, detailTarget.parent_profile);
              const se = detailTarget.student_extended;
              const pe = detailTarget.parent_profile?.extended_profile;
              const hp = detailTarget.health_profile;
              const docs = detailTarget.documents || [];
              const extraDocs = docs.filter((d) => d.doc_type === 'dokumen_pendukung');

              return (
                <div className="mt-4 space-y-5 text-xs">
                  {/* Completion Banner */}
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#0E1712]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-stone-800 dark:text-stone-100">
                        Progres Pengisian Data & Berkas Pasca-Verifikasi
                      </span>
                      <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                        {summary.percentage}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-all dark:bg-emerald-500"
                        style={{ width: `${summary.percentage}%` }}
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-stone-500 sm:grid-cols-4">
                      <span>Profil Siswa: {summary.studentDone ? 'Lengkap' : 'Belum Lengkap'}</span>
                      <span>Data Orang Tua: {summary.parentDone ? 'Lengkap' : 'Belum Lengkap'}</span>
                      <span>Data Kesehatan: {summary.healthDone ? 'Lengkap' : 'Belum Lengkap'}</span>
                      <span>
                        Berkas Wajib: {summary.uploadedRequiredDocsCount}/{summary.totalRequiredDocsCount}
                      </span>
                    </div>
                  </div>

                  {/* Basic Info */}
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 p-4 sm:grid-cols-2 dark:border-stone-800">
                    <div><span className="text-stone-500">Nama Siswa</span><p className="text-sm font-semibold">{detailTarget.student_name}</p></div>
                    <div><span className="text-stone-500">TTL / Umur</span><p className="text-sm font-semibold">{detailTarget.birth_place}, {detailTarget.birth_date} ({detailTarget.age_label})</p></div>
                    <div><span className="text-stone-500">Unit & Jenjang</span><p className="text-sm font-semibold">{detailTarget.unit} · {detailTarget.education_levels.join(', ')}</p></div>
                    <div><span className="text-stone-500">Jalur & Kontak Prosedur</span><p className="text-sm font-semibold">{detailTarget.registration_path} · {detailTarget.procedure_contact}</p></div>
                    <div className="sm:col-span-2"><span className="text-stone-500">Alamat</span><p className="font-semibold">{detailTarget.student_address}</p></div>
                    <div><span className="text-stone-500">Ayah</span><p className="font-semibold">{detailTarget.parent_profile?.father_name || '—'} ({detailTarget.parent_profile?.father_phone || '—'})</p></div>
                    <div><span className="text-stone-500">Ibu</span><p className="font-semibold">{detailTarget.parent_profile?.mother_name || '—'} ({detailTarget.parent_profile?.mother_phone || '—'})</p></div>
                    <div className="sm:col-span-2"><span className="text-stone-500">Sumber Informasi</span><p className="font-semibold">{detailTarget.information_sources.join(', ')} {detailTarget.other_information_source ? `(${detailTarget.other_information_source})` : ''}</p></div>
                  </div>

                  {/* Extended Student Profile */}
                  <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                    <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                      <FileText className="h-3.5 w-3.5" />
                      <span>Profil Lengkap Siswa</span>
                    </h4>
                    {!se ? (
                      <p className="text-stone-500">Orang tua belum mengisi profil lengkap siswa.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div><span className="text-stone-500">NIK Siswa</span><p className="font-mono-tabular font-semibold">{se.nik || '—'}</p></div>
                        <div><span className="text-stone-500">Nomor KK</span><p className="font-mono-tabular font-semibold">{se.family_card_number || '—'}</p></div>
                        <div><span className="text-stone-500">No. Akta Lahir</span><p className="font-semibold">{se.birth_certificate_number || '—'}</p></div>
                        <div><span className="text-stone-500">Anak ke / Saudara</span><p className="font-semibold">{se.child_order ?? '—'} dari {se.siblings_total ?? '—'} bersaudara</p></div>
                        <div><span className="text-stone-500">Agama / Kewarganegaraan</span><p className="font-semibold">{se.religion || '—'} · {se.citizenship || '—'}</p></div>
                        <div><span className="text-stone-500">Bahasa Sehari-hari</span><p className="font-semibold">{se.daily_language || '—'}</p></div>
                        <div><span className="text-stone-500">Tinggal Bersama</span><p className="font-semibold">{se.living_with || '—'}</p></div>
                        <div><span className="text-stone-500">Transportasi / Jarak</span><p className="font-semibold">{se.transportation || '—'}{se.distance_km ? ` · ${se.distance_km}` : ''}{se.travel_time_minutes ? ` (${se.travel_time_minutes})` : ''}</p></div>
                        <div><span className="text-stone-500">Hobi & Cita-cita</span><p className="font-semibold">{[se.hobbies, se.aspirations].filter(Boolean).join(' · ') || '—'}</p></div>
                      </div>
                    )}
                  </div>

                  {/* Extended Parent Profile */}
                  <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                    <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                      <Users className="h-3.5 w-3.5" />
                      <span>Data Lengkap Orang Tua & Kontak Darurat</span>
                    </h4>
                    {!pe ? (
                      <p className="text-stone-500">Orang tua belum mengisi data lengkap orang tua.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg bg-stone-50 p-3 dark:bg-[#0E1712]">
                          <p className="mb-1.5 font-bold text-stone-800 dark:text-stone-200">Data Ayah</p>
                          <p>NIK: <span className="font-mono-tabular font-semibold">{pe.father_nik || '—'}</span></p>
                          <p>TTL: <span className="font-semibold">{pe.father_birth_place || '—'}, {pe.father_birth_date || '—'}</span></p>
                          <p>Pendidikan: <span className="font-semibold">{pe.father_education || '—'}</span></p>
                          <p>Pekerjaan: <span className="font-semibold">{pe.father_occupation || '—'} ({pe.father_workplace || '—'})</span></p>
                          <p>Penghasilan: <span className="font-semibold">{pe.father_income || '—'}</span></p>
                        </div>
                        <div className="rounded-lg bg-stone-50 p-3 dark:bg-[#0E1712]">
                          <p className="mb-1.5 font-bold text-stone-800 dark:text-stone-200">Data Ibu</p>
                          <p>NIK: <span className="font-mono-tabular font-semibold">{pe.mother_nik || '—'}</span></p>
                          <p>TTL: <span className="font-semibold">{pe.mother_birth_place || '—'}, {pe.mother_birth_date || '—'}</span></p>
                          <p>Pendidikan: <span className="font-semibold">{pe.mother_education || '—'}</span></p>
                          <p>Pekerjaan: <span className="font-semibold">{pe.mother_occupation || '—'} ({pe.mother_workplace || '—'})</span></p>
                          <p>Penghasilan: <span className="font-semibold">{pe.mother_income || '—'}</span></p>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-stone-500">Alamat Rumah Lengkap: </span>
                          <span className="font-semibold">{detailTarget.parent_profile?.address || detailTarget.student_address}</span>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-stone-500">Kontak Darurat: </span>
                          <span className="font-semibold">
                            {pe.emergency_contact_name || '—'} ({pe.emergency_contact_relation || '—'}) —{' '}
                            {pe.emergency_contact_phone || '—'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Health Profile */}
                  <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                    <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                      <HeartPulse className="h-3.5 w-3.5" />
                      <span>Data Kesehatan Siswa</span>
                    </h4>
                    {!hp ? (
                      <p className="text-stone-500">Orang tua belum mengisi data kesehatan siswa.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div><span className="text-stone-500">Gol. Darah / Rhesus</span><p className="font-semibold">{hp.blood_type || '—'} ({hp.rhesus || '—'})</p></div>
                        <div><span className="text-stone-500">Tinggi / Berat / Lingkar Kepala</span><p className="font-mono-tabular font-semibold">{hp.height_cm ?? '—'} cm / {hp.weight_kg ?? '—'} kg / {hp.head_circumference_cm ?? '—'} cm</p></div>
                        <div><span className="text-stone-500">Penglihatan / Pendengaran</span><p className="font-semibold">{hp.vision_condition || '—'} · {hp.hearing_condition || '—'}</p></div>
                        <div><span className="text-stone-500">Status Imunisasi</span><p className="font-semibold">{[hp.immunization_status, hp.immunization_notes].filter(Boolean).join(' · ') || '—'}</p></div>
                        <div><span className="text-stone-500">Alergi</span><p className="font-semibold">{hp.allergies || 'Tidak ada'}</p></div>
                        <div><span className="text-stone-500">Riwayat Kesehatan</span><p className="font-semibold">{hp.medical_history || 'Tidak ada'}</p></div>
                        <div><span className="text-stone-500">Obat Rutin / Pantangan</span><p className="font-semibold">{[hp.routine_medication, hp.dietary_restrictions].filter(Boolean).join(' · ') || 'Tidak ada'}</p></div>
                        <div><span className="text-stone-500">Klinik / Dokter & Asuransi</span><p className="font-semibold">{hp.preferred_clinic_or_doctor || '—'} · {hp.health_insurance_number || '—'}</p></div>
                        <div><span className="text-stone-500">Catatan Medis Khusus</span><p className="font-semibold">{hp.special_medical_notes || '—'}</p></div>
                      </div>
                    )}
                  </div>

                  {/* Uploaded Documents */}
                  <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                    <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>Dokumen Persyaratan & Pendukung</span>
                    </h4>
                    <div className="space-y-2">
                      {STANDARD_DOCUMENT_SLOTS.map((slot) => {
                        const doc = docs.find((d) => d.doc_type === slot.type);
                        return (
                          <div
                            key={slot.type}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50 px-3 py-2 dark:border-stone-800 dark:bg-[#0E1712]"
                          >
                            <div>
                              <p className="font-semibold text-stone-800 dark:text-stone-200">
                                {slot.label}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                {doc ? doc.file_name : 'Belum diunggah oleh orang tua'}
                              </p>
                            </div>
                            {doc ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setProofModal({
                                    open: true,
                                    filePath: doc.file_path,
                                    fileName: doc.file_name,
                                    fileMime: doc.file_mime,
                                    title: `${doc.doc_label} — ${detailTarget.student_name}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#131F18] dark:text-emerald-300"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Lihat File</span>
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                Belum diunggah
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {extraDocs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50 px-3 py-2 dark:border-stone-800 dark:bg-[#0E1712]"
                        >
                          <div>
                            <p className="font-semibold text-stone-800 dark:text-stone-200">
                              {doc.doc_label} (Pendukung)
                            </p>
                            <p className="text-[11px] text-stone-500">{doc.file_name}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setProofModal({
                                open: true,
                                filePath: doc.file_path,
                                fileName: doc.file_name,
                                fileMime: doc.file_mime,
                                title: `${doc.doc_label} — ${detailTarget.student_name}`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#131F18] dark:text-emerald-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Lihat File</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
              {!isRegistrationVerified(detailTarget) && (
                <button
                  type="button"
                  disabled={verifyingRowId === detailTarget.id}
                  onClick={() => handleVerifyFromList(detailTarget)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>
                    {verifyingRowId === detailTarget.id
                      ? 'Memverifikasi...'
                      : 'Verifikasi Pendaftaran'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPdfModal({ open: true, mode: 'form', reg: detailTarget })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold dark:border-stone-700"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Cetak Formulir</span>
              </button>
              <button
                type="button"
                onClick={() => setPdfModal({ open: true, mode: 'receipt', reg: detailTarget })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white"
              >
                <span>Cetak Nota Pembayaran</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PdfReceiptModal
        open={pdfModal.open}
        mode={pdfModal.mode}
        registration={pdfModal.reg}
        onClose={() => setPdfModal((p) => ({ ...p, open: false }))}
      />

      <ProofPreviewModal
        open={proofModal.open}
        filePath={proofModal.filePath}
        fileName={proofModal.fileName}
        fileMime={proofModal.fileMime}
        title={proofModal.title || undefined}
        token={token}
        onClose={() => setProofModal((p) => ({ ...p, open: false }))}
      />

      <ConfirmDialog
        open={Boolean(userConfirm)}
        title="Konfirmasi Perubahan Akun"
        description={
          userConfirm?.action === 'toggle_active'
            ? `Ubah status aktif akun "${userConfirm.username}"?`
            : `Ubah hak akses role akun "${userConfirm?.username}" menjadi ${userConfirm?.nextRole}?`
        }
        confirmLabel="Ya, Terapkan"
        onConfirm={handleConfirmUserAction}
        onCancel={() => setUserConfirm(null)}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Konfirmasi Logout Administrator"
        description="Apakah Anda yakin ingin keluar dari Panel Administrator?"
        confirmLabel="Ya, Logout"
        danger
        onConfirm={handleLogoutConfirm}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
