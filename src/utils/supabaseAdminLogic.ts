import type {
  Announcement,
  ParentProfile,
  PaymentRecord,
  PaymentStatusHistoryItem,
  RegistrationFeeConfig,
  RegistrationRecord,
  SchoolQuota,
  SchoolSettings,
  SqlQueryResult,
  UserProfile,
} from '../types/psb';

const ALLOWED_LOCAL_TABLES = new Set([
  'registrations',
  'payments',
  'payment_status_history',
  'parent_profiles',
  'school_settings',
  'school_quotas',
  'registration_fees',
  'announcements',
  'profiles',
]);

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validateSupabaseUrl(rawUrl: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Project URL Supabase wajib diisi.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Format URL tidak valid. Contoh: https://abcdefghijkl.supabase.co',
    };
  }
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalized: '',
      error: 'Project URL Supabase harus menggunakan protokol HTTPS.',
    };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalized: '', error: 'URL tidak boleh memuat kredensial inline.' };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      valid: false,
      normalized: '',
      error: 'Host lokal atau IP privat tidak diizinkan untuk koneksi Supabase online.',
    };
  }
  return { valid: true, normalized: `${parsed.origin}` };
}

export function extractSupabaseProjectRef(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.(co|in)$/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--.*$/gm, ' ')
    .trim();
}

function parseSqlWhereClause(
  whereExpr: string
): Array<{ column: string; op: '=' | '!=' | 'ilike' | 'like'; value: string; lowerFn: boolean }> {
  const parts = whereExpr.split(/\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
  const conditions: Array<{
    column: string;
    op: '=' | '!=' | 'ilike' | 'like';
    value: string;
    lowerFn: boolean;
  }> = [];

  for (const part of parts) {
    // Support lower(col) = lower('val') or lower(col) = 'val'
    const lowerMatch = part.match(
      /^lower\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)\s*(=|!=|<>)\s*(?:lower\(\s*'([^']*)'\s*\)|'([^']*)')$/i
    );
    if (lowerMatch) {
      conditions.push({
        column: lowerMatch[1],
        op: lowerMatch[2] === '=' ? '=' : '!=',
        value: (lowerMatch[3] ?? lowerMatch[4] ?? '').toLowerCase(),
        lowerFn: true,
      });
      continue;
    }

    const stdMatch = part.match(
      /^([a-zA-Z_][a-zA-Z0-9_]*)\s*(=|!=|<>|ilike|like)\s*('([^']*)'|true|false|-?\d+(?:\.\d+)?)$/i
    );
    if (!stdMatch) {
      throw new Error(
        `Klausa WHERE "${part}" belum didukung di pratinjau lokal. Gunakan format seperti WHERE unit = 'SD' atau WHERE academic_year = '2026/2027'.`
      );
    }
    const opRaw = stdMatch[2].toLowerCase();
    const op: '=' | '!=' | 'ilike' | 'like' =
      opRaw === '<>' ? '!=' : (opRaw as '=' | '!=' | 'ilike' | 'like');
    const rawVal = stdMatch[4] !== undefined ? stdMatch[4] : stdMatch[3];
    conditions.push({
      column: stdMatch[1],
      op,
      value: rawVal,
      lowerFn: false,
    });
  }

  return conditions;
}

export function evaluateReadOnlySql(
  rawQuery: string,
  tables: Record<string, Array<Record<string, unknown>>>
): SqlQueryResult {
  const started = Date.now();
  const cleaned = stripSqlComments(rawQuery).replace(/;\s*$/, '').trim();
  if (!cleaned) {
    throw new Error('Query SQL masih kosong.');
  }

  // Only allow single SELECT statement in the safe local evaluator
  if (cleaned.includes(';')) {
    throw new Error(
      'Eksekutor pratinjau lokal hanya menjalankan 1 perintah SELECT per eksekusi. Untuk menjalankan skrip migrasi multi-statement (CREATE/ALTER/POLICY), gunakan tombol Salin SQL lalu jalankan di Dashboard Supabase → SQL Editor.'
    );
  }

  if (!/^select\s+/i.test(cleaned)) {
    throw new Error(
      'Pratinjau lokal hanya mengizinkan query SELECT (read-only) demi keamanan data. Perintah DDL/DML (CREATE, ALTER, INSERT, UPDATE, DELETE) dijalankan melalui SQL Editor di Dashboard Supabase.'
    );
  }

  const match = cleaned.match(
    /^select\s+([\s\S]+?)\s+from\s+(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+where\s+([\s\S]+?))?(?:\s+order\s+by\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(asc|desc))?)?(?:\s+limit\s+(\d+))?$/i
  );

  if (!match) {
    throw new Error(
      'Sintaks SELECT tidak dikenali oleh pratinjau lokal. Contoh yang didukung: SELECT registration_number, student_name, unit FROM registrations WHERE academic_year = \'2026/2027\' ORDER BY created_at DESC LIMIT 50;'
    );
  }

  const [, selectExpr, tableNameRaw, whereExpr, orderCol, orderDirRaw, limitRaw] = match;
  const tableName = tableNameRaw.toLowerCase();
  if (!ALLOWED_LOCAL_TABLES.has(tableName)) {
    throw new Error(
      `Tabel "${tableNameRaw}" tidak tersedia. Tabel yang tersedia: ${Array.from(ALLOWED_LOCAL_TABLES).join(', ')}.`
    );
  }

  let rows = [...(tables[tableName] || [])];

  if (whereExpr) {
    const conditions = parseSqlWhereClause(whereExpr);
    rows = rows.filter((row) =>
      conditions.every((cond) => {
        const cell = row[cond.column];
        if (cell === undefined) return false;
        const cellStr = cell === null ? '' : String(cell);
        if (cond.lowerFn) {
          const cmp = cellStr.toLowerCase() === cond.value;
          return cond.op === '=' ? cmp : !cmp;
        }
        if (cond.op === 'ilike' || cond.op === 'like') {
          const pattern = cond.value
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/%/g, '.*')
            .replace(/_/g, '.');
          const regex = new RegExp(`^${pattern}$`, cond.op === 'ilike' ? 'i' : '');
          return regex.test(cellStr);
        }
        const eq =
          typeof cell === 'boolean'
            ? String(cell) === cond.value.toLowerCase()
            : typeof cell === 'number'
            ? Number(cell) === Number(cond.value)
            : cellStr === cond.value;
        return cond.op === '=' ? eq : !eq;
      })
    );
  }

  if (orderCol) {
    const desc = orderDirRaw?.toLowerCase() === 'desc';
    rows.sort((a, b) => {
      const av = a[orderCol];
      const bv = b[orderCol];
      if (av === bv) return 0;
      if (av === null || av === undefined) return desc ? 1 : -1;
      if (bv === null || bv === undefined) return desc ? -1 : 1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return desc ? bv - av : av - bv;
      }
      return desc
        ? String(bv).localeCompare(String(av))
        : String(av).localeCompare(String(bv));
    });
  }

  const limit = limitRaw ? Math.min(500, Math.max(1, Number(limitRaw))) : 100;
  rows = rows.slice(0, limit);

  const selectColsRaw = selectExpr.trim();
  let columns: string[] = [];
  if (selectColsRaw === '*') {
    const colSet = new Set<string>();
    for (const r of rows) {
      for (const k of Object.keys(r)) colSet.add(k);
    }
    columns = Array.from(colSet);
  } else {
    const requestedCols = selectColsRaw.split(',').map((c) => {
      const trimmedCol = c.trim();
      const aliasMatch = trimmedCol.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+as\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
      if (aliasMatch) {
        return { source: aliasMatch[1], target: aliasMatch[2] };
      }
      return { source: trimmedCol, target: trimmedCol };
    });
    columns = requestedCols.map((c) => c.target);
    rows = rows.map((r) => {
      const out: Record<string, unknown> = {};
      for (const col of requestedCols) {
        out[col.target] = r[col.source] ?? null;
      }
      return out;
    });
  }

  return {
    columns,
    rows,
    rowCount: rows.length,
    executionMs: Math.max(1, Date.now() - started),
  };
}

export function sqlEscapeLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => `'${String(v).replace(/'/g, "''")}'`).join(', ');
    return `ARRAY[${items}]::text[]`;
  }
  if (typeof value === 'object') {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

export interface AcademicBackupDataset {
  academicYear: string;
  exportedBy: string;
  exportedAt: string;
  settings: SchoolSettings;
  quotas: SchoolQuota[];
  fees: RegistrationFeeConfig[];
  announcements: Announcement[];
  parentProfiles: ParentProfile[];
  registrations: RegistrationRecord[];
  payments: PaymentRecord[];
  paymentHistory: PaymentStatusHistoryItem[];
  users: UserProfile[];
}

export function filterBackupDatasetByAcademicYear(
  academicYear: string,
  allData: {
    settings: SchoolSettings;
    quotas: SchoolQuota[];
    fees: RegistrationFeeConfig[];
    announcements: Announcement[];
    parentProfiles: ParentProfile[];
    registrations: RegistrationRecord[];
    payments: PaymentRecord[];
    paymentHistory: PaymentStatusHistoryItem[];
    users: UserProfile[];
  },
  exportedBy: string
): AcademicBackupDataset {
  const isAll = academicYear === 'ALL';
  const regs = isAll
    ? allData.registrations
    : allData.registrations.filter((r) => r.academic_year === academicYear);

  const regIds = new Set(regs.map((r) => r.id));
  const parentIds = new Set(regs.map((r) => r.parent_id));
  const parentUserIds = new Set(regs.map((r) => r.parent_user_id));

  const payments = allData.payments.filter((p) => regIds.has(p.registration_id));
  const paymentIds = new Set(payments.map((p) => p.id));
  const paymentHistory = allData.paymentHistory.filter((h) => paymentIds.has(h.payment_id));
  const parentProfiles = allData.parentProfiles.filter((pp) => parentIds.has(pp.id));
  const users = allData.users.filter((u) => u.role === 'admin' || parentUserIds.has(u.id));
  const quotas = isAll
    ? allData.quotas
    : allData.quotas.filter((q) => q.academic_year === academicYear);
  const fees = isAll
    ? allData.fees
    : allData.fees.filter((f) => f.academic_year === academicYear);

  return {
    academicYear,
    exportedBy,
    exportedAt: new Date().toISOString(),
    settings: allData.settings,
    quotas,
    fees,
    announcements: allData.announcements,
    parentProfiles,
    registrations: regs,
    payments,
    paymentHistory,
    users,
  };
}

export function buildAcademicYearJsonBackup(dataset: AcademicBackupDataset): string {
  const payload = {
    schema_version: '1.0',
    application: 'PSB Online Sekolah IAS Al-Jannah',
    academic_year: dataset.academicYear,
    exported_at: dataset.exportedAt,
    exported_by: dataset.exportedBy,
    summary: {
      registrations: dataset.registrations.length,
      payments: dataset.payments.length,
      payment_history: dataset.paymentHistory.length,
      parent_profiles: dataset.parentProfiles.length,
      quotas: dataset.quotas.length,
      fees: dataset.fees.length,
      announcements: dataset.announcements.length,
      users: dataset.users.length,
    },
    data: {
      school_settings: dataset.settings,
      school_quotas: dataset.quotas,
      registration_fees: dataset.fees,
      announcements: dataset.announcements,
      users_sanitized: dataset.users,
      parent_profiles: dataset.parentProfiles,
      registrations: dataset.registrations,
      payments: dataset.payments,
      payment_status_history: dataset.paymentHistory,
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function generateAcademicYearSqlBackup(dataset: AcademicBackupDataset): string {
  const lines: string[] = [
    '-- ============================================================================',
    `-- BACKUP DATABASE PSB ONLINE SEKOLAH IAS AL-JANNAH`,
    `-- Tahun Ajaran : ${dataset.academicYear}`,
    `-- Diekspor Pada: ${dataset.exportedAt}`,
    `-- Diekspor Oleh: ${dataset.exportedBy}`,
    `-- Total Siswa  : ${dataset.registrations.length}`,
    '-- ============================================================================',
    '',
    'begin;',
    '',
  ];

  // Settings
  const s = dataset.settings;
  lines.push('-- 1. Konfigurasi Sekolah');
  lines.push(
    `insert into public.school_settings (academic_year, registration_open, registration_start, registration_end, available_paths, pra_dasar_multi_fee_rule, bank_name, account_number, account_holder, unit_levels)`
  );
  lines.push(
    `values (${sqlEscapeLiteral(s.academic_year)}, ${sqlEscapeLiteral(s.registration_open)}, ${sqlEscapeLiteral(s.registration_start)}::date, ${sqlEscapeLiteral(s.registration_end)}::date, ${sqlEscapeLiteral(s.available_paths)}, ${sqlEscapeLiteral(s.pra_dasar_multi_fee_rule)}, ${sqlEscapeLiteral(s.bank_name)}, ${sqlEscapeLiteral(s.account_number)}, ${sqlEscapeLiteral(s.account_holder)}, ${sqlEscapeLiteral(s.unit_levels)})`
  );
  lines.push(
    `on conflict (academic_year) do update set registration_open = excluded.registration_open, registration_start = excluded.registration_start, registration_end = excluded.registration_end, available_paths = excluded.available_paths, pra_dasar_multi_fee_rule = excluded.pra_dasar_multi_fee_rule, bank_name = excluded.bank_name, account_number = excluded.account_number, account_holder = excluded.account_holder, unit_levels = excluded.unit_levels;`
  );
  lines.push('');

  // Quotas
  if (dataset.quotas.length > 0) {
    lines.push('-- 2. Kuota Unit Pendidikan');
    for (const q of dataset.quotas) {
      lines.push(
        `insert into public.school_quotas (academic_year, unit, quota) values (${sqlEscapeLiteral(q.academic_year)}, ${sqlEscapeLiteral(q.unit)}, ${sqlEscapeLiteral(q.quota)}) on conflict (academic_year, unit) do update set quota = excluded.quota;`
      );
    }
    lines.push('');
  }

  // Fees
  if (dataset.fees.length > 0) {
    lines.push('-- 3. Tarif Formulir Pendaftaran');
    for (const f of dataset.fees) {
      lines.push(
        `insert into public.registration_fees (academic_year, unit, education_level, fee_amount, additional_inclusion_fee) values (${sqlEscapeLiteral(f.academic_year)}, ${sqlEscapeLiteral(f.unit)}, ${sqlEscapeLiteral(f.education_level)}, ${sqlEscapeLiteral(f.fee_amount)}, ${sqlEscapeLiteral(f.additional_inclusion_fee)}) on conflict (academic_year, unit, education_level) do update set fee_amount = excluded.fee_amount, additional_inclusion_fee = excluded.additional_inclusion_fee;`
      );
    }
    lines.push('');
  }

  // Registrations & Payments archival snapshot table (safe restore even without auth.users UUID mapping)
  lines.push('-- 4. Arsip Pendaftaran & Pembayaran Per Tahun Ajaran');
  lines.push(`create table if not exists public.psb_archive_records (`);
  lines.push(`  registration_number text primary key,`);
  lines.push(`  academic_year text not null,`);
  lines.push(`  unit text not null,`);
  lines.push(`  student_name text not null,`);
  lines.push(`  registration_status text not null,`);
  lines.push(`  payment_number text,`);
  lines.push(`  payment_amount integer not null default 0,`);
  lines.push(`  payment_status text not null default 'unpaid',`);
  lines.push(`  payload jsonb not null,`);
  lines.push(`  archived_at timestamptz not null default now()`);
  lines.push(`);`);
  lines.push('');

  for (const r of dataset.registrations) {
    const pay = dataset.payments.find((p) => p.registration_id === r.id);
    const parent = dataset.parentProfiles.find((pp) => pp.id === r.parent_id);
    const combinedPayload = {
      registration: r,
      parent_profile: parent || null,
      payment: pay || null,
    };
    lines.push(
      `insert into public.psb_archive_records (registration_number, academic_year, unit, student_name, registration_status, payment_number, payment_amount, payment_status, payload)`
    );
    lines.push(
      `values (${sqlEscapeLiteral(r.registration_number)}, ${sqlEscapeLiteral(r.academic_year)}, ${sqlEscapeLiteral(r.unit)}, ${sqlEscapeLiteral(r.student_name)}, ${sqlEscapeLiteral(r.registration_status)}, ${sqlEscapeLiteral(pay?.payment_number ?? null)}, ${sqlEscapeLiteral(pay?.payment_amount ?? 0)}, ${sqlEscapeLiteral(pay?.payment_status ?? 'unpaid')}, ${sqlEscapeLiteral(combinedPayload)})`
    );
    lines.push(
      `on conflict (registration_number) do update set registration_status = excluded.registration_status, payment_amount = excluded.payment_amount, payment_status = excluded.payment_status, payload = excluded.payload, archived_at = now();`
    );
  }

  lines.push('');
  lines.push('commit;');
  return lines.join('\n');
}
