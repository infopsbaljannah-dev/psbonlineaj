import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_CFG_KEY = 'psb_supabase_runtime_public_cfg';

const envSupabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const envSupabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

interface RuntimePublicCfg {
  url: string;
  anonKey: string;
  enabled: boolean;
}

function readRuntimePublicConfig(): RuntimePublicCfg | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RUNTIME_CFG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RuntimePublicCfg>;
    if (parsed.enabled && parsed.url && parsed.anonKey) {
      return {
        url: String(parsed.url).trim(),
        anonKey: String(parsed.anonKey).trim(),
        enabled: true,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function setRuntimeSupabasePublicConfig(cfg: RuntimePublicCfg | null): void {
  if (typeof window === 'undefined') return;
  if (!cfg || !cfg.enabled || !cfg.url || !cfg.anonKey) {
    window.localStorage.removeItem(RUNTIME_CFG_KEY);
    return;
  }
  window.localStorage.setItem(
    RUNTIME_CFG_KEY,
    JSON.stringify({
      url: cfg.url.trim(),
      anonKey: cfg.anonKey.trim(),
      enabled: true,
    })
  );
}

const runtimeCfg = readRuntimePublicConfig();
let activeUrl = envSupabaseUrl || (runtimeCfg?.enabled ? runtimeCfg.url : '');
let activeAnonKey = envSupabaseAnonKey || (runtimeCfg?.enabled ? runtimeCfg.anonKey : '');

export const isEnvSupabaseConfigured = Boolean(envSupabaseUrl && envSupabaseAnonKey);
export let isSupabaseConfigured = Boolean(activeUrl && activeAnonKey);

function buildClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export let supabase: SupabaseClient | null = isSupabaseConfigured
  ? buildClient(activeUrl, activeAnonKey)
  : null;

export async function initRuntimeSupabaseConfig(): Promise<void> {
  if (isEnvSupabaseConfigured || typeof window === 'undefined') return;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);
    const res = await fetch('/api/public/supabase-runtime', { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return;
    const data = (await res.json()) as { enabled?: boolean; url?: string; anonKey?: string };
    if (data.enabled && data.url && data.anonKey) {
      const nextUrl = data.url.trim();
      const nextKey = data.anonKey.trim();
      setRuntimeSupabasePublicConfig({ url: nextUrl, anonKey: nextKey, enabled: true });
      if (!supabase || activeUrl !== nextUrl || activeAnonKey !== nextKey) {
        activeUrl = nextUrl;
        activeAnonKey = nextKey;
        isSupabaseConfigured = true;
        supabase = buildClient(activeUrl, activeAnonKey);
      }
    } else if (readRuntimePublicConfig()) {
      setRuntimeSupabasePublicConfig(null);
      activeUrl = '';
      activeAnonKey = '';
      isSupabaseConfigured = false;
      supabase = null;
    }
  } catch {
    // Non-fatal fallback to standalone server mode
  }
}

export interface SupabaseTableDiagnostic {
  table: string;
  status: 'ready' | 'missing' | 'restricted' | 'permission_denied' | 'error';
  detail: string;
}

const PUBLIC_READ_TABLES = new Set([
  'school_settings',
  'school_quotas',
  'registration_fees',
  'announcements',
]);

export async function probeSupabaseOnlineConnection(
  url: string,
  anonKey: string
): Promise<{
  ok: boolean;
  status: 'connected' | 'schema_missing' | 'error';
  message: string;
  tables: SupabaseTableDiagnostic[];
}> {
  const client = createClient(url.trim(), anonKey.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tablesToCheck = [
    'school_settings',
    'school_quotas',
    'registration_fees',
    'announcements',
    'registrations',
    'payments',
    'profiles',
  ];

  const diagnostics: SupabaseTableDiagnostic[] = [];

  for (const tbl of tablesToCheck) {
    try {
      const { error } = await client.from(tbl).select('*', { count: 'exact', head: true });
      if (!error) {
        diagnostics.push({ table: tbl, status: 'ready', detail: 'Tabel siap & dapat diakses.' });
      } else {
        const msg = error.message || '';
        if (
          error.code === '42P01' ||
          msg.toLowerCase().includes('does not exist') ||
          msg.toLowerCase().includes('could not find the table')
        ) {
          diagnostics.push({
            table: tbl,
            status: 'missing',
            detail: 'Tabel belum dibuat (jalankan migrasi SQL).',
          });
        } else if (
          error.code === '42501' ||
          msg.toLowerCase().includes('permission denied') ||
          msg.toLowerCase().includes('row-level security')
        ) {
          if (PUBLIC_READ_TABLES.has(tbl)) {
            diagnostics.push({
              table: tbl,
              status: 'permission_denied',
              detail: `Izin baca publik (GRANT SELECT / Policy) belum aktif untuk tabel ${tbl}. Jalankan skrip perbaikan GRANT di tab SQL Editor.`,
            });
          } else {
            diagnostics.push({
              table: tbl,
              status: 'restricted',
              detail: 'Tabel aktif & dilindungi RLS (memerlukan login).',
            });
          }
        } else {
          diagnostics.push({
            table: tbl,
            status: 'error',
            detail: msg || 'Gagal memeriksa tabel.',
          });
        }
      }
    } catch (err) {
      return {
        ok: false,
        status: 'error',
        message:
          err instanceof Error
            ? `Gagal menghubungi server Supabase: ${err.message}`
            : 'Gagal menghubungi endpoint Supabase.',
        tables: diagnostics,
      };
    }
  }

  const missingCount = diagnostics.filter((d) => d.status === 'missing').length;
  const permDeniedCount = diagnostics.filter((d) => d.status === 'permission_denied').length;
  const anyInvalidKey = diagnostics.some((d) =>
    d.detail.toLowerCase().includes('invalid api key') || d.detail.toLowerCase().includes('jwt')
  );

  if (anyInvalidKey) {
    return {
      ok: false,
      status: 'error',
      message: 'Anon/Public Key tidak valid untuk Project URL Supabase ini.',
      tables: diagnostics,
    };
  }

  if (missingCount > 0) {
    return {
      ok: true,
      status: 'schema_missing',
      message: `Koneksi ke Supabase berhasil, namun ${missingCount} tabel belum dibuat. Jalankan skrip 001_initial_schema.sql di SQL Editor Supabase.`,
      tables: diagnostics,
    };
  }

  if (permDeniedCount > 0) {
    return {
      ok: false,
      status: 'error',
      message: `Permission denied pada ${permDeniedCount} tabel publik (mis. school_settings). Salin dan jalankan template "Fix: Permission Denied" di tab SQL Editor pada Dashboard Supabase.`,
      tables: diagnostics,
    };
  }

  return {
    ok: true,
    status: 'connected',
    message: 'Koneksi Supabase Online berhasil dan seluruh tabel inti siap digunakan.',
    tables: diagnostics,
  };
}
