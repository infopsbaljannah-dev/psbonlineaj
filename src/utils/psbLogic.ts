import type {
  EducationUnit,
  FeeBreakdown,
  ParentProfile,
  PaymentStatus,
  PraDasarMultiFeeRule,
  RegistrationFeeConfig,
  RegistrationRecord,
  RegistrationStatus,
  StudentDocumentType,
} from '../types/psb';

export const INFORMATION_SOURCE_OPTIONS = [
  'Anak saya sudah ada yang sekolah di Sekolah IAS Al-Jannah.',
  'Saudara, teman, atau tetangga yang anaknya sekolah di Sekolah IAS Al-Jannah.',
  'Pernah melihat atau berkunjung ke Sekolah IAS Al-Jannah.',
  'Facebook Sekolah IAS Al-Jannah.',
  'Instagram Sekolah IAS Al-Jannah.',
  'Website Sekolah IAS Al-Jannah.',
  'Spanduk/Baliho Sekolah IAS Al-Jannah.',
  'Brosur Sekolah IAS Al-Jannah.',
  'Majalah Sekolah IAS Al-Jannah.',
  'Pameran.',
  'Lainnya',
] as const;

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
]);

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.pdf',
]);

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function calculateAgeFromBirthDate(
  birthDateStr: string,
  referenceDate: Date = new Date()
): { years: number; months: number; label: string; valid: boolean } {
  if (!birthDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) {
    return { years: 0, months: 0, label: '', valid: false };
  }

  const [y, m, d] = birthDateStr.split('-').map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getUTCFullYear() !== y ||
    birth.getUTCMonth() !== m - 1 ||
    birth.getUTCDate() !== d
  ) {
    return { years: 0, months: 0, label: '', valid: false };
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();
  const refDay = referenceDate.getDate();

  let years = refYear - y;
  let months = refMonth - (m - 1);
  if (refDay < d) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0 || years > 30) {
    return { years: 0, months: 0, label: '', valid: false };
  }

  const label = `${years} tahun ${months} bulan`;
  return { years, months, label, valid: true };
}

export function validateEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateUsername(username: string): { valid: boolean; error?: string } {
  const trimmed = username.trim();
  if (trimmed.length < 4 || trimmed.length > 32) {
    return { valid: false, error: 'Username harus 4 hingga 32 karakter.' };
  }
  if (!/^[a-zA-Z0-9 ._-]+$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Username hanya boleh berisi huruf, angka, spasi, titik, garis bawah, atau tanda hubung.',
    };
  }
  return { valid: true };
}

export function validatePassword(
  password: string,
  confirmPassword: string
): { valid: boolean; error?: string } {
  if (!password || password.length < 8) {
    return { valid: false, error: 'Password minimal harus 8 karakter.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password maksimal 128 karakter.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Konfirmasi password tidak cocok.' };
  }
  return { valid: true };
}

export function normalizeIndonesianPhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('+62')) {
    return '0' + cleaned.slice(3);
  }
  if (cleaned.startsWith('62') && cleaned.length >= 10) {
    return '0' + cleaned.slice(2);
  }
  return cleaned;
}

export function validateIndonesianPhone(phone: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeIndonesianPhone(phone.trim());
  if (!/^08\d{8,12}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Gunakan nomor telepon Indonesia yang valid (contoh: 081234567890 atau +6281234567890).',
    };
  }
  return { valid: true, normalized };
}

export function calculateRegistrationFee(
  unit: EducationUnit,
  selectedLevels: string[],
  feeConfigs: RegistrationFeeConfig[],
  praDasarMultiRule: PraDasarMultiFeeRule = 'highest',
  specialNeedsSelected: boolean = false
): FeeBreakdown {
  const normalizedLevels = selectedLevels.map((l) => l.trim()).filter(Boolean);
  const hasInclusionLevel = normalizedLevels.some((l) => l.toLowerCase() === 'inklusi');
  const nonInclusionLevels = normalizedLevels.filter((l) => l.toLowerCase() !== 'inklusi');

  const unitFees = feeConfigs.filter((f) => f.unit === unit);
  const inclusionConfig =
    feeConfigs.find((f) => f.unit === 'Pra Dasar' && f.additional_inclusion_fee > 0) ||
    feeConfigs.find((f) => f.additional_inclusion_fee > 0);
  const inclusionUnitSurcharge = inclusionConfig ? inclusionConfig.additional_inclusion_fee : 200000;

  let baseFee = 0;
  const items: Array<{ label: string; amount: number }> = [];
  let note = '';

  if (unit === 'Pra Dasar') {
    const matchedFees = nonInclusionLevels.map((lvl) => {
      const cfg = unitFees.find(
        (f) => f.education_level.toLowerCase() === lvl.toLowerCase()
      );
      return {
        level: lvl,
        amount: cfg ? cfg.fee_amount : 500000,
      };
    });

    if (matchedFees.length === 0 && hasInclusionLevel) {
      // Only Inklusi selected in Pra Dasar -> use standard Pra Dasar base fee + inclusion fee
      baseFee = 500000;
      items.push({ label: 'Formulir Pra Dasar (Dasar)', amount: baseFee });
    } else if (matchedFees.length === 1) {
      baseFee = matchedFees[0].amount;
      items.push({ label: `Formulir ${matchedFees[0].level}`, amount: baseFee });
    } else if (matchedFees.length > 1) {
      if (praDasarMultiRule === 'sum_non_inclusion') {
        baseFee = matchedFees.reduce((acc, m) => acc + m.amount, 0);
        for (const m of matchedFees) {
          items.push({ label: `Formulir ${m.level}`, amount: m.amount });
        }
        note = 'Aturan sekolah: total seluruh jenjang Pra Dasar yang dipilih.';
      } else if (praDasarMultiRule === 'first') {
        baseFee = matchedFees[0].amount;
        items.push({
          label: `Formulir Pra Dasar (${matchedFees.map((m) => m.level).join(', ')})`,
          amount: baseFee,
        });
        note = 'Aturan sekolah: menggunakan tarif jenjang utama pertama untuk pilihan ganda Pra Dasar.';
      } else {
        // 'highest' (default): avoids double-charging parents for concurrent Pra Dasar selections
        baseFee = Math.max(...matchedFees.map((m) => m.amount));
        items.push({
          label: `Formulir Pra Dasar (${matchedFees.map((m) => m.level).join(', ')})`,
          amount: baseFee,
        });
        note =
          'Aturan sekolah: pilihan lebih dari satu jenjang Pra Dasar dikenakan 1 biaya formulir tertinggi (tidak digandakan otomatis).';
      }
    }
  } else {
    const unitCfg =
      unitFees.find((f) =>
        normalizedLevels.some((lvl) => lvl.toLowerCase() === f.education_level.toLowerCase())
      ) || unitFees[0];
    const fallbackAmount = unit === 'SD' ? 800000 : unit === 'SMP' ? 850000 : 950000;
    baseFee = unitCfg ? unitCfg.fee_amount : fallbackAmount;
    const levelLabel = normalizedLevels.length > 0 ? normalizedLevels.join(', ') : unit;
    items.push({ label: `Formulir ${unit} (${levelLabel})`, amount: baseFee });
  }

  const applyInclusion = hasInclusionLevel || (unit === 'Pra Dasar' && specialNeedsSelected && hasInclusionLevel);
  const inclusionFee = applyInclusion ? inclusionUnitSurcharge : 0;
  if (inclusionFee > 0) {
    items.push({ label: 'Tambahan Layanan Inklusi', amount: inclusionFee });
  }

  return {
    baseFee,
    inclusionFee,
    totalFee: baseFee + inclusionFee,
    items,
    note,
  };
}

export function formatCurrencyIDR(amount: number): string {
  return 'Rp' + Math.round(amount).toLocaleString('id-ID');
}

export function formatRegistrationNumber(year: number, sequenceNumber: number): string {
  const padded = String(Math.max(1, sequenceNumber)).padStart(5, '0');
  return `PSB-${year}-${padded}`;
}

export function formatPaymentNumber(year: number, sequenceNumber: number): string {
  const padded = String(Math.max(1, sequenceNumber)).padStart(5, '0');
  return `INV-PSB-${year}-${padded}`;
}

export function validateUploadFile(file: {
  name: string;
  type: string;
  size: number;
}): { valid: boolean; error?: string } {
  const extIndex = file.name.lastIndexOf('.');
  const ext = extIndex >= 0 ? file.name.slice(extIndex).toLowerCase() : '';
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Format file tidak didukung. Gunakan JPG, JPEG, PNG, atau PDF.',
    };
  }
  if (file.type && !ALLOWED_UPLOAD_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      valid: false,
      error: 'Tipe MIME file tidak valid. Hanya JPG, JPEG, PNG, atau PDF yang diizinkan.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'File kosong atau rusak.' };
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Ukuran file melebihi batas maksimal 5 MB.',
    };
  }
  return { valid: true };
}

export function isOfficialPaidReceipt(paymentStatus: PaymentStatus | undefined | null): boolean {
  return paymentStatus === 'verified';
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'unpaid':
      return 'Belum Upload';
    case 'pending_verification':
      return 'Menunggu Verifikasi';
    case 'verified':
      return 'Terverifikasi';
    case 'rejected':
      return 'Ditolak';
  }
}

export function getRegistrationStatusLabel(status: RegistrationStatus): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Menunggu Verifikasi';
    case 'under_review':
      return 'Dalam Peninjauan';
    case 'verified':
      return 'Terverifikasi';
    case 'accepted':
      return 'Diterima';
    case 'rejected':
      return 'Ditolak';
  }
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportRegistrationsToCSV(records: RegistrationRecord[]): string {
  const headers = [
    'Nomor Pendaftaran',
    'Tanggal Daftar',
    'Nama Siswa',
    'Tempat Lahir',
    'Tanggal Lahir',
    'Umur',
    'Jenis Kelamin',
    'Unit Pendidikan',
    'Jenjang',
    'Jalur Pendaftaran',
    'Nama Ayah',
    'Telepon Ayah',
    'Nama Ibu',
    'Telepon Ibu',
    'Berkebutuhan Khusus',
    'Siswa Pindahan',
    'Status Pendaftaran',
    'Status Pembayaran',
    'Total Biaya',
  ];

  const rows = records.map((r) => [
    r.registration_number,
    r.created_at.slice(0, 10),
    r.student_name,
    r.birth_place,
    r.birth_date,
    r.age_label || `${r.age} tahun`,
    r.gender,
    r.unit,
    r.education_levels.join('; '),
    r.registration_path,
    r.parent_profile?.father_name ?? '',
    r.parent_profile?.father_phone ?? '',
    r.parent_profile?.mother_name ?? '',
    r.parent_profile?.mother_phone ?? '',
    r.special_needs ? `Ya (${r.special_needs_description})` : 'Tidak',
    r.is_transfer ? `Ya (${r.transfer_previous_school})` : 'Tidak',
    getRegistrationStatusLabel(r.registration_status),
    r.payment ? getPaymentStatusLabel(r.payment.payment_status) : 'Belum Upload',
    r.payment ? r.payment.payment_amount : 0,
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}

export interface ParentVerificationCheckInput {
  registration_status?: RegistrationStatus | string | null;
  payment?: { payment_status?: PaymentStatus | string | null } | null;
}

export interface ParentLoginAccessResult {
  allowed: boolean;
  reason?: 'pending_verification' | 'disabled';
  message?: string;
}

export function evaluateParentLoginAccess(
  registrations: ParentVerificationCheckInput[],
  isActive: boolean
): ParentLoginAccessResult {
  if (!isActive) {
    return {
      allowed: false,
      reason: 'disabled',
      message: 'Akun Anda sedang dinonaktifkan oleh administrator sekolah.',
    };
  }

  const hasVerifiedRegistration = registrations.some(
    (r) =>
      r.registration_status === 'verified' ||
      r.registration_status === 'accepted' ||
      r.payment?.payment_status === 'verified'
  );

  if (!hasVerifiedRegistration) {
    return {
      allowed: false,
      reason: 'pending_verification',
      message:
        'Akun Anda belum dapat masuk karena masih menunggu verifikasi admin. Anda dapat langsung login setelah pendaftaran/pembayaran diverifikasi oleh administrator.',
    };
  }

  return { allowed: true };
}

export function isRegistrationVerified(
  reg: Pick<RegistrationRecord, 'registration_status' | 'payment'> | null | undefined
): boolean {
  if (!reg) return false;
  return (
    reg.registration_status === 'verified' ||
    reg.registration_status === 'accepted' ||
    reg.payment?.payment_status === 'verified'
  );
}

export function validateNik(nik: string): { valid: boolean; normalized: string; error?: string } {
  const digits = nik.replace(/\D/g, '');
  if (!digits) {
    return { valid: false, normalized: '', error: 'NIK wajib diisi (16 digit angka).' };
  }
  if (!/^\d{16}$/.test(digits)) {
    return { valid: false, normalized: digits, error: 'NIK harus terdiri dari tepat 16 digit angka.' };
  }
  return { valid: true, normalized: digits };
}

export const STANDARD_DOCUMENT_SLOTS: Array<{
  type: StudentDocumentType;
  label: string;
  description: string;
  required: boolean;
}> = [
  {
    type: 'pas_foto_siswa',
    label: 'Pas Foto Siswa',
    description: 'Foto formal terbaru calon siswa (berwarna, latar belakang polos).',
    required: true,
  },
  {
    type: 'kartu_keluarga',
    label: 'Kartu Keluarga (KK)',
    description: 'Scan atau foto Kartu Keluarga terbaru yang memuat nama calon siswa.',
    required: true,
  },
  {
    type: 'ktp_ayah',
    label: 'KTP Ayah',
    description: 'Scan atau foto e-KTP Ayah kandung / wali.',
    required: true,
  },
  {
    type: 'ktp_ibu',
    label: 'KTP Bunda / Ibu',
    description: 'Scan atau foto e-KTP Bunda / Ibu kandung / wali.',
    required: true,
  },
  {
    type: 'akta_kelahiran',
    label: 'Akta Kelahiran Siswa',
    description: 'Scan atau foto Akta Kelahiran resmi calon siswa.',
    required: true,
  },
  {
    type: 'surat_kesehatan',
    label: 'Surat Keterangan Sehat',
    description: 'Surat keterangan sehat dari dokter/puskesmas/klinik atau catatan imunisasi.',
    required: true,
  },
];

export interface DossierCompletionSummary {
  studentDone: boolean;
  parentDone: boolean;
  healthDone: boolean;
  documentsDone: boolean;
  uploadedRequiredDocsCount: number;
  totalRequiredDocsCount: number;
  completedSections: number;
  totalSections: number;
  percentage: number;
  missingItems: string[];
}

export function computeDossierCompletion(
  reg: RegistrationRecord,
  parentProfile?: ParentProfile | null
): DossierCompletionSummary {
  const se = reg.student_extended;
  const pe = parentProfile?.extended_profile || reg.parent_profile?.extended_profile;
  const hp = reg.health_profile;
  const docs = reg.documents || [];

  const studentDone = Boolean(
    se?.nik?.trim() &&
      se?.family_card_number?.trim() &&
      se?.religion?.trim() &&
      Number(se?.child_order || 0) >= 1
  );

  const parentDone = Boolean(
    pe?.father_nik?.trim() &&
      pe?.father_occupation?.trim() &&
      pe?.mother_nik?.trim() &&
      pe?.mother_occupation?.trim()
  );

  const healthDone = Boolean(
    hp?.blood_type &&
      Number(hp?.height_cm || 0) > 0 &&
      Number(hp?.weight_kg || 0) > 0 &&
      hp?.immunization_status?.trim()
  );

  const requiredSlots = STANDARD_DOCUMENT_SLOTS.filter((s) => s.required);
  const uploadedRequiredDocsCount = requiredSlots.filter((slot) =>
    docs.some((d) => d.doc_type === slot.type && Boolean(d.file_path))
  ).length;
  const documentsDone = uploadedRequiredDocsCount >= requiredSlots.length;

  const missingItems: string[] = [];
  if (!studentDone) missingItems.push('Profil Lengkap Siswa');
  if (!parentDone) missingItems.push('Data Lengkap Orang Tua');
  if (!healthDone) missingItems.push('Data Kesehatan Siswa');
  if (!documentsDone) {
    missingItems.push(
      `Dokumen Persyaratan (${uploadedRequiredDocsCount}/${requiredSlots.length} berkas wajib)`
    );
  }

  const completedSections =
    Number(studentDone) + Number(parentDone) + Number(healthDone) + Number(documentsDone);
  const totalSections = 4;

  return {
    studentDone,
    parentDone,
    healthDone,
    documentsDone,
    uploadedRequiredDocsCount,
    totalRequiredDocsCount: requiredSlots.length,
    completedSections,
    totalSections,
    percentage: Math.round((completedSections / totalSections) * 100),
    missingItems,
  };
}


