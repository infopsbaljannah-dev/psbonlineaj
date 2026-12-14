import React, { useState } from 'react';
import { ArrowLeft, Clock, Eye, EyeOff, KeyRound, Loader2, LogIn } from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { psbService } from '../../services/psbService';

interface LoginPageProps {
  onNavigate: (path: string) => void;
}

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    isPendingVerification: boolean;
  } | null>(null);

  // Forgot Password state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorState(null);
    if (!identifier.trim() || !password) {
      setErrorState({
        message: 'Email atau username dan password wajib diisi.',
        isPendingVerification: false,
      });
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier.trim(), password, rememberMe, 'parent');
      showToast('Login berhasil', 'Selamat datang di Dashboard Orang Tua.');
      onNavigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke akun.';
      const code = (err as Error & { code?: string })?.code;
      const isPendingVerification =
        code === 'PENDING_ADMIN_VERIFICATION' ||
        msg.toLowerCase().includes('menunggu verifikasi admin');
      setErrorState({ message: msg, isPendingVerification });
      showToast(
        isPendingVerification ? 'Menunggu Verifikasi Admin' : 'Login gagal',
        msg,
        isPendingVerification ? 'info' : 'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMessage(null);
    try {
      const res = await psbService.requestPasswordReset(resetEmail.trim());
      setResetMessage(res.message);
      showToast('Permintaan reset terkirim', res.message, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim reset password.';
      setResetMessage(msg);
      showToast('Gagal reset password', msg, 'error');
    } finally {
      setResetLoading(false);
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
                Login Orang Tua
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                PSB Online Sekolah IAS Al-Jannah
              </p>
            </div>
          </div>

          {errorState &&
            (errorState.isPendingVerification ? (
              <div
                role="alert"
                data-testid="pending-verification-alert"
                className="mt-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100"
              >
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <div>
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Menunggu Verifikasi Admin
                  </p>
                  <p className="mt-1 leading-relaxed">{errorState.message}</p>
                </div>
              </div>
            ) : (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              >
                {errorState.message}
              </div>
            ))}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-identifier"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Email atau Username
              </label>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="contoh: bunda.aisyah atau email@domain.com"
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password Anda"
                  className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-100"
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

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-stone-600 dark:text-stone-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-emerald-800 focus:ring-emerald-700"
                />
                <span>Remember Me</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetOpen((v) => !v);
                  setResetMessage(null);
                }}
                className="font-semibold text-emerald-800 hover:underline dark:text-emerald-400"
              >
                Lupa Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              <span>{submitting ? 'Memproses...' : 'Login'}</span>
            </button>
          </form>

          {resetOpen && (
            <form
              onSubmit={handleResetSubmit}
              className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-[#0E1712]"
            >
              <p className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
                <span>Reset Password Melalui Email</span>
              </p>
              <div className="mt-2.5 flex gap-2">
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Email terdaftar"
                  aria-label="Email untuk reset password"
                  className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="shrink-0 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  {resetLoading ? 'Mengirim...' : 'Kirim'}
                </button>
              </div>
              {resetMessage && (
                <p className="mt-2 text-xs leading-relaxed text-emerald-800 dark:text-emerald-400">
                  {resetMessage}
                </p>
              )}
            </form>
          )}

          <div className="mt-6 border-t border-stone-200 pt-5 text-center text-xs text-stone-600 dark:border-stone-800 dark:text-stone-400">
            Belum memiliki akun orang tua?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="font-semibold text-emerald-800 hover:underline dark:text-emerald-400"
            >
              Daftar Akun & Formulir PSB
            </button>
          </div>
          <div className="mt-2 text-center text-xs">
            <button
              type="button"
              onClick={() => onNavigate('/admin/login')}
              className="text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
            >
              Masuk sebagai Administrator PSB →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
