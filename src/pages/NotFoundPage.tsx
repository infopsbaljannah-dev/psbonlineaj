import React from 'react';
import { ArrowLeft, Compass } from 'lucide-react';

export function NotFoundPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 text-center dark:bg-[#0B120E]">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-stone-200 bg-white text-emerald-800 dark:border-stone-800 dark:bg-[#121D17] dark:text-emerald-400">
        <Compass className="h-7 w-7" />
      </div>
      <p className="font-mono-tabular mt-5 text-sm font-semibold text-amber-700 dark:text-amber-400">
        404 — Halaman Tidak Ditemukan
      </p>
      <h1 className="mt-2 font-serif-display text-3xl font-bold text-stone-950 dark:text-stone-50">
        Halaman yang Anda cari tidak tersedia
      </h1>
      <p className="mt-2 max-w-md text-sm text-stone-600 dark:text-stone-300">
        Periksa kembali alamat tautan atau kembali ke halaman utama PSB Online Sekolah IAS Al-Jannah.
      </p>
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Kembali ke Beranda</span>
      </button>
    </div>
  );
}
