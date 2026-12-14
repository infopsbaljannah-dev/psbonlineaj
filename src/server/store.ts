import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Announcement,
  BackupLogEntry,
  EducationUnit,
  ParentProfile,
  PaymentRecord,
  PaymentStatus,
  PaymentStatusHistoryItem,
  PublicDashboardOverview,
  PublicQuotaStat,
  RegistrationFeeConfig,
  RegistrationRecord,
  SchoolQuota,
  SchoolSettings,
  StudentDocumentItem,
  SupabaseConnectionConfig,
  UserProfile,
} from '../types/psb';
import { formatPaymentNumber, formatRegistrationNumber } from '../utils/psbLogic';

export interface StoredUser extends UserProfile {
  password_hash: string;
}

export interface PersistedDatabase {
  last_registration_seq: number;
  last_payment_seq: number;
  users: StoredUser[];
  parent_profiles: ParentProfile[];
  registrations: RegistrationRecord[];
  payments: PaymentRecord[];
  payment_history: PaymentStatusHistoryItem[];
  school_settings: SchoolSettings;
  school_quotas: SchoolQuota[];
  registration_fees: RegistrationFeeConfig[];
  announcements: Announcement[];
  used_idempotency_keys: string[];
  student_documents?: StudentDocumentItem[];
  supabase_config?: SupabaseConnectionConfig;
  backup_logs?: BackupLogEntry[];
}

export function getDefaultSupabaseConfig(): SupabaseConnectionConfig {
  return {
    supabase_url: '',
    supabase_anon_key: '',
    project_label: 'PSB Online Sekolah IAS Al-Jannah',
    runtime_enabled: false,
    last_tested_at: null,
    last_test_status: 'untested',
    last_test_message: 'Belum dilakukan uji koneksi ke database online Supabase.',
    updated_at: new Date().toISOString(),
  };
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function buildSeedDatabase(): PersistedDatabase {
  const now = new Date().toISOString();
  const academicYear = '2026/2027';

  const settings: SchoolSettings = {
    id: 'settings-2026',
    academic_year: academicYear,
    registration_open: true,
    registration_start: '2026-09-01',
    registration_end: '2027-06-30',
    available_paths: [
      'Beasiswa Prestasi',
      'Early Bird',
      'Pindahan',
      'Gelombang 1',
      'Gelombang 2',
    ],
    pra_dasar_multi_fee_rule: 'highest',
    bank_name: 'BSI (Bank Syariah Indonesia)',
    account_number: '7325237621',
    account_holder: 'Yayasan Masdalifah',
    unit_levels: {
      'Pra Dasar': ['Toddler', 'Playgroup', 'TK A', 'TK B', 'Inklusi'],
      SD: ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'],
      SMP: ['Kelas 7', 'Kelas 8', 'Kelas 9'],
      SMA: ['Kelas 10', 'Kelas 11', 'Kelas 12'],
    },
    updated_at: now,
  };

  const quotas: SchoolQuota[] = [
    { id: 'q-pra', academic_year: academicYear, unit: 'Pra Dasar', quota: 60, updated_at: now },
    { id: 'q-sd', academic_year: academicYear, unit: 'SD', quota: 112, updated_at: now },
    { id: 'q-smp', academic_year: academicYear, unit: 'SMP', quota: 96, updated_at: now },
    { id: 'q-sma', academic_year: academicYear, unit: 'SMA', quota: 96, updated_at: now },
  ];

  const fees: RegistrationFeeConfig[] = [
    { id: 'f-toddler', unit: 'Pra Dasar', education_level: 'Toddler', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-pg', unit: 'Pra Dasar', education_level: 'Playgroup', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-tka', unit: 'Pra Dasar', education_level: 'TK A', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-tkb', unit: 'Pra Dasar', education_level: 'TK B', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-sd', unit: 'SD', education_level: 'Kelas 1', fee_amount: 800000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-smp', unit: 'SMP', education_level: 'Kelas 7', fee_amount: 850000, additional_inclusion_fee: 200000, academic_year: academicYear },
    { id: 'f-sma', unit: 'SMA', education_level: 'Kelas 10', fee_amount: 950000, additional_inclusion_fee: 200000, academic_year: academicYear },
  ];

  const announcements: Announcement[] = [
    {
      id: 'ann-1',
      title: 'Pembukaan Pendaftaran Gelombang 1 Tahun Ajaran 2026/2027',
      content:
        'Pendaftaran Siswa Baru Sekolah IAS Al-Jannah untuk unit Pra Dasar, SD, SMP, dan SMA resmi dibuka. Silakan melengkapi formulir 5 tahap dan mengunggah bukti transfer formulir ke Bank BSI a.n. Yayasan Masdalifah.',
      is_active: true,
      created_at: '2026-11-10T08:00:00.000Z',
    },
    {
      id: 'ann-2',
      title: 'Jadwal Observasi & Tes Pemetaan Calon Siswa',
      content:
        'Orang tua yang bukti pembayarannya telah diverifikasi oleh administrator akan memperoleh jadwal observasi siswa dan wawancara orang tua melalui kontak Ayah/Bunda yang terdaftar.',
      is_active: true,
      created_at: '2026-11-18T09:30:00.000Z',
    },
  ];

  // Sample non-credential admissions records so quota statistics and admin review workflows are populated on first launch
  const seedParents: ParentProfile[] = [
    {
      id: 'pp-seed-1',
      user_id: 'seed-guardian-1',
      father_name: 'Hendra Wijaya',
      mother_name: 'Siti Aminah',
      father_phone: '081288112233',
      mother_phone: '081388112244',
      address: 'Jl. Jambore No. 18, Harjamukti, Cimanggis, Depok',
      created_at: '2026-11-12T08:00:00.000Z',
      updated_at: '2026-11-12T08:00:00.000Z',
    },
    {
      id: 'pp-seed-2',
      user_id: 'seed-guardian-2',
      father_name: 'Ahmad Fauzan',
      mother_name: 'Nurul Hidayah',
      father_phone: '081299004455',
      mother_phone: '081599004466',
      address: 'Perumahan Raffles Hills Blok E4, Cibubur',
      created_at: '2026-11-15T10:15:00.000Z',
      updated_at: '2026-11-15T10:15:00.000Z',
    },
    {
      id: 'pp-seed-3',
      user_id: 'seed-guardian-3',
      father_name: 'Budi Santoso',
      mother_name: 'Ratna Dewi',
      father_phone: '081177223344',
      mother_phone: '081277223355',
      address: 'Jl. Alternatif Cibubur Km. 4, Bekasi',
      created_at: '2026-11-19T14:20:00.000Z',
      updated_at: '2026-11-19T14:20:00.000Z',
    },
    {
      id: 'pp-seed-4',
      user_id: 'seed-guardian-4',
      father_name: 'Rizky Ramadhan',
      mother_name: 'Aisyah Putri',
      father_phone: '081366554433',
      mother_phone: '081366554434',
      address: 'Kota Wisata Cluster Kyoto, Gunung Putri, Bogor',
      created_at: '2026-11-22T09:00:00.000Z',
      updated_at: '2026-11-22T09:00:00.000Z',
    },
  ];

  const seedRegistrations: RegistrationRecord[] = [
    {
      id: 'reg-seed-1',
      registration_number: 'PSB-2026-00001',
      parent_id: 'pp-seed-1',
      parent_user_id: 'seed-guardian-1',
      academic_year: academicYear,
      registration_path: 'Early Bird',
      procedure_contact: 'Keduanya',
      information_sources: ['Instagram Sekolah IAS Al-Jannah.', 'Website Sekolah IAS Al-Jannah.'],
      other_information_source: '',
      student_name: 'Zayd Al-Fatih Wijaya',
      birth_place: 'Jakarta',
      birth_date: '2021-04-12',
      age: 5,
      age_label: '5 tahun 7 bulan',
      gender: 'Laki-laki',
      unit: 'Pra Dasar',
      education_levels: ['TK A', 'Inklusi'],
      student_address: 'Jl. Jambore No. 18, Harjamukti, Cimanggis, Depok',
      special_needs: true,
      special_needs_description: 'Membutuhkan pendampingan fokus belajar dan terapi wicara ringan.',
      previous_school: 'Playgroup Al-Jannah',
      sibling_count: 1,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'verified',
      allow_parent_edit: false,
      created_at: '2026-11-12T08:00:00.000Z',
      updated_at: '2026-11-12T10:00:00.000Z',
    },
    {
      id: 'reg-seed-2',
      registration_number: 'PSB-2026-00002',
      parent_id: 'pp-seed-2',
      parent_user_id: 'seed-guardian-2',
      academic_year: academicYear,
      registration_path: 'Gelombang 1',
      procedure_contact: 'Bunda',
      information_sources: ['Saudara, teman, atau tetangga yang anaknya sekolah di Sekolah IAS Al-Jannah.'],
      other_information_source: '',
      student_name: 'Maryam Az-Zahra Fauzan',
      birth_place: 'Depok',
      birth_date: '2019-09-20',
      age: 7,
      age_label: '7 tahun 2 bulan',
      gender: 'Perempuan',
      unit: 'SD',
      education_levels: ['Kelas 1'],
      student_address: 'Perumahan Raffles Hills Blok E4, Cibubur',
      special_needs: false,
      special_needs_description: '',
      previous_school: 'TK Islam Al-Azhar Cibubur',
      sibling_count: 2,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'verified',
      allow_parent_edit: false,
      created_at: '2026-11-15T10:15:00.000Z',
      updated_at: '2026-11-15T14:00:00.000Z',
    },
    {
      id: 'reg-seed-3',
      registration_number: 'PSB-2026-00003',
      parent_id: 'pp-seed-3',
      parent_user_id: 'seed-guardian-3',
      academic_year: academicYear,
      registration_path: 'Beasiswa Prestasi',
      procedure_contact: 'Ayah',
      information_sources: ['Website Sekolah IAS Al-Jannah.', 'Pernah melihat atau berkunjung ke Sekolah IAS Al-Jannah.'],
      other_information_source: '',
      student_name: 'Muhammad Farhan Santoso',
      birth_place: 'Bekasi',
      birth_date: '2014-03-08',
      age: 12,
      age_label: '12 tahun 8 bulan',
      gender: 'Laki-laki',
      unit: 'SMP',
      education_levels: ['Kelas 7'],
      student_address: 'Jl. Alternatif Cibubur Km. 4, Bekasi',
      special_needs: false,
      special_needs_description: '',
      previous_school: 'SD IAS Al-Jannah',
      sibling_count: 1,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'submitted',
      allow_parent_edit: true,
      created_at: '2026-11-19T14:20:00.000Z',
      updated_at: '2026-11-19T14:20:00.000Z',
    },
    {
      id: 'reg-seed-4',
      registration_number: 'PSB-2026-00004',
      parent_id: 'pp-seed-4',
      parent_user_id: 'seed-guardian-4',
      academic_year: academicYear,
      registration_path: 'Gelombang 1',
      procedure_contact: 'Keduanya',
      information_sources: ['Spanduk/Baliho Sekolah IAS Al-Jannah.'],
      other_information_source: '',
      student_name: 'Nadia Khairunnisa Ramadhan',
      birth_place: 'Bogor',
      birth_date: '2011-07-17',
      age: 15,
      age_label: '15 tahun 4 bulan',
      gender: 'Perempuan',
      unit: 'SMA',
      education_levels: ['Kelas 10'],
      student_address: 'Kota Wisata Cluster Kyoto, Gunung Putri, Bogor',
      special_needs: false,
      special_needs_description: '',
      previous_school: 'SMP Islam Terpadu Nurul Fikri',
      sibling_count: 2,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'verified',
      allow_parent_edit: false,
      created_at: '2026-11-22T09:00:00.000Z',
      updated_at: '2026-11-22T11:30:00.000Z',
    },
  ];

  const seedPayments: PaymentRecord[] = [
    {
      id: 'pay-seed-1',
      registration_id: 'reg-seed-1',
      payment_number: 'INV-PSB-2026-00001',
      payment_amount: 700000,
      base_fee_amount: 500000,
      inclusion_fee_amount: 200000,
      payment_method: 'Transfer Bank',
      bank_name: settings.bank_name,
      account_number: settings.account_number,
      account_holder: settings.account_holder,
      proof_file_path: null,
      proof_file_name: 'bukti_transfer_bsi_001.jpg',
      proof_file_mime: 'image/jpeg',
      payment_status: 'verified',
      verified_by: 'system-seed',
      verified_by_name: 'Panitia Administrasi PSB',
      verified_at: '2026-11-12T10:00:00.000Z',
      admin_notes: 'Mutasi BSI terverifikasi sesuai nominal.',
      created_at: '2026-11-12T08:00:00.000Z',
      updated_at: '2026-11-12T10:00:00.000Z',
    },
    {
      id: 'pay-seed-2',
      registration_id: 'reg-seed-2',
      payment_number: 'INV-PSB-2026-00002',
      payment_amount: 800000,
      base_fee_amount: 800000,
      inclusion_fee_amount: 0,
      payment_method: 'Transfer Bank',
      bank_name: settings.bank_name,
      account_number: settings.account_number,
      account_holder: settings.account_holder,
      proof_file_path: null,
      proof_file_name: 'struk_bsi_maryam.png',
      proof_file_mime: 'image/png',
      payment_status: 'verified',
      verified_by: 'system-seed',
      verified_by_name: 'Panitia Administrasi PSB',
      verified_at: '2026-11-15T14:00:00.000Z',
      admin_notes: 'Dana diterima di rekening Yayasan Masdalifah.',
      created_at: '2026-11-15T10:15:00.000Z',
      updated_at: '2026-11-15T14:00:00.000Z',
    },
    {
      id: 'pay-seed-3',
      registration_id: 'reg-seed-3',
      payment_number: 'INV-PSB-2026-00003',
      payment_amount: 850000,
      base_fee_amount: 850000,
      inclusion_fee_amount: 0,
      payment_method: 'Transfer Bank',
      bank_name: settings.bank_name,
      account_number: settings.account_number,
      account_holder: settings.account_holder,
      proof_file_path: null,
      proof_file_name: 'transfer_smp_farhan.pdf',
      proof_file_mime: 'application/pdf',
      payment_status: 'pending_verification',
      verified_by: null,
      verified_by_name: null,
      verified_at: null,
      admin_notes: null,
      created_at: '2026-11-19T14:20:00.000Z',
      updated_at: '2026-11-19T14:20:00.000Z',
    },
    {
      id: 'pay-seed-4',
      registration_id: 'reg-seed-4',
      payment_number: 'INV-PSB-2026-00004',
      payment_amount: 950000,
      base_fee_amount: 950000,
      inclusion_fee_amount: 0,
      payment_method: 'Transfer Bank',
      bank_name: settings.bank_name,
      account_number: settings.account_number,
      account_holder: settings.account_holder,
      proof_file_path: null,
      proof_file_name: 'bukti_sma_nadia.jpg',
      proof_file_mime: 'image/jpeg',
      payment_status: 'verified',
      verified_by: 'system-seed',
      verified_by_name: 'Panitia Administrasi PSB',
      verified_at: '2026-11-22T11:30:00.000Z',
      admin_notes: 'Pembayaran formulir SMA terverifikasi.',
      created_at: '2026-11-22T09:00:00.000Z',
      updated_at: '2026-11-22T11:30:00.000Z',
    },
  ];

  const seedHistory: PaymentStatusHistoryItem[] = [
    {
      id: 'ph-1',
      payment_id: 'pay-seed-1',
      previous_status: null,
      new_status: 'pending_verification',
      notes: 'Bukti pembayaran diunggah saat pendaftaran',
      changed_by_name: 'Orang Tua',
      created_at: '2026-11-12T08:00:00.000Z',
    },
    {
      id: 'ph-2',
      payment_id: 'pay-seed-1',
      previous_status: 'pending_verification',
      new_status: 'verified',
      notes: 'Mutasi BSI terverifikasi sesuai nominal.',
      changed_by_name: 'Panitia Administrasi PSB',
      created_at: '2026-11-12T10:00:00.000Z',
    },
    {
      id: 'ph-3',
      payment_id: 'pay-seed-3',
      previous_status: null,
      new_status: 'pending_verification',
      notes: 'Bukti pembayaran diunggah saat pendaftaran',
      changed_by_name: 'Orang Tua',
      created_at: '2026-11-19T14:20:00.000Z',
    },
  ];

  return {
    last_registration_seq: 4,
    last_payment_seq: 4,
    users: [{ ...DEFAULT_ADMIN_USER }, { ...SECONDARY_ADMIN_USER }],
    parent_profiles: seedParents,
    registrations: seedRegistrations,
    payments: seedPayments,
    payment_history: seedHistory,
    school_settings: settings,
    school_quotas: quotas,
    registration_fees: fees,
    announcements,
    used_idempotency_keys: [],
    student_documents: [],
    supabase_config: getDefaultSupabaseConfig(),
    backup_logs: [],
  };
}

const DEFAULT_ADMIN_USER: StoredUser = {
  id: 'usr-admin-psb-aj',
  email: 'infopsbaljannah@gmail.com',
  username: 'admin psb aj',
  role: 'admin',
  is_active: true,
  // Scrypt salt:hash for the configured administrator credential (never stored in plaintext)
  password_hash:
    '39d7e49b1f80d5237c474f286a143155:902c126223fde2936dbdecd069128b1297e1447be13b600791da2949763faa128dad6da342cc9e7709ac89a33ef2e298dd742bf9035ce92005d6652a014873d8',
  created_at: '2026-11-01T00:00:00.000Z',
};

const SECONDARY_ADMIN_USER: StoredUser = {
  id: 'usr-admin1-psb',
  email: 'admin1psb@ias-aljannah.sch.id',
  username: 'admin1 psb',
  role: 'admin',
  is_active: true,
  // Scrypt salt:hash for the secondary administrator credential (never stored in plaintext)
  password_hash:
    'f8aa78b585cc47ca93abae2c3931dd65:d9e16b898cd60ca2d796702aa087922ba54fc08dbf8364a00b3033314b88afd70d527650c7fc65093f561ad83b1a5f0176a90eff3353bf2fe70339aae3e7faa9',
  created_at: '2026-11-01T00:00:00.000Z',
};

function ensureConfiguredAdmin(db: PersistedDatabase): boolean {
  let changed = false;
  for (const adminSeed of [DEFAULT_ADMIN_USER, SECONDARY_ADMIN_USER]) {
    const existing = db.users.find(
      (u) =>
        u.id === adminSeed.id ||
        u.username.toLowerCase() === adminSeed.username.toLowerCase()
    );
    if (!existing) {
      db.users.unshift({ ...adminSeed });
      changed = true;
    }
  }
  return changed;
}

let cachedDb: PersistedDatabase | null = null;

export function loadDatabase(): PersistedDatabase {
  ensureDirectories();
  if (cachedDb) return cachedDb;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedDb = JSON.parse(raw) as PersistedDatabase;
      if (!Array.isArray(cachedDb.student_documents)) {
        cachedDb.student_documents = [];
      }
      if (ensureConfiguredAdmin(cachedDb)) {
        saveDatabase(cachedDb);
      }
      return cachedDb;
    } catch {
      // Fall back to fresh seed if corrupted
    }
  }
  cachedDb = buildSeedDatabase();
  saveDatabase(cachedDb);
  return cachedDb;
}

export function saveDatabase(db: PersistedDatabase): void {
  ensureDirectories();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function computePublicOverview(db: PersistedDatabase): PublicDashboardOverview {
  const units: EducationUnit[] = ['Pra Dasar', 'SD', 'SMP', 'SMA'];
  const activeYear = db.school_settings.academic_year;

  const quotas: PublicQuotaStat[] = units.map((unit) => {
    const quotaRow = db.school_quotas.find(
      (q) => q.unit === unit && q.academic_year === activeYear
    ) || db.school_quotas.find((q) => q.unit === unit);
    const quota = quotaRow ? quotaRow.quota : 0;

    const unitRegs = db.registrations.filter(
      (r) => r.unit === unit && r.academic_year === activeYear && r.registration_status !== 'draft'
    );
    const verifiedCount = unitRegs.filter((r) => {
      const pay = db.payments.find((p) => p.registration_id === r.id);
      return (
        pay?.payment_status === 'verified' ||
        r.registration_status === 'verified' ||
        r.registration_status === 'accepted'
      );
    }).length;

    return {
      unit,
      quota,
      verified_count: verifiedCount,
      total_submitted_count: unitRegs.length,
      remaining_quota: Math.max(0, quota - verifiedCount),
    };
  });

  return {
    settings: db.school_settings,
    quotas,
    fees: db.registration_fees.filter((f) => f.academic_year === activeYear),
    announcements: db.announcements.filter((a) => a.is_active),
    total_verified_registrants: quotas.reduce((acc, q) => acc + q.verified_count, 0),
    total_submitted_registrants: quotas.reduce((acc, q) => acc + q.total_submitted_count, 0),
  };
}

export function enrichRegistration(
  db: PersistedDatabase,
  reg: RegistrationRecord
): RegistrationRecord {
  const parentProfile = db.parent_profiles.find((p) => p.id === reg.parent_id);
  const parentUser = db.users.find((u) => u.id === reg.parent_user_id);
  const payment = db.payments.find((p) => p.registration_id === reg.id);
  const history = payment
    ? db.payment_history
        .filter((h) => h.payment_id === payment.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    : [];

  const documents = (db.student_documents || [])
    .filter((d) => d.registration_id === reg.id)
    .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));

  return {
    ...reg,
    parent_profile: parentProfile,
    parent_email: parentUser?.email ?? undefined,
    parent_username: parentUser?.username ?? undefined,
    payment: payment ? { ...payment, history } : undefined,
    documents,
  };
}

export function nextRegistrationNumbers(db: PersistedDatabase): {
  registrationNumber: string;
  paymentNumber: string;
} {
  const year = new Date().getFullYear();
  db.last_registration_seq += 1;
  db.last_payment_seq += 1;
  return {
    registrationNumber: formatRegistrationNumber(year, db.last_registration_seq),
    paymentNumber: formatPaymentNumber(year, db.last_payment_seq),
  };
}

export function validateMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export function isValidPaymentTransition(
  current: PaymentStatus,
  next: PaymentStatus
): boolean {
  if (next === 'verified' || next === 'rejected') return true;
  if (next === 'pending_verification' && (current === 'unpaid' || current === 'rejected')) {
    return true;
  }
  return false;
}
