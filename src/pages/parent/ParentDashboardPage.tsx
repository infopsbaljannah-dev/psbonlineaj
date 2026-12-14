import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  ClipboardList,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Home,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Plus,
  Printer,
  Receipt,
  Save,
  Sun,
  Upload,
  User,
  X,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ParentDossierPanel } from '../../components/ParentDossierPanel';
import { PdfReceiptModal } from '../../components/PdfReceiptModal';
import { ProofPreviewModal } from '../../components/ProofPreviewModal';
import {
  PaymentStatusIndicator,
  RegistrationStatusIndicator,
} from '../../components/StatusText';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { psbService } from '../../services/psbService';
import type { Announcement, RegistrationRecord } from '../../types/psb';
import {
  computeDossierCompletion,
  formatCurrencyIDR,
  isRegistrationVerified,
  validateIndonesianPhone,
  validatePassword,
  validateUploadFile,
} from '../../utils/psbLogic';

type ParentTab = 'beranda' | 'kelengkapan' | 'akun' | 'f1';

interface ParentDashboardPageProps {
  onNavigate: (path: string) => void;
}

export function ParentDashboardPage({ onNavigate }: ParentDashboardPageProps) {
  const { user, parentProfile, token, logout, setParentProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ParentTab>('beranda');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  // Account edit state
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [fatherPhone, setFatherPhone] = useState('');
  const [motherPhone, setMotherPhone] = useState('');
  const [address, setAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password state
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  // Modals for F1 Pendaftaran
  const [detailTarget, setDetailTarget] = useState<RegistrationRecord | null>(null);
  const [editTarget, setEditTarget] = useState<RegistrationRecord | null>(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editBirthPlace, setEditBirthPlace] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPrevSchool, setEditPrevSchool] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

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
    title?: string;
  }>({ open: false, filePath: null, fileName: null, fileMime: null });

  const [reuploadingId, setReuploadingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [regs, overview] = await Promise.all([
        psbService.getParentRegistrations(token),
        psbService.getPublicOverview(),
      ]);
      setRegistrations(regs);
      setAnnouncements(overview.announcements);
    } catch (err) {
      showToast(
        'Gagal memuat data dashboard',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (parentProfile) {
      setFatherName(parentProfile.father_name);
      setMotherName(parentProfile.mother_name);
      setFatherPhone(parentProfile.father_phone);
      setMotherPhone(parentProfile.mother_phone);
      setAddress(parentProfile.address);
    }
  }, [parentProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const fp = validateIndonesianPhone(fatherPhone);
    const mp = validateIndonesianPhone(motherPhone);
    if (!fp.valid || !mp.valid) {
      showToast('Format telepon tidak valid', 'Gunakan nomor Indonesia (08xx atau +628xx).', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await psbService.updateParentProfile(token, {
        father_name: fatherName.trim(),
        mother_name: motherName.trim(),
        father_phone: fp.normalized,
        mother_phone: mp.normalized,
        address: address.trim(),
      });
      setParentProfile(updated);
      showToast('Profil diperbarui', 'Data orang tua berhasil disimpan.', 'success');
    } catch (err) {
      showToast('Gagal menyimpan profil', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const check = validatePassword(newPass, confirmNewPass);
    if (!check.valid) {
      showToast('Password baru tidak valid', check.error, 'error');
      return;
    }
    setSavingPass(true);
    try {
      const res = await psbService.changePassword(token, currentPass, newPass, confirmNewPass);
      setCurrentPass('');
      setNewPass('');
      setConfirmNewPass('');
      showToast('Password diubah', res.message, 'success');
    } catch (err) {
      showToast('Gagal mengubah password', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSavingPass(false);
    }
  };

  const openEditModal = (reg: RegistrationRecord) => {
    setEditTarget(reg);
    setEditStudentName(reg.student_name);
    setEditBirthPlace(reg.birth_place);
    setEditBirthDate(reg.birth_date);
    setEditAddress(reg.student_address);
    setEditPrevSchool(reg.previous_school);
  };

  const handleSaveRegistrationEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editTarget) return;
    setSavingEdit(true);
    try {
      const updated = await psbService.updateParentRegistration(token, editTarget.id, {
        student_name: editStudentName.trim(),
        birth_place: editBirthPlace.trim(),
        birth_date: editBirthDate,
        student_address: editAddress.trim(),
        previous_school: editPrevSchool.trim(),
      });
      setRegistrations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditTarget(null);
      showToast('Data siswa diperbarui', undefined, 'success');
    } catch (err) {
      showToast('Gagal memperbarui data', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReuploadProof = async (
    reg: RegistrationRecord,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !token || !reg.payment) return;
    const v = validateUploadFile({ name: file.name, type: file.type, size: file.size });
    if (!v.valid) {
      showToast('File tidak valid', v.error, 'error');
      return;
    }
    setReuploadingId(reg.payment.id);
    try {
      const uploaded = await psbService.uploadPaymentProof(file, token);
      const updated = await psbService.reuploadPaymentProof(token, reg.payment.id, {
        proof_file_path: uploaded.filePath,
        proof_file_name: uploaded.fileName,
        proof_file_mime: uploaded.fileMime,
      });
      setRegistrations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      showToast('Bukti pembayaran diunggah ulang', 'Menunggu verifikasi ulang oleh admin.', 'success');
    } catch (err) {
      showToast('Upload ulang gagal', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setReuploadingId(null);
    }
  };

  const handleLogoutConfirm = async () => {
    await logout();
    setLogoutConfirmOpen(false);
    showToast('Anda telah keluar', undefined, 'info');
    onNavigate('/');
  };

  const navItems: Array<{ id: ParentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'beranda', label: 'Beranda', icon: Home },
    { id: 'kelengkapan', label: 'Lengkapi Data & Berkas', icon: ClipboardList },
    { id: 'f1', label: 'F1 Pendaftaran', icon: FileCheck2 },
    { id: 'akun', label: 'Info Akun', icon: User },
  ];

  const parentGreeting = parentProfile
    ? `${parentProfile.father_name} & ${parentProfile.mother_name}`
    : user?.username || 'Orang Tua Calon Siswa';

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900 dark:bg-[#0B120E] dark:text-stone-100">
      {/* Mobile Sidebar Backdrop */}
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
                PSB IAS AL-JANNAH
              </p>
              <p className="truncate text-[11px] text-stone-500">Portal Orang Tua</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu sidebar"
            className="rounded-lg p-1.5 text-stone-500 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Menu Dashboard Orang Tua" className="flex-1 space-y-1 p-4">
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
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800/70'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4">
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
            >
              <Plus className="h-4 w-4" />
              <span>Daftarkan Anak Lainnya</span>
            </button>
          </div>
        </nav>

        <div className="border-t border-stone-200 p-4 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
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
              aria-label="Buka menu navigasi"
              className="rounded-lg border border-stone-200 p-2 text-stone-700 lg:hidden dark:border-stone-700 dark:text-stone-200"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-bold text-stone-900 dark:text-stone-100">
              {activeTab === 'beranda'
                ? 'Beranda Orang Tua'
                : activeTab === 'kelengkapan'
                ? 'Kelengkapan Data & Dokumen Siswa'
                : activeTab === 'akun'
                ? 'Informasi Akun'
                : 'F1 Pendaftaran Siswa'}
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
              {user?.email}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-stone-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span>Memuat data pendaftaran...</span>
            </div>
          ) : (
            <>
              {/* TAB A: BERANDA */}
              {activeTab === 'beranda' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                      Assalamu’alaikum Warahmatullahi Wabarakatuh
                    </p>
                    <h2 className="mt-1.5 font-serif-display text-2xl font-bold text-stone-950 dark:text-stone-50">
                      Selamat Datang, {parentGreeting}
                    </h2>
                    <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                      Anda saat ini mengelola{' '}
                      <strong className="font-mono-tabular text-emerald-800 dark:text-emerald-400">
                        {registrations.length}
                      </strong>{' '}
                      pendaftaran calon peserta didik di Sekolah IAS Al-Jannah.
                    </p>
                  </div>

                  {/* Summary Cards */}
                  {registrations.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center dark:border-stone-800 dark:bg-[#121D17]">
                      <p className="text-base font-semibold text-stone-900 dark:text-stone-100">
                        Belum Ada Data Pendaftaran Anak
                      </p>
                      <p className="mt-1.5 text-sm text-stone-500">
                        Silakan daftarkan calon siswa baru melalui formulir PSB online.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('/daftar')}
                        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Daftar Siswa Baru</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {registrations.map((reg) => {
                        const verified = isRegistrationVerified(reg);
                        const completion = computeDossierCompletion(reg, parentProfile);
                        return (
                          <div
                            key={reg.id}
                            className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#121D17]"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-mono-tabular text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                                  {reg.registration_number}
                                </p>
                                <h3 className="mt-1 text-lg font-bold text-stone-950 dark:text-stone-50">
                                  {reg.student_name}
                                </h3>
                                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                                  {reg.unit} · {reg.education_levels.join(', ')} · {reg.registration_path}
                                </p>
                              </div>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 text-xs dark:border-stone-800">
                              <div>
                                <span className="text-stone-500">Status Pendaftaran</span>
                                <div className="mt-1">
                                  <RegistrationStatusIndicator status={reg.registration_status} />
                                </div>
                              </div>
                              <div>
                                <span className="text-stone-500">Status Pembayaran</span>
                                <div className="mt-1">
                                  <PaymentStatusIndicator
                                    status={reg.payment?.payment_status || 'unpaid'}
                                  />
                                </div>
                              </div>
                            </div>

                            {verified && (
                              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20">
                                <div className="flex items-center justify-between font-semibold text-emerald-900 dark:text-emerald-300">
                                  <span>Kelengkapan Profil, Kesehatan & Berkas</span>
                                  <span className="font-mono-tabular">{completion.percentage}%</span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950">
                                  <div
                                    className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                                    style={{ width: `${completion.percentage}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            <div className="mt-4 flex flex-wrap gap-2">
                              {verified && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('kelengkapan')}
                                  className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                                >
                                  {completion.percentage === 100
                                    ? 'Lihat Data & Berkas Lengkap'
                                    : 'Lengkapi Data & Berkas'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setActiveTab('f1')}
                                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                              >
                                Kelola di F1
                              </button>
                              <button
                                type="button"
                                onClick={() => setPdfModal({ open: true, mode: 'receipt', reg })}
                                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                              >
                                Cetak Nota
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Announcements */}
                  <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
                    <h3 className="flex items-center gap-2 text-base font-bold text-stone-950 dark:text-stone-50">
                      <Bell className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                      <span>Informasi & Pengumuman Terbaru</span>
                    </h3>
                    <div className="mt-4 space-y-3">
                      {announcements.map((a) => (
                        <div
                          key={a.id}
                          className="border-b border-stone-100 pb-3 last:border-b-0 last:pb-0 dark:border-stone-800"
                        >
                          <p className="text-xs text-stone-400">{a.created_at.slice(0, 10)}</p>
                          <p className="mt-0.5 text-sm font-semibold">{a.title}</p>
                          <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                            {a.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: LENGKAPI DATA & BERKAS PASCA-VERIFIKASI */}
              {activeTab === 'kelengkapan' && (
                <ParentDossierPanel
                  registrations={registrations}
                  parentProfile={parentProfile}
                  token={token}
                  onRegistrationUpdated={(updatedReg, updatedParent) => {
                    setRegistrations((prev) =>
                      prev.map((r) => (r.id === updatedReg.id ? updatedReg : r))
                    );
                    if (updatedParent) {
                      setParentProfile(updatedParent);
                    }
                  }}
                  onPreviewDocument={(doc) =>
                    setProofModal({
                      open: true,
                      filePath: doc.filePath,
                      fileName: doc.fileName,
                      fileMime: doc.fileMime,
                      title: doc.title,
                    })
                  }
                />
              )}

              {/* TAB B: INFO AKUN */}
              {activeTab === 'akun' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleSaveProfile}
                    className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-7 dark:border-stone-800 dark:bg-[#121D17]"
                  >
                    <h2 className="text-lg font-bold">Profil Akun & Data Orang Tua</h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-stone-500">
                          Email Akun
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={user?.email || ''}
                          className="w-full rounded-xl border border-stone-200 bg-stone-100 px-3.5 py-2.5 text-sm dark:border-stone-800 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-stone-500">
                          Username
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={user?.username || ''}
                          className="w-full rounded-xl border border-stone-200 bg-stone-100 px-3.5 py-2.5 text-sm dark:border-stone-800 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label htmlFor="acc-father" className="mb-1 block text-xs font-medium">
                          Nama Ayah *
                        </label>
                        <input
                          id="acc-father"
                          type="text"
                          required
                          value={fatherName}
                          onChange={(e) => setFatherName(e.target.value)}
                          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label htmlFor="acc-father-phone" className="mb-1 block text-xs font-medium">
                          Nomor Telepon Ayah *
                        </label>
                        <input
                          id="acc-father-phone"
                          type="tel"
                          required
                          value={fatherPhone}
                          onChange={(e) => setFatherPhone(e.target.value)}
                          className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label htmlFor="acc-mother" className="mb-1 block text-xs font-medium">
                          Nama Ibu *
                        </label>
                        <input
                          id="acc-mother"
                          type="text"
                          required
                          value={motherName}
                          onChange={(e) => setMotherName(e.target.value)}
                          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div>
                        <label htmlFor="acc-mother-phone" className="mb-1 block text-xs font-medium">
                          Nomor Telepon Ibu *
                        </label>
                        <input
                          id="acc-mother-phone"
                          type="tel"
                          required
                          value={motherPhone}
                          onChange={(e) => setMotherPhone(e.target.value)}
                          className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="acc-address" className="mb-1 block text-xs font-medium">
                          Alamat Tempat Tinggal
                        </label>
                        <textarea
                          id="acc-address"
                          rows={2}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
                    >
                      {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      <span>Simpan Perubahan</span>
                    </button>
                  </form>

                  <form
                    onSubmit={handleChangePassword}
                    className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-5 dark:border-stone-800 dark:bg-[#121D17]"
                  >
                    <h2 className="text-lg font-bold">Ubah Password</h2>
                    <div>
                      <label htmlFor="cur-pass" className="mb-1 block text-xs font-medium">
                        Password Saat Ini
                      </label>
                      <input
                        id="cur-pass"
                        type="password"
                        required
                        value={currentPass}
                        onChange={(e) => setCurrentPass(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-pass" className="mb-1 block text-xs font-medium">
                        Password Baru (min. 8 karakter)
                      </label>
                      <input
                        id="new-pass"
                        type="password"
                        required
                        minLength={8}
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="conf-new-pass" className="mb-1 block text-xs font-medium">
                        Konfirmasi Password Baru
                      </label>
                      <input
                        id="conf-new-pass"
                        type="password"
                        required
                        minLength={8}
                        value={confirmNewPass}
                        onChange={(e) => setConfirmNewPass(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingPass}
                      className="w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:text-stone-100 dark:hover:bg-stone-800"
                    >
                      {savingPass ? 'Memperbarui...' : 'Ubah Password'}
                    </button>
                  </form>
                </div>
              )}

              {/* TAB C: F1 PENDAFTARAN */}
              {activeTab === 'f1' && (
                <div className="space-y-5">
                  {registrations.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center dark:border-stone-800 dark:bg-[#121D17]">
                      <p className="text-sm text-stone-600 dark:text-stone-300">
                        Belum ada formulir F1 pendaftaran.
                      </p>
                    </div>
                  ) : (
                    registrations.map((reg) => {
                      const payment = reg.payment;
                      const canEdit =
                        reg.allow_parent_edit &&
                        reg.registration_status !== 'verified' &&
                        reg.registration_status !== 'accepted';
                      const canReupload =
                        payment?.payment_status === 'unpaid' ||
                        payment?.payment_status === 'rejected';

                      return (
                        <article
                          key={reg.id}
                          className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
                        >
                          <div className="flex flex-col justify-between gap-4 border-b border-stone-100 pb-4 sm:flex-row sm:items-center dark:border-stone-800">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                                <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">
                                  {reg.registration_number}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Tanggal: {reg.created_at.slice(0, 10)}</span>
                                <span aria-hidden="true">·</span>
                                <span>Jalur: {reg.registration_path}</span>
                              </div>
                              <h2 className="mt-1 text-xl font-bold text-stone-950 dark:text-stone-50">
                                {reg.student_name}
                              </h2>
                              <p className="mt-0.5 text-sm text-stone-600 dark:text-stone-300">
                                Unit {reg.unit} — {reg.education_levels.join(', ')}
                              </p>
                            </div>

                            <div className="flex flex-col items-start gap-1.5 sm:items-end">
                              <RegistrationStatusIndicator status={reg.registration_status} />
                              <PaymentStatusIndicator
                                status={payment?.payment_status || 'unpaid'}
                              />
                            </div>
                          </div>

                          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                              <p className="text-xs text-stone-500">Rincian Biaya Formulir</p>
                              <p className="font-mono-tabular mt-0.5 text-base font-bold text-stone-900 dark:text-stone-100">
                                {formatCurrencyIDR(payment?.payment_amount || 0)}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                Pokok {formatCurrencyIDR(payment?.base_fee_amount || 0)}
                                {(payment?.inclusion_fee_amount || 0) > 0
                                  ? ` + Inklusi ${formatCurrencyIDR(payment?.inclusion_fee_amount || 0)}`
                                  : ''}
                              </p>
                            </div>

                            <div className="sm:col-span-2">
                              <p className="text-xs text-stone-500">Informasi Verifikasi</p>
                              <p className="mt-0.5 text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                                {payment?.admin_notes ||
                                  (payment?.payment_status === 'verified'
                                    ? `Diverifikasi pada ${payment.verified_at?.slice(0, 10) || '-'} oleh ${payment.verified_by_name || 'Admin PSB'}.`
                                    : 'Bukti transfer sedang menunggu pemeriksaan oleh panitia administrasi sekolah.')}
                              </p>
                            </div>
                          </div>

                          {/* Rejection Banner & Reupload */}
                          {payment?.payment_status === 'rejected' && (
                            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                              <p className="font-bold">Bukti Pembayaran Ditolak Administrator</p>
                              <p className="mt-1">Catatan Admin: {payment.admin_notes}</p>
                            </div>
                          )}

                          {/* Action Buttons */}
                          <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-stone-100 pt-4 dark:border-stone-800">
                            <button
                              type="button"
                              onClick={() => setDetailTarget(reg)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Lihat Detail</span>
                            </button>

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(reg)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Edit Data</span>
                              </button>
                            )}

                            {payment?.proof_file_path && (
                              <button
                                type="button"
                                onClick={() =>
                                  setProofModal({
                                    open: true,
                                    filePath: payment.proof_file_path,
                                    fileName: payment.proof_file_name,
                                    fileMime: payment.proof_file_mime,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>Lihat Bukti Bayar</span>
                              </button>
                            )}

                            {canReupload && (
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800">
                                {reuploadingId === payment?.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Upload className="h-3.5 w-3.5" />
                                )}
                                <span>Upload Ulang Bukti Pembayaran</span>
                                <input
                                  type="file"
                                  accept=".jpg,.jpeg,.png,.pdf"
                                  onChange={(e) => handleReuploadProof(reg, e)}
                                  className="hidden"
                                />
                              </label>
                            )}

                            <button
                              type="button"
                              onClick={() => setPdfModal({ open: true, mode: 'form', reg })}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              <span>Cetak Formulir</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setPdfModal({ open: true, mode: 'receipt', reg })}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              <span>Cetak Nota Pembayaran</span>
                            </button>
                          </div>

                          {/* Payment History */}
                          {payment?.history && payment.history.length > 0 && (
                            <div className="mt-4 border-t border-stone-100 pt-3 dark:border-stone-800">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                                Riwayat Status Pembayaran
                              </p>
                              <ul className="mt-2 space-y-1.5 text-xs text-stone-600 dark:text-stone-300">
                                {payment.history.map((h) => (
                                  <li key={h.id} className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono-tabular text-[11px] text-stone-400">
                                      {h.created_at.slice(0, 16).replace('T', ' ')}
                                    </span>
                                    <span>·</span>
                                    <span className="font-medium">{h.notes || h.new_status}</span>
                                    <span className="text-[11px] text-stone-400">({h.changed_by_name})</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* DETAIL MODAL */}
      {detailTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detail Pendaftaran Siswa"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#131F18]">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <h3 className="text-base font-bold">
                Detail Pendaftaran — {detailTarget.registration_number}
              </h3>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Tutup detail"
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div><span className="text-xs text-stone-500">Nama Siswa</span><p className="font-semibold">{detailTarget.student_name}</p></div>
              <div><span className="text-xs text-stone-500">TTL / Umur</span><p className="font-semibold">{detailTarget.birth_place}, {detailTarget.birth_date} ({detailTarget.age_label})</p></div>
              <div><span className="text-xs text-stone-500">Unit & Jenjang</span><p className="font-semibold">{detailTarget.unit} · {detailTarget.education_levels.join(', ')}</p></div>
              <div><span className="text-xs text-stone-500">Jalur</span><p className="font-semibold">{detailTarget.registration_path}</p></div>
              <div className="sm:col-span-2"><span className="text-xs text-stone-500">Alamat</span><p className="font-semibold">{detailTarget.student_address}</p></div>
              <div><span className="text-xs text-stone-500">Berkebutuhan Khusus</span><p className="font-semibold">{detailTarget.special_needs ? `Ya: ${detailTarget.special_needs_description}` : 'Tidak'}</p></div>
              <div><span className="text-xs text-stone-500">Siswa Pindahan</span><p className="font-semibold">{detailTarget.is_transfer ? `Ya (${detailTarget.transfer_previous_school}, ${detailTarget.transfer_last_grade})` : 'Tidak'}</p></div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Data Calon Siswa"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveRegistrationEdit}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#131F18]"
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <h3 className="text-base font-bold">Edit Data — {editTarget.registration_number}</h3>
              <button type="button" onClick={() => setEditTarget(null)} aria-label="Tutup form edit">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Nama Lengkap Siswa</label>
              <input
                type="text"
                required
                value={editStudentName}
                onChange={(e) => setEditStudentName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Tempat Lahir</label>
                <input
                  type="text"
                  required
                  value={editBirthPlace}
                  onChange={(e) => setEditBirthPlace(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Tanggal Lahir</label>
                <input
                  type="date"
                  required
                  value={editBirthDate}
                  onChange={(e) => setEditBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Asal Sekolah</label>
              <input
                type="text"
                value={editPrevSchool}
                onChange={(e) => setEditPrevSchool(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Alamat Lengkap</label>
              <textarea
                rows={2}
                required
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold dark:border-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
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
        token={token}
        title={proofModal.title}
        onClose={() => setProofModal((p) => ({ ...p, open: false }))}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Konfirmasi Logout"
        description="Apakah Anda yakin ingin keluar dari Dashboard Orang Tua?"
        confirmLabel="Ya, Logout"
        danger
        onConfirm={handleLogoutConfirm}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
