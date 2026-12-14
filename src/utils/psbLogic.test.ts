import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeFromBirthDate,
  calculateRegistrationFee,
  computeDossierCompletion,
  evaluateParentLoginAccess,
  exportRegistrationsToCSV,
  formatCurrencyIDR,
  formatRegistrationNumber,
  isOfficialPaidReceipt,
  isRegistrationVerified,
  validateIndonesianPhone,
  validateNik,
  validatePassword,
  validateUploadFile,
  validateUsername,
} from './psbLogic';
import type { ParentProfile, RegistrationFeeConfig, RegistrationRecord } from '../types/psb';

const sampleFees: RegistrationFeeConfig[] = [
  { id: '1', unit: 'Pra Dasar', education_level: 'Toddler', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '2', unit: 'Pra Dasar', education_level: 'Playgroup', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '3', unit: 'Pra Dasar', education_level: 'TK A', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '4', unit: 'Pra Dasar', education_level: 'TK B', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '5', unit: 'SD', education_level: 'Kelas 1', fee_amount: 800000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '6', unit: 'SMP', education_level: 'Kelas 7', fee_amount: 850000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
  { id: '7', unit: 'SMA', education_level: 'Kelas 10', fee_amount: 950000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
];

test('calculateAgeFromBirthDate computes exact years and months', () => {
  const ref = new Date(2026, 10, 27); // Nov 27, 2026
  const res = calculateAgeFromBirthDate('2020-05-10', ref);
  assert.equal(res.valid, true);
  assert.equal(res.years, 6);
  assert.equal(res.months, 6);
  assert.equal(res.label, '6 tahun 6 bulan');
});

test('validateIndonesianPhone accepts local and +62 numbers and rejects invalid ones', () => {
  const ok1 = validateIndonesianPhone('0812-3456-7890');
  assert.equal(ok1.valid, true);
  assert.equal(ok1.normalized, '081234567890');

  const ok2 = validateIndonesianPhone('+6281398765432');
  assert.equal(ok2.valid, true);
  assert.equal(ok2.normalized, '081398765432');

  const bad = validateIndonesianPhone('021555123');
  assert.equal(bad.valid, false);
});

test('validatePassword enforces minimum 8 chars and confirmation match', () => {
  assert.equal(validatePassword('short', 'short').valid, false);
  assert.equal(validatePassword('aman1234', 'beda1234').valid, false);
  assert.equal(validatePassword('aman1234', 'aman1234').valid, true);
});

test('calculateRegistrationFee handles Pra Dasar multiple levels without blind summing and adds Inklusi', () => {
  const multiHighest = calculateRegistrationFee(
    'Pra Dasar',
    ['TK A', 'TK B', 'Inklusi'],
    sampleFees,
    'highest'
  );
  assert.equal(multiHighest.baseFee, 500000);
  assert.equal(multiHighest.inclusionFee, 200000);
  assert.equal(multiHighest.totalFee, 700000);

  const sdFee = calculateRegistrationFee('SD', ['Kelas 1'], sampleFees, 'highest');
  assert.equal(sdFee.totalFee, 800000);
  assert.equal(formatCurrencyIDR(sdFee.totalFee), 'Rp800.000');

  const smpFee = calculateRegistrationFee('SMP', ['Kelas 7'], sampleFees, 'highest');
  assert.equal(smpFee.totalFee, 850000);

  const smaFee = calculateRegistrationFee('SMA', ['Kelas 10'], sampleFees, 'highest');
  assert.equal(smaFee.totalFee, 950000);
});

test('formatRegistrationNumber pads sequentially', () => {
  assert.equal(formatRegistrationNumber(2026, 1), 'PSB-2026-00001');
  assert.equal(formatRegistrationNumber(2026, 142), 'PSB-2026-00142');
});

test('validateUploadFile enforces format and 5MB cap', () => {
  assert.equal(validateUploadFile({ name: 'bukti.png', type: 'image/png', size: 1024 }).valid, true);
  assert.equal(validateUploadFile({ name: 'bukti.pdf', type: 'application/pdf', size: 4 * 1024 * 1024 }).valid, true);
  assert.equal(validateUploadFile({ name: 'script.exe', type: 'application/octet-stream', size: 100 }).valid, false);
  assert.equal(validateUploadFile({ name: 'large.jpg', type: 'image/jpeg', size: 6 * 1024 * 1024 }).valid, false);
});

test('isOfficialPaidReceipt returns true ONLY when verified by administrator', () => {
  assert.equal(isOfficialPaidReceipt('unpaid'), false);
  assert.equal(isOfficialPaidReceipt('pending_verification'), false);
  assert.equal(isOfficialPaidReceipt('rejected'), false);
  assert.equal(isOfficialPaidReceipt('verified'), true);
});

test('exportRegistrationsToCSV neutralizes CSV formula injection', () => {
  const mockRec: RegistrationRecord = {
    id: 'r1',
    registration_number: 'PSB-2026-00001',
    parent_id: 'p1',
    parent_user_id: 'u1',
    academic_year: '2026/2027',
    registration_path: 'Gelombang 1',
    procedure_contact: 'Keduanya',
    information_sources: ['Website Sekolah IAS Al-Jannah.'],
    other_information_source: '',
    student_name: '=cmd|"/C calc"!A0',
    birth_place: 'Depok',
    birth_date: '2019-01-01',
    age: 7,
    age_label: '7 tahun 10 bulan',
    gender: 'Laki-laki',
    unit: 'SD',
    education_levels: ['Kelas 1'],
    student_address: 'Jl. Jambore',
    special_needs: false,
    special_needs_description: '',
    previous_school: 'TK Al-Jannah',
    sibling_count: 1,
    is_transfer: false,
    transfer_previous_school: '',
    transfer_last_grade: '',
    transfer_reason: '',
    registration_status: 'verified',
    allow_parent_edit: false,
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
  };
  const csv = exportRegistrationsToCSV([mockRec]);
  assert.ok(csv.includes('"\'=cmd|""/C calc""!A0"'));
});

test('validateUsername accepts admin usernames with spaces', () => {
  assert.equal(validateUsername('admin psb aj').valid, true);
  assert.equal(validateUsername('admin1 psb').valid, true);
  assert.equal(validateUsername('abc').valid, false);
});

test('evaluateParentLoginAccess blocks unverified parents and allows verified or accepted parents', () => {
  const pending = evaluateParentLoginAccess(
    [{ registration_status: 'submitted', payment: { payment_status: 'pending_verification' } }],
    true
  );
  assert.equal(pending.allowed, false);
  assert.equal(pending.reason, 'pending_verification');
  assert.ok(pending.message?.toLowerCase().includes('menunggu verifikasi admin'));

  const noRegs = evaluateParentLoginAccess([], true);
  assert.equal(noRegs.allowed, false);
  assert.equal(noRegs.reason, 'pending_verification');

  const verifiedPayment = evaluateParentLoginAccess(
    [{ registration_status: 'submitted', payment: { payment_status: 'verified' } }],
    true
  );
  assert.equal(verifiedPayment.allowed, true);

  const verifiedReg = evaluateParentLoginAccess(
    [{ registration_status: 'verified', payment: { payment_status: 'pending_verification' } }],
    true
  );
  assert.equal(verifiedReg.allowed, true);

  const acceptedSecondChild = evaluateParentLoginAccess(
    [
      { registration_status: 'submitted', payment: { payment_status: 'pending_verification' } },
      { registration_status: 'accepted', payment: { payment_status: 'verified' } },
    ],
    true
  );
  assert.equal(acceptedSecondChild.allowed, true);

  const disabledUser = evaluateParentLoginAccess(
    [{ registration_status: 'verified', payment: { payment_status: 'verified' } }],
    false
  );
  assert.equal(disabledUser.allowed, false);
  assert.equal(disabledUser.reason, 'disabled');
});

test('validateNik enforces 16 digits and computeDossierCompletion tracks 4 post-verification sections', () => {
  assert.equal(validateNik('3276012345678901').valid, true);
  assert.equal(validateNik('3276 0123 4567 8901').normalized, '3276012345678901');
  assert.equal(validateNik('12345').valid, false);

  const reg: RegistrationRecord = {
    id: 'r1',
    registration_number: 'PSB-2026-00001',
    parent_id: 'pp1',
    parent_user_id: 'u1',
    academic_year: '2026/2027',
    registration_path: 'Gelombang 1',
    procedure_contact: 'Keduanya',
    information_sources: ['Website Sekolah IAS Al-Jannah.'],
    other_information_source: '',
    student_name: 'Zayd',
    birth_place: 'Depok',
    birth_date: '2020-01-01',
    age: 6,
    age_label: '6 tahun 0 bulan',
    gender: 'Laki-laki',
    unit: 'SD',
    education_levels: ['Kelas 1'],
    student_address: 'Depok',
    special_needs: false,
    special_needs_description: '',
    previous_school: '',
    sibling_count: 1,
    is_transfer: false,
    transfer_previous_school: '',
    transfer_last_grade: '',
    transfer_reason: '',
    registration_status: 'verified',
    allow_parent_edit: false,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    student_extended: {
      nik: '3276012345678901',
      family_card_number: '3276019876543210',
      religion: 'Islam',
      child_order: 1,
    },
    health_profile: {
      blood_type: 'O',
      height_cm: 115,
      weight_kg: 21,
      immunization_status: 'Lengkap',
    },
    documents: [
      { id: 'd1', registration_id: 'r1', doc_type: 'pas_foto_siswa', doc_label: 'Pas Foto Siswa', file_path: 'f1.jpg', file_name: 'f1.jpg', file_mime: 'image/jpeg', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
      { id: 'd2', registration_id: 'r1', doc_type: 'kartu_keluarga', doc_label: 'Kartu Keluarga', file_path: 'f2.pdf', file_name: 'f2.pdf', file_mime: 'application/pdf', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
      { id: 'd3', registration_id: 'r1', doc_type: 'ktp_ayah', doc_label: 'KTP Ayah', file_path: 'f3.jpg', file_name: 'f3.jpg', file_mime: 'image/jpeg', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
      { id: 'd4', registration_id: 'r1', doc_type: 'ktp_ibu', doc_label: 'KTP Bunda', file_path: 'f4.jpg', file_name: 'f4.jpg', file_mime: 'image/jpeg', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
      { id: 'd5', registration_id: 'r1', doc_type: 'akta_kelahiran', doc_label: 'Akta Kelahiran', file_path: 'f5.pdf', file_name: 'f5.pdf', file_mime: 'application/pdf', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
      { id: 'd6', registration_id: 'r1', doc_type: 'surat_kesehatan', doc_label: 'Surat Kesehatan', file_path: 'f6.pdf', file_name: 'f6.pdf', file_mime: 'application/pdf', file_size: 1000, uploaded_at: '2026-11-20T00:00:00Z' },
    ],
  };

  assert.equal(isRegistrationVerified(reg), true);
  const partial = computeDossierCompletion(reg, null);
  assert.equal(partial.studentDone, true);
  assert.equal(partial.parentDone, false);
  assert.equal(partial.healthDone, true);
  assert.equal(partial.documentsDone, true);
  assert.equal(partial.percentage, 75);

  const parentProfile: ParentProfile = {
    id: 'pp1',
    user_id: 'u1',
    father_name: 'Bapak',
    mother_name: 'Ibu',
    father_phone: '081234567890',
    mother_phone: '081234567891',
    address: 'Depok',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    extended_profile: {
      father_nik: '3276010000000001',
      father_occupation: 'Karyawan',
      mother_nik: '3276010000000002',
      mother_occupation: 'Guru',
    },
  };
  const complete = computeDossierCompletion(reg, parentProfile);
  assert.equal(complete.percentage, 100);
  assert.equal(complete.missingItems.length, 0);
});


