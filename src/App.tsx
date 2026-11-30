import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminLoginPage } from './pages/auth/AdminLoginPage';
import { LoginPage } from './pages/auth/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ParentDashboardPage } from './pages/parent/ParentDashboardPage';
import { RegistrationWizardPage } from './pages/public/RegistrationWizardPage';
import { WelcomePage } from './pages/public/WelcomePage';
import type { EducationUnit } from './types/psb';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 text-center text-stone-900 dark:bg-[#0B120E] dark:text-stone-100">
          <h1 className="font-serif-display text-2xl font-bold">
            Terjadi Kesalahan Tampilan
          </h1>
          <p className="mt-2 max-w-md text-sm text-stone-600 dark:text-stone-300">
            {this.state.message || 'Silakan muat ulang halaman untuk melanjutkan.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Muat Ulang Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRouter() {
  const { user, isLoading } = useAuth();
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [selectedUnit, setSelectedUnit] = useState<EducationUnit | undefined>(undefined);

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string, state?: { unit?: EducationUnit }) => {
    if (state?.unit) {
      setSelectedUnit(state.unit);
    } else if (nextPath !== '/daftar') {
      setSelectedUnit(undefined);
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-600 dark:bg-[#0B120E] dark:text-stone-300">
        Memuat sesi PSB Online Sekolah IAS Al-Jannah...
      </div>
    );
  }

  // Protected route: /dashboard (Parent only)
  if (path === '/dashboard') {
    if (!user) {
      return <LoginPage onNavigate={navigate} />;
    }
    if (user.role === 'admin') {
      return <AdminDashboardPage onNavigate={navigate} />;
    }
    return <ParentDashboardPage onNavigate={navigate} />;
  }

  // Protected route: /admin (Admin only)
  if (path === '/admin') {
    if (!user || user.role !== 'admin') {
      return <AdminLoginPage onNavigate={navigate} />;
    }
    return <AdminDashboardPage onNavigate={navigate} />;
  }

  if (path === '/' || path === '') {
    return <WelcomePage onNavigate={navigate} />;
  }
  if (path === '/daftar') {
    return <RegistrationWizardPage initialUnit={selectedUnit} onNavigate={navigate} />;
  }
  if (path === '/login') {
    if (user) {
      return user.role === 'admin' ? (
        <AdminDashboardPage onNavigate={navigate} />
      ) : (
        <ParentDashboardPage onNavigate={navigate} />
      );
    }
    return <LoginPage onNavigate={navigate} />;
  }
  if (path === '/admin/login') {
    if (user?.role === 'admin') {
      return <AdminDashboardPage onNavigate={navigate} />;
    }
    return <AdminLoginPage onNavigate={navigate} />;
  }

  return <NotFoundPage onNavigate={navigate} />;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AppRouter />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
