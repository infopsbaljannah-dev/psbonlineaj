import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeFromBirthDate,
  calculateRegistrationFee,
  evaluateParentLoginAccess,
  exportRegistrationsToCSV,
  formatCurrencyIDR,
  formatRegistrationNumber,
  isOfficialPaidReceipt,
  validateIndonesianPhone,
  validatePassword,
  validateUploadFile,
  validateUsername,
} from './psbLogic';
import type { RegistrationFeeConfig, RegistrationRecord } from '../types/psb';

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

