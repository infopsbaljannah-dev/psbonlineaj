import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { BrandLogo } from './BrandLogo';

interface PublicHeaderProps {
  onNavigate: (path: string) => void;
  currentPath: string;
  isLoggedIn?: boolean;
  userRole?: 'parent' | 'admin';
}

export function PublicHeader({
  onNavigate,
  currentPath,
  isLoggedIn,
  userRole,
}: PublicHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleAnchorOrRoute = (target: string) => {
    setMobileOpen(false);
    if (target.startsWith('#')) {
      if (currentPath !== '/') {
        onNavigate('/');
        window.setTimeout(() => {
          document.getElementById(target.slice(1))?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      } else {
        document.getElementById(target.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    onNavigate(target);
  };

  return (
    <header className="no-print sticky top-0 z-40 border-b border-stone-200/80 bg-white/95 backdrop-blur-md dark:border-stone-800 dark:bg-[#0B120E]/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleAnchorOrRoute('/');
          }}
          className="flex shrink-0 items-center gap-3 whitespace-nowrap"
        >
          <BrandLogo className="h-9 w-9 shrink-0" />
          <span className="text-sm font-bold tracking-wide text-emerald-950 sm:text-base dark:text-stone-100">
            SEKOLAH IAS AL-JANNAH
          </span>
        </a>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-7 text-sm font-medium text-stone-600 md:flex dark:text-stone-300"
        >
          <a
            href="#beranda"
            onClick={(e) => {
              e.preventDefault();
              handleAnchorOrRoute('#beranda');
            }}
            className="shrink-0 whitespace-nowrap transition-colors hover:text-emerald-800 dark:hover:text-emerald-400"
          >
            Beranda
          </a>
          <a
            href="#unit-pendidikan"
            onClick={(e) => {
              e.preventDefault();
              handleAnchorOrRoute('#unit-pendidikan');
            }}
            className="shrink-0 whitespace-nowrap transition-colors hover:text-emerald-800 dark:hover:text-emerald-400"
          >
            Unit Pendidikan
          </a>
          <a
            href="#kuota-psb"
            onClick={(e) => {
              e.preventDefault();
              handleAnchorOrRoute('#kuota-psb');
            }}
            className="shrink-0 whitespace-nowrap transition-colors hover:text-emerald-800 dark:hover:text-emerald-400"
          >
            Kuota
          </a>
          <a
            href="#informasi-psb"
            onClick={(e) => {
              e.preventDefault();
              handleAnchorOrRoute('#informasi-psb');
            }}
            className="shrink-0 whitespace-nowrap transition-colors hover:text-emerald-800 dark:hover:text-emerald-400"
          >
            Informasi PSB
          </a>
        </nav>

        {/* Zone 3: Actions */}
        <div className="hidden shrink-0 items-center gap-3 md:flex">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {isLoggedIn ? (
            <button
              type="button"
              onClick={() => onNavigate(userRole === 'admin' ? '/admin' : '/dashboard')}
              className="shrink-0 whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              {userRole === 'admin' ? 'Dashboard Admin' : 'Dashboard Orang Tua'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="shrink-0 whitespace-nowrap rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/daftar')}
                className="shrink-0 whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                Daftar Sekarang
              </button>
            </>
          )}
        </div>

        {/* Mobile menu trigger */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 text-stone-600 dark:border-stone-700 dark:text-stone-300"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 text-stone-700 dark:border-stone-700 dark:text-stone-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-stone-200 bg-white px-4 py-4 md:hidden dark:border-stone-800 dark:bg-[#0B120E]">
          <nav className="flex flex-col gap-2">
            <a
              href="#beranda"
              onClick={(e) => {
                e.preventDefault();
                handleAnchorOrRoute('#beranda');
              }}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              Beranda
            </a>
            <a
              href="#unit-pendidikan"
              onClick={(e) => {
                e.preventDefault();
                handleAnchorOrRoute('#unit-pendidikan');
              }}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              Unit Pendidikan
            </a>
            <a
              href="#kuota-psb"
              onClick={(e) => {
                e.preventDefault();
                handleAnchorOrRoute('#kuota-psb');
              }}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              Kuota Pendaftaran
            </a>
            <a
              href="#informasi-psb"
              onClick={(e) => {
                e.preventDefault();
                handleAnchorOrRoute('#informasi-psb');
              }}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              Informasi PSB
            </a>
            <div className="mt-2 grid grid-cols-2 gap-2.5 border-t border-stone-200 pt-3 dark:border-stone-800">
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={() => handleAnchorOrRoute(userRole === 'admin' ? '/admin' : '/dashboard')}
                  className="col-span-2 rounded-lg bg-emerald-800 py-2.5 text-sm font-semibold text-white"
                >
                  {userRole === 'admin' ? 'Dashboard Admin' : 'Dashboard Orang Tua'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleAnchorOrRoute('/login')}
                    className="rounded-lg border border-stone-300 py-2.5 text-sm font-semibold text-stone-800 dark:border-stone-700 dark:text-stone-200"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAnchorOrRoute('/daftar')}
                    className="rounded-lg bg-emerald-800 py-2.5 text-sm font-semibold text-white"
                  >
                    Daftar Sekarang
                  </button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
