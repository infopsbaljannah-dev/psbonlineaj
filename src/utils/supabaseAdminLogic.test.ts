import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcademicYearJsonBackup,
  evaluateReadOnlySql,
  extractSupabaseProjectRef,
  filterBackupDatasetByAcademicYear,
  generateAcademicYearSqlBackup,
  validateSupabaseUrl,
} from './supabaseAdminLogic';
import type {
  Announcement,
  ParentProfile,
  PaymentRecord,
  PaymentStatusHistoryItem,
  RegistrationFeeConfig,
  RegistrationRecord,
  SchoolQuota,
  SchoolSettings,
  UserProfile,
} from '../types/psb';

test('validateSupabaseUrl accepts valid https Supabase URLs and blocks unsafe local/http URLs', () => {
  const ok = validateSupabaseUrl('https://xyzproject123.supabase.co/');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'https://xyzproject123.supabase.co');
  assert.equal(extractSupabaseProjectRef(ok.normalized), 'xyzproject123');

  assert.equal(validateSupabaseUrl('http://xyzproject123.supabase.co').valid, false);
  assert.equal(validateSupabaseUrl('https://127.0.0.1:54321').valid, false);
  assert.equal(validateSupabaseUrl('https://localhost').valid, false);
  assert.equal(validateSupabaseUrl('https://192.168.1.10').valid, false);
});

test('evaluateReadOnlySql runs SELECT queries with WHERE/ORDER/LIMIT and blocks mutations', () => {
  const tables = {
    registrations: [
      {
        registration_number: 'PSB-2026-00001',
        student_name: 'Zayd',
        unit: 'Pra Dasar',
        academic_year: '2026/2027',
      },
      {
        registration_number: 'PSB-2026-00002',
        student_name: 'Maryam',
        unit: 'SD',
        academic_year: '2026/2027',
      },
      {
        registration_number: 'PSB-2025-00010',
        student_name: 'Ali',
        unit: 'SD',
        academic_year: '2025/2026',
      },
    ],
  };

  const res = evaluateReadOnlySql(
    "SELECT registration_number, student_name FROM registrations WHERE academic_year = '2026/2027' AND unit = 'SD' ORDER BY registration_number DESC LIMIT 10;",
    tables
  );
  assert.equal(res.rowCount, 1);
  assert.deepEqual(res.columns, ['registration_number', 'student_name']);
  assert.equal(res.rows[0].student_name, 'Maryam');

  assert.throws(() => evaluateReadOnlySql('DELETE FROM registrations;', tables));
  assert.throws(() => evaluateReadOnlySql('SELECT * FROM registrations; DROP TABLE registrations;', tables));
});

test('academic year backup filters strictly by academic_year and escapes SQL safely', () => {
  const settings: SchoolSettings = {
    id: 's1',
    academic_year: '2026/2027',
    registration_open: true,
    registration_start: '2026-09-01',
    registration_end: '2027-06-30',
    available_paths: ['Gelombang 1'],
    pra_dasar_multi_fee_rule: 'highest',
    bank_name: 'BSI',
    account_number: '7325237621',
    account_holder: 'Yayasan Masdalifah',
    unit_levels: {
      'Pra Dasar': ['TK A'],
      SD: ['Kelas 1'],
      SMP: ['Kelas 7'],
      SMA: ['Kelas 10'],
    },
    updated_at: '2026-11-01T00:00:00Z',
  };

  const quotas: SchoolQuota[] = [
    { id: 'q1', academic_year: '2026/2027', unit: 'SD', quota: 112, updated_at: '2026-11-01T00:00:00Z' },
    { id: 'q2', academic_year: '2025/2026', unit: 'SD', quota: 90, updated_at: '2025-11-01T00:00:00Z' },
  ];

  const fees: RegistrationFeeConfig[] = [
    { id: 'f1', unit: 'SD', education_level: 'Kelas 1', fee_amount: 800000, additional_inclusion_fee: 200000, academic_year: '2026/2027' },
    { id: 'f2', unit: 'SD', education_level: 'Kelas 1', fee_amount: 750000, additional_inclusion_fee: 200000, academic_year: '2025/2026' },
  ];

  const announcements: Announcement[] = [];
  const parentProfiles: ParentProfile[] = [
    {
      id: 'pp1',
      user_id: 'u1',
      father_name: 'Ahmad',
      mother_name: 'Siti',
      father_phone: '081234567890',
      mother_phone: '081234567891',
      address: 'Cibubur',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
  ];

  const registrations: RegistrationRecord[] = [
    {
      id: 'r1',
      registration_number: 'PSB-2026-00001',
      parent_id: 'pp1',
      parent_user_id: 'u1',
      academic_year: '2026/2027',
      registration_path: 'Gelombang 1',
      procedure_contact: 'Keduanya',
      information_sources: ['Website'],
      other_information_source: '',
      student_name: "Aisyah O'Connor",
      birth_place: 'Depok',
      birth_date: '2019-02-02',
      age: 7,
      age_label: '7 tahun 9 bulan',
      gender: 'Perempuan',
      unit: 'SD',
      education_levels: ['Kelas 1'],
      student_address: 'Cibubur',
      special_needs: false,
      special_needs_description: '',
      previous_school: 'TK',
      sibling_count: 0,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'verified',
      allow_parent_edit: false,
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-10T00:00:00Z',
    },
    {
      id: 'r2',
      registration_number: 'PSB-2025-00001',
      parent_id: 'pp1',
      parent_user_id: 'u1',
      academic_year: '2025/2026',
      registration_path: 'Gelombang 1',
      procedure_contact: 'Ayah',
      information_sources: ['Website'],
      other_information_source: '',
      student_name: 'Siswa Tahun Lalu',
      birth_place: 'Depok',
      birth_date: '2018-02-02',
      age: 8,
      age_label: '8 tahun',
      gender: 'Laki-laki',
      unit: 'SD',
      education_levels: ['Kelas 1'],
      student_address: 'Cibubur',
      special_needs: false,
      special_needs_description: '',
      previous_school: 'TK',
      sibling_count: 0,
      is_transfer: false,
      transfer_previous_school: '',
      transfer_last_grade: '',
      transfer_reason: '',
      registration_status: 'verified',
      allow_parent_edit: false,
      created_at: '2025-11-10T00:00:00Z',
      updated_at: '2025-11-10T00:00:00Z',
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'p1',
      registration_id: 'r1',
      payment_number: 'INV-PSB-2026-00001',
      payment_amount: 800000,
      base_fee_amount: 800000,
      inclusion_fee_amount: 0,
      payment_method: 'Transfer Bank',
      bank_name: 'BSI',
      account_number: '7325237621',
      account_holder: 'Yayasan Masdalifah',
      proof_file_path: null,
      proof_file_name: null,
      proof_file_mime: null,
      payment_status: 'verified',
      verified_by: 'admin',
      verified_at: '2026-11-11T00:00:00Z',
      admin_notes: 'OK',
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-11T00:00:00Z',
    },
  ];
  const paymentHistory: PaymentStatusHistoryItem[] = [];
  const users: UserProfile[] = [
    { id: 'u1', email: 'ortu@example.com', username: 'ortu1', role: 'parent', is_active: true, created_at: '2026-11-01T00:00:00Z' },
  ];

  const ds = filterBackupDatasetByAcademicYear(
    '2026/2027',
    { settings, quotas, fees, announcements, parentProfiles, registrations, payments, paymentHistory, users },
    'admin psb aj'
  );

  assert.equal(ds.registrations.length, 1);
  assert.equal(ds.registrations[0].registration_number, 'PSB-2026-00001');
  assert.equal(ds.quotas.length, 1);
  assert.equal(ds.fees.length, 1);

  const json = JSON.parse(buildAcademicYearJsonBackup(ds));
  assert.equal(json.academic_year, '2026/2027');
  assert.equal(json.summary.registrations, 1);

  const sql = generateAcademicYearSqlBackup(ds);
  assert.ok(sql.includes("Aisyah O''Connor"));
  assert.ok(!sql.includes('Siswa Tahun Lalu'));
});
