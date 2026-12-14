export type EducationUnit = 'Pra Dasar' | 'SD' | 'SMP' | 'SMA';

export type PraDasarLevel = 'Toddler' | 'Playgroup' | 'TK A' | 'TK B' | 'Inklusi';

export type RegistrationPath =
  | 'Beasiswa Prestasi'
  | 'Early Bird'
  | 'Pindahan'
  | 'Gelombang 1'
  | 'Gelombang 2';

export type ProcedureContact = 'Ayah' | 'Bunda' | 'Keduanya';

export type Gender = 'Laki-laki' | 'Perempuan';

export type PaymentStatus =
  | 'unpaid'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export type RegistrationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'verified'
  | 'accepted'
  | 'rejected';

export type UserRole = 'parent' | 'admin';

export type PraDasarMultiFeeRule = 'highest' | 'sum_non_inclusion' | 'first';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface ParentExtendedProfile {
  father_nik?: string;
  father_birth_place?: string;
  father_birth_date?: string;
  father_education?: string;
  father_occupation?: string;
  father_workplace?: string;
  father_income?: string;
  father_email?: string;
  mother_nik?: string;
  mother_birth_place?: string;
  mother_birth_date?: string;
  mother_education?: string;
  mother_occupation?: string;
  mother_workplace?: string;
  mother_income?: string;
  mother_email?: string;
  emergency_contact_name?: string;
  emergency_contact_relation?: string;
  emergency_contact_phone?: string;
  updated_at?: string;
}

export interface StudentExtendedProfile {
  nik?: string;
  birth_certificate_number?: string;
  family_card_number?: string;
  child_order?: number;
  siblings_total?: number;
  religion?: string;
  citizenship?: string;
  daily_language?: string;
  living_with?: string;
  transportation?: string;
  distance_km?: string;
  travel_time_minutes?: string;
  hobbies?: string;
  aspirations?: string;
  updated_at?: string;
}

export interface StudentHealthProfile {
  blood_type?: 'A' | 'B' | 'AB' | 'O' | 'Belum Diketahui';
  rhesus?: '+' | '-' | 'Belum Diketahui';
  height_cm?: number | null;
  weight_kg?: number | null;
  head_circumference_cm?: number | null;
  vision_condition?: string;
  hearing_condition?: string;
  medical_history?: string;
  allergies?: string;
  immunization_status?: string;
  immunization_notes?: string;
  routine_medication?: string;
  dietary_restrictions?: string;
  special_medical_notes?: string;
  preferred_clinic_or_doctor?: string;
  health_insurance_number?: string;
  updated_at?: string;
}

export type StudentDocumentType =
  | 'pas_foto_siswa'
  | 'kartu_keluarga'
  | 'ktp_ayah'
  | 'ktp_ibu'
  | 'akta_kelahiran'
  | 'surat_kesehatan'
  | 'dokumen_pendukung';

export interface StudentDocumentItem {
  id: string;
  registration_id: string;
  doc_type: StudentDocumentType;
  doc_label: string;
  file_path: string;
  file_name: string;
  file_mime: string;
  file_size: number;
  uploaded_at: string;
}

export interface ParentProfile {
  id: string;
  user_id: string;
  father_name: string;
  mother_name: string;
  father_phone: string;
  mother_phone: string;
  address: string;
  extended_profile?: ParentExtendedProfile | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentStatusHistoryItem {
  id: string;
  payment_id: string;
  previous_status: PaymentStatus | null;
  new_status: PaymentStatus;
  notes: string | null;
  changed_by_name: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  registration_id: string;
  payment_number: string;
  payment_amount: number;
  base_fee_amount: number;
  inclusion_fee_amount: number;
  payment_method: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  proof_file_path: string | null;
  proof_file_name: string | null;
  proof_file_mime: string | null;
  payment_status: PaymentStatus;
  verified_by: string | null;
  verified_by_name?: string | null;
  verified_at: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  history?: PaymentStatusHistoryItem[];
}

export interface RegistrationRecord {
  id: string;
  registration_number: string;
  parent_id: string;
  parent_user_id: string;
  academic_year: string;
  registration_path: RegistrationPath;
  procedure_contact: ProcedureContact;
  information_sources: string[];
  other_information_source: string;
  student_name: string;
  birth_place: string;
  birth_date: string;
  age: number;
  age_label: string;
  gender: Gender;
  unit: EducationUnit;
  education_levels: string[];
  student_address: string;
  special_needs: boolean;
  special_needs_description: string;
  previous_school: string;
  sibling_count: number;
  is_transfer: boolean;
  transfer_previous_school: string;
  transfer_last_grade: string;
  transfer_reason: string;
  registration_status: RegistrationStatus;
  allow_parent_edit: boolean;
  created_at: string;
  updated_at: string;
  parent_profile?: ParentProfile;
  parent_email?: string;
  parent_username?: string;
  payment?: PaymentRecord;
  student_extended?: StudentExtendedProfile | null;
  health_profile?: StudentHealthProfile | null;
  documents?: StudentDocumentItem[];
  post_verification_completed?: boolean;
}

export interface SchoolSettings {
  id: string;
  academic_year: string;
  registration_open: boolean;
  registration_start: string;
  registration_end: string;
  available_paths: RegistrationPath[];
  pra_dasar_multi_fee_rule: PraDasarMultiFeeRule;
  bank_name: string;
  account_number: string;
  account_holder: string;
  unit_levels: Record<EducationUnit, string[]>;
  updated_at: string;
}

export interface SchoolQuota {
  id: string;
  academic_year: string;
  unit: EducationUnit;
  quota: number;
  updated_at: string;
}

export interface RegistrationFeeConfig {
  id: string;
  unit: EducationUnit;
  education_level: string;
  fee_amount: number;
  additional_inclusion_fee: number;
  academic_year: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  is_active: boolean;
  created_at: string;
}

export interface PublicQuotaStat {
  unit: EducationUnit;
  quota: number;
  verified_count: number;
  total_submitted_count: number;
  remaining_quota: number;
}

export interface PublicDashboardOverview {
  settings: SchoolSettings;
  quotas: PublicQuotaStat[];
  fees: RegistrationFeeConfig[];
  announcements: Announcement[];
  total_verified_registrants: number;
  total_submitted_registrants: number;
}

export interface RegistrationDraft {
  step: number;
  email: string;
  username: string;
  registration_path: RegistrationPath;
  procedure_contact: ProcedureContact;
  information_sources: string[];
  other_information_source: string;
  student_name: string;
  birth_place: string;
  birth_date: string;
  gender: Gender;
  unit: EducationUnit;
  education_levels: string[];
  student_address: string;
  special_needs: boolean;
  special_needs_description: string;
  previous_school: string;
  sibling_count: number;
  is_transfer: boolean;
  transfer_previous_school: string;
  transfer_last_grade: string;
  transfer_reason: string;
  father_name: string;
  father_phone: string;
  mother_name: string;
  mother_phone: string;
  saved_at: string;
}

export interface FeeBreakdown {
  baseFee: number;
  inclusionFee: number;
  totalFee: number;
  items: Array<{ label: string; amount: number }>;
  note: string;
}

export type SupabaseTestStatus = 'untested' | 'connected' | 'schema_missing' | 'error';

export interface SupabaseConnectionConfig {
  supabase_url: string;
  supabase_anon_key: string;
  project_label: string;
  runtime_enabled: boolean;
  last_tested_at: string | null;
  last_test_status: SupabaseTestStatus;
  last_test_message: string;
  updated_at: string;
}

export interface AcademicYearSummary {
  academic_year: string;
  is_current: boolean;
  registrations_count: number;
  verified_count: number;
  payments_count: number;
  quotas_count: number;
  fees_count: number;
}

export interface SqlQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  executionMs: number;
  notice?: string;
}

export interface BackupLogEntry {
  id: string;
  academic_year: string;
  format: 'json' | 'sql' | 'csv';
  filename: string;
  record_count: number;
  created_at: string;
  created_by: string;
}
