import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Loader2, Shield } from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { psbService } from '../../services/psbService';

interface AdminLoginPageProps {
  onNavigate: (path: string) => void;
}

export function AdminLoginPage({ onNavigate }: AdminLoginPageProps) {
  const { login, setSession } = useAuth();
  const { showToast } = useToast();

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [usesEnvPasscode, setUsesEnvPasscode] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run Admin Claim fields (only shown when no admin exists yet in standalone mode)
  const [claimEmail, setClaimEmail] = useState('');
  const [claimUsername, setClaimUsername] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    psbService
      .getAdminStatus()
      .then((status) => {
        setHasAdmin(status.hasAdmin);
        setUsesEnvPasscode(status.usesEnvPasscode);
      })
      .catch(() => {
        setHasAdmin(true);
      })
      .finally(() => setCheckingStatus(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password, false, 'admin');
      showToast('Berhasil masuk', 'Selamat datang di Dashboard Administrator PSB.');
      onNavigate('/admin');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal login administrator.';
      setError(msg);
      showToast('Gagal masuk', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth = await psbService.claimAdminAccount({
        email: claimEmail.trim(),
        username: claimUsername.trim(),
        password: claimPassword,
        confirmPassword: claimConfirm,
        passcode: claimPasscode,
      });
      setSession(auth);
      showToast('Akun Administrator dibuat', 'Akun admin perdana berhasil diaktifkan.', 'success');
      onNavigate('/admin');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat akun administrator.';
      setError(msg);
      showToast('Gagal aktivasi admin', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-stone-50 px-4 py-12 dark:bg-[#0B120E]">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-emerald-800 dark:text-stone-400 dark:hover:text-emerald-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Beranda</span>
        </button>

        <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm dark:border-stone-800 dark:bg-[#121D17]">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-11 w-11" />
            <div>
              <h1 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                {hasAdmin ? 'Portal Administrator PSB' : 'Aktivasi Administrator Perdana'}
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Akses terbatas Panitia Penerimaan Siswa Baru IAS Al-Jannah
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {checkingStatus ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : hasAdmin ? (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-identifier"
                  className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
                >
                  Email atau Username Admin
                </label>
                <input
                  id="admin-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@ias-aljannah.sch.id"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-100"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password administrator"
                    className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                <span>{submitting ? 'Memverifikasi...' : 'Masuk Dashboard Admin'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleClaimAdmin} className="mt-6 space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                Belum ada akun administrator pada server ini. Buat akun Administrator pertama untuk mengelola verifikasi pembayaran, kuota, dan pengaturan PSB. Pendaftaran ini otomatis dikunci setelah selesai.
              </div>

              <div>
                <label htmlFor="claim-email" className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-200">
                  Email Administrator
                </label>
                <input
                  id="claim-email"
                  type="email"
                  required
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  placeholder="admin@ias-aljannah.sch.id"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <div>
                <label htmlFor="claim-username" className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-200">
                  Username Administrator
                </label>
                <input
                  id="claim-username"
                  type="text"
                  required
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  placeholder="admin_psb"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <div>
                <label htmlFor="claim-password" className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-200">
                  Password (minimal 8 karakter)
                </label>
                <input
                  id="claim-password"
                  type="password"
                  required
                  minLength={8}
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <div>
                <label htmlFor="claim-confirm" className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-200">
                  Konfirmasi Password
                </label>
                <input
                  id="claim-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              {usesEnvPasscode && (
                <div>
                  <label htmlFor="claim-passcode" className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-200">
                    Kode Otorisasi Server
                  </label>
                  <input
                    id="claim-passcode"
                    type="password"
                    required
                    value={claimPasscode}
                    onChange={(e) => setClaimPasscode(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                <span>{submitting ? 'Mengaktifkan...' : 'Buat & Aktifkan Admin'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
