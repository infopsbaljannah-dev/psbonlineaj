import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FilePlus2,
  HeartPulse,
  Loader2,
  Save,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { psbService } from '../services/psbService';
import type {
  ParentExtendedProfile,
  ParentProfile,
  RegistrationRecord,
  StudentDocumentItem,
  StudentDocumentType,
  StudentExtendedProfile,
  StudentHealthProfile,
} from '../types/psb';
import {
  computeDossierCompletion,
  isRegistrationVerified,
  STANDARD_DOCUMENT_SLOTS,
  validateIndonesianPhone,
  validateNik,
  validateUploadFile,
} from '../utils/psbLogic';

type DossierSubTab = 'siswa' | 'ortu' | 'kesehatan' | 'dokumen';

interface ParentDossierPanelProps {
  registrations: RegistrationRecord[];
  parentProfile: ParentProfile | null;
  token: string | null;
  onRegistrationUpdated: (updatedReg: RegistrationRecord, updatedParent?: ParentProfile | null) => void;
  onPreviewDocument: (doc: {
    filePath: string;
    fileName: string;
    fileMime: string;
    title: string;
  }) => void;
}

const EDUCATION_OPTIONS = ['SD/Sederajat', 'SMP/Sederajat', 'SMA/SMK', 'D3', 'S1', 'S2', 'S3', 'Lainnya'];
const INCOME_OPTIONS = [
  'Di bawah Rp5.000.000',
  'Rp5.000.000 - Rp10.000.000',
  'Rp10.000.001 - Rp20.000.000',
  'Di atas Rp20.000.000',
];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ParentDossierPanel({
  registrations,
  parentProfile,
  token,
  onRegistrationUpdated,
  onPreviewDocument,
}: ParentDossierPanelProps) {
  const { showToast } = useToast();

  const [selectedRegId, setSelectedRegId] = useState<string>('');
  const [subTab, setSubTab] = useState<DossierSubTab>('siswa');
  const [savingDossier, setSavingDossier] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [customDocLabel, setCustomDocLabel] = useState('');

  // Select default registration (prefer verified)
  useEffect(() => {
    if (registrations.length === 0) {
      setSelectedRegId('');
      return;
    }
    setSelectedRegId((prev) => {
      if (prev && registrations.some((r) => r.id === prev)) return prev;
      const verified = registrations.find((r) => isRegistrationVerified(r));
      return verified ? verified.id : registrations[0].id;
    });
  }, [registrations]);

  const selectedReg = useMemo(
    () => registrations.find((r) => r.id === selectedRegId) || null,
    [registrations, selectedRegId]
  );

  // Student Extended Form State
  const [studentExt, setStudentExt] = useState<StudentExtendedProfile>({});
  // Parent Basic & Extended Form State
  const [fatherName, setFatherName] = useState('');
  const [fatherPhone, setFatherPhone] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherPhone, setMotherPhone] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [parentExt, setParentExt] = useState<ParentExtendedProfile>({});
  // Health Profile State
  const [health, setHealth] = useState<StudentHealthProfile>({});

  // Hydrate form when registration or parentProfile changes
  useEffect(() => {
    if (!selectedReg) return;
    const se = selectedReg.student_extended || {};
    setStudentExt({
      nik: se.nik || '',
      birth_certificate_number: se.birth_certificate_number || '',
      family_card_number: se.family_card_number || '',
      child_order: se.child_order ?? 1,
      siblings_total: se.siblings_total ?? (selectedReg.sibling_count + 1 || 1),
      religion: se.religion || 'Islam',
      citizenship: se.citizenship || 'WNI',
      daily_language: se.daily_language || 'Bahasa Indonesia',
      living_with: se.living_with || 'Orang Tua Kandung',
      transportation: se.transportation || 'Antar Jemput Pribadi',
      distance_km: se.distance_km || '',
      travel_time_minutes: se.travel_time_minutes || '',
      hobbies: se.hobbies || '',
      aspirations: se.aspirations || '',
    });

    const hp = selectedReg.health_profile || {};
    setHealth({
      blood_type: hp.blood_type || 'Belum Diketahui',
      rhesus: hp.rhesus || 'Belum Diketahui',
      height_cm: hp.height_cm ?? null,
      weight_kg: hp.weight_kg ?? null,
      head_circumference_cm: hp.head_circumference_cm ?? null,
      vision_condition: hp.vision_condition || 'Normal',
      hearing_condition: hp.hearing_condition || 'Normal',
      medical_history: hp.medical_history || '',
      allergies: hp.allergies || '',
      immunization_status: hp.immunization_status || 'Lengkap',
      immunization_notes: hp.immunization_notes || '',
      routine_medication: hp.routine_medication || '',
      dietary_restrictions: hp.dietary_restrictions || '',
      special_medical_notes: hp.special_medical_notes || '',
      preferred_clinic_or_doctor: hp.preferred_clinic_or_doctor || '',
      health_insurance_number: hp.health_insurance_number || '',
    });
  }, [selectedReg]);

  useEffect(() => {
    const pp = parentProfile || selectedReg?.parent_profile || null;
    if (!pp) return;
    setFatherName(pp.father_name || '');
    setFatherPhone(pp.father_phone || '');
    setMotherName(pp.mother_name || '');
    setMotherPhone(pp.mother_phone || '');
    setHomeAddress(pp.address || selectedReg?.student_address || '');
    const pe = pp.extended_profile || {};
    setParentExt({
      father_nik: pe.father_nik || '',
      father_birth_place: pe.father_birth_place || '',
      father_birth_date: pe.father_birth_date || '',
      father_education: pe.father_education || 'S1',
      father_occupation: pe.father_occupation || '',
      father_workplace: pe.father_workplace || '',
      father_income: pe.father_income || 'Rp5.000.000 - Rp10.000.000',
      father_email: pe.father_email || '',
      mother_nik: pe.mother_nik || '',
      mother_birth_place: pe.mother_birth_place || '',
      mother_birth_date: pe.mother_birth_date || '',
      mother_education: pe.mother_education || 'S1',
      mother_occupation: pe.mother_occupation || '',
      mother_workplace: pe.mother_workplace || '',
      mother_income: pe.mother_income || 'Rp5.000.000 - Rp10.000.000',
      mother_email: pe.mother_email || '',
      emergency_contact_name: pe.emergency_contact_name || '',
      emergency_contact_relation: pe.emergency_contact_relation || '',
      emergency_contact_phone: pe.emergency_contact_phone || '',
    });
  }, [parentProfile, selectedReg]);

  if (registrations.length === 0 || !selectedReg) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center dark:border-stone-800 dark:bg-[#121D17]">
        <p className="text-base font-semibold text-stone-900 dark:text-stone-100">
          Belum Ada Data Pendaftaran Calon Siswa
        </p>
        <p className="mt-1.5 text-sm text-stone-500">
          Silakan selesaikan pendaftaran awal terlebih dahulu sebelum melengkapi data lanjutan.
        </p>
      </div>
    );
  }

  const verified = isRegistrationVerified(selectedReg);
  const completion = computeDossierCompletion(selectedReg, parentProfile);
  const docs = selectedReg.documents || [];
  const supportingDocs = docs.filter((d) => d.doc_type === 'dokumen_pendukung');

  const handleSaveDossier = async (e: React.FormEvent, sectionLabel: string) => {
    e.preventDefault();
    if (!token || !verified) return;

    if (studentExt.nik?.trim()) {
      const check = validateNik(studentExt.nik);
      if (!check.valid) {
        showToast('NIK Siswa tidak valid', check.error, 'error');
        return;
      }
    }
    if (studentExt.family_card_number?.trim()) {
      const check = validateNik(studentExt.family_card_number);
      if (!check.valid) {
        showToast('Nomor KK tidak valid', check.error, 'error');
        return;
      }
    }
    if (parentExt.father_nik?.trim()) {
      const check = validateNik(parentExt.father_nik);
      if (!check.valid) {
        showToast('NIK Ayah tidak valid', check.error, 'error');
        return;
      }
    }
    if (parentExt.mother_nik?.trim()) {
      const check = validateNik(parentExt.mother_nik);
      if (!check.valid) {
        showToast('NIK Bunda/Ibu tidak valid', check.error, 'error');
        return;
      }
    }
    if (fatherPhone.trim()) {
      const fp = validateIndonesianPhone(fatherPhone);
      if (!fp.valid) {
        showToast('Nomor Telepon Ayah tidak valid', fp.error, 'error');
        return;
      }
    }
    if (motherPhone.trim()) {
      const mp = validateIndonesianPhone(motherPhone);
      if (!mp.valid) {
        showToast('Nomor Telepon Bunda tidak valid', mp.error, 'error');
        return;
      }
    }
    if (parentExt.emergency_contact_phone?.trim()) {
      const em = validateIndonesianPhone(parentExt.emergency_contact_phone);
      if (!em.valid) {
        showToast('Nomor Kontak Darurat tidak valid', em.error, 'error');
        return;
      }
    }

    setSavingDossier(true);
    try {
      const res = await psbService.savePostVerificationDossier(token, selectedReg.id, {
        student_extended: studentExt,
        parent_extended: parentExt,
        health_profile: health,
        parent_basic: {
          father_name: fatherName.trim(),
          mother_name: motherName.trim(),
          father_phone: fatherPhone.trim(),
          mother_phone: motherPhone.trim(),
          address: homeAddress.trim(),
        },
      });
      onRegistrationUpdated(res.registration, res.parentProfile);
      showToast(`${sectionLabel} tersimpan`, 'Data kelengkapan berhasil diperbarui.', 'success');
    } catch (err) {
      showToast(
        `Gagal menyimpan ${sectionLabel.toLowerCase()}`,
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setSavingDossier(false);
    }
  };

  const handleUploadDocument = async (
    docType: StudentDocumentType,
    docLabel: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token || !verified) return;

    const v = validateUploadFile({ name: file.name, type: file.type, size: file.size });
    if (!v.valid) {
      showToast('File tidak valid', v.error, 'error');
      return;
    }

    const finalLabel =
      docType === 'dokumen_pendukung'
        ? customDocLabel.trim() || file.name.replace(/\.[^/.]+$/, '')
        : docLabel;

    setUploadingSlot(docType);
    try {
      const uploaded = await psbService.uploadStudentDocument(file, token);
      const res = await psbService.saveStudentDocument(token, selectedReg.id, {
        doc_type: docType,
        doc_label: finalLabel,
        file_path: uploaded.filePath,
        file_name: uploaded.fileName,
        file_mime: uploaded.fileMime,
        file_size: uploaded.fileSize,
      });
      if (docType === 'dokumen_pendukung') {
        setCustomDocLabel('');
      }
      onRegistrationUpdated(res.registration);
      showToast('Dokumen berhasil diunggah', `${finalLabel} (${uploaded.fileName}) tersimpan.`, 'success');
    } catch (err) {
      showToast('Upload dokumen gagal', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDeleteDocument = async (doc: StudentDocumentItem) => {
    if (!token || !verified) return;
    setDeletingDocId(doc.id);
    try {
      const res = await psbService.deleteStudentDocument(token, selectedReg.id, doc.id);
      onRegistrationUpdated(res.registration);
      showToast('Dokumen dihapus', `${doc.doc_label} telah dihapus.`, 'info');
    } catch (err) {
      showToast('Gagal menghapus dokumen', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setDeletingDocId(null);
    }
  };

  const subTabs: Array<{
    id: DossierSubTab;
    label: string;
    done: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'siswa', label: '1. Profil Lengkap Siswa', done: completion.studentDone, icon: UserCheck },
    { id: 'ortu', label: '2. Data Lengkap Orang Tua', done: completion.parentDone, icon: Users },
    { id: 'kesehatan', label: '3. Data Kesehatan Siswa', done: completion.healthDone, icon: HeartPulse },
    { id: 'dokumen', label: '4. Upload Berkas & Dokumen', done: completion.documentsDone, icon: FileCheck2 },
  ];

  return (
    <div className="space-y-6">
      {/* Child Selector + Completion Overview */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              Pemberkasan Pasca Verifikasi
            </p>
            <h2 className="mt-1 text-xl font-bold text-stone-950 dark:text-stone-50">
              {selectedReg.student_name}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-mono-tabular font-semibold">{selectedReg.registration_number}</span> · Unit{' '}
              {selectedReg.unit} ({selectedReg.education_levels.join(', ')})
            </p>
          </div>

          {registrations.length > 1 && (
            <div className="min-w-[240px]">
              <label htmlFor="dossier-child-select" className="mb-1 block text-xs font-medium text-stone-500">
                Pilih Calon Siswa
              </label>
              <select
                id="dossier-child-select"
                value={selectedReg.id}
                onChange={(e) => setSelectedRegId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-[#0B120E]"
              >
                {registrations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.student_name} ({r.registration_number})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Progress Bar */}
        <div className="mt-5 border-t border-stone-100 pt-4 dark:border-stone-800">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-700 dark:text-stone-200">
              Progres Kelengkapan Data & Dokumen ({completion.completedSections}/{completion.totalSections} bagian)
            </span>
            <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">
              {completion.percentage}%
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
            <div
              className="h-full rounded-full bg-emerald-700 transition-all duration-300 dark:bg-emerald-500"
              style={{ width: `${completion.percentage}%` }}
            />
          </div>
          {completion.missingItems.length > 0 ? (
            <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
              Belum lengkap: {completion.missingItems.join(' · ')}
            </p>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>Seluruh profil lengkap siswa, data orang tua, kesehatan, dan 6 berkas wajib sudah lengkap.</span>
            </p>
          )}
        </div>
      </div>

      {/* Verification Lock Notice if this specific child registration is not verified yet */}
      {!verified && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="text-sm font-bold">Menunggu Verifikasi Pendaftaran Anak Ini</p>
            <p className="mt-1 leading-relaxed">
              Pengisian profil lengkap siswa, data lengkap orang tua, data kesehatan, serta unggah berkas persyaratan untuk{' '}
              <strong>{selectedReg.student_name}</strong> akan terbuka otomatis setelah pendaftaran/pembayaran anak ini diverifikasi oleh administrator.
            </p>
          </div>
        </div>
      )}

      {/* Sub-Tabs Navigation */}
      <div
        role="tablist"
        aria-label="Bagian Kelengkapan Data Pasca Verifikasi"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-xs font-semibold transition-colors ${
                active
                  ? 'border-emerald-800 bg-emerald-800 text-white dark:border-emerald-600 dark:bg-emerald-700'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-800 dark:bg-[#121D17] dark:text-stone-200 dark:hover:bg-stone-800/70'
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </span>
              {tab.done && (
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-600 dark:text-emerald-400'}`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: PROFIL LENGKAP SISWA */}
      {subTab === 'siswa' && (
        <form
          onSubmit={(e) => handleSaveDossier(e, 'Profil Lengkap Siswa')}
          className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
        >
          <div>
            <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
              Profil Lengkap Calon Siswa
            </h3>
            <p className="mt-1 text-xs text-stone-500">
              Lengkapi identitas kependudukan, tempat tinggal, dan kebiasaan belajar calon siswa.
            </p>
          </div>

          <fieldset disabled={!verified} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 disabled:opacity-60">
            <div>
              <label htmlFor="s-nik" className="mb-1 block text-xs font-medium">
                NIK Siswa (16 Digit) *
              </label>
              <input
                id="s-nik"
                type="text"
                inputMode="numeric"
                maxLength={16}
                required
                placeholder="Contoh: 3275011204210001"
                value={studentExt.nik || ''}
                onChange={(e) => setStudentExt({ ...studentExt, nik: e.target.value.replace(/\D/g, '') })}
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-kk" className="mb-1 block text-xs font-medium">
                Nomor Kartu Keluarga (KK) (16 Digit) *
              </label>
              <input
                id="s-kk"
                type="text"
                inputMode="numeric"
                maxLength={16}
                required
                placeholder="16 digit nomor KK"
                value={studentExt.family_card_number || ''}
                onChange={(e) =>
                  setStudentExt({ ...studentExt, family_card_number: e.target.value.replace(/\D/g, '') })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-akta" className="mb-1 block text-xs font-medium">
                Nomor Registrasi Akta Kelahiran
              </label>
              <input
                id="s-akta"
                type="text"
                placeholder="Contoh: 3275-LU-12042021-0008"
                value={studentExt.birth_certificate_number || ''}
                onChange={(e) =>
                  setStudentExt({ ...studentExt, birth_certificate_number: e.target.value })
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-child-order" className="mb-1 block text-xs font-medium">
                Anak Ke- *
              </label>
              <input
                id="s-child-order"
                type="number"
                min={1}
                max={20}
                required
                value={studentExt.child_order ?? 1}
                onChange={(e) =>
                  setStudentExt({ ...studentExt, child_order: Math.max(1, Number(e.target.value)) })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-siblings" className="mb-1 block text-xs font-medium">
                Jumlah Saudara (Total Anak)
              </label>
              <input
                id="s-siblings"
                type="number"
                min={1}
                max={20}
                value={studentExt.siblings_total ?? 1}
                onChange={(e) =>
                  setStudentExt({ ...studentExt, siblings_total: Math.max(1, Number(e.target.value)) })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-religion" className="mb-1 block text-xs font-medium">
                Agama *
              </label>
              <select
                id="s-religion"
                value={studentExt.religion || 'Islam'}
                onChange={(e) => setStudentExt({ ...studentExt, religion: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Islam">Islam</option>
                <option value="Kristen">Kristen</option>
                <option value="Katolik">Katolik</option>
                <option value="Hindu">Hindu</option>
                <option value="Buddha">Buddha</option>
                <option value="Konghucu">Konghucu</option>
              </select>
            </div>

            <div>
              <label htmlFor="s-citizenship" className="mb-1 block text-xs font-medium">
                Kewarganegaraan
              </label>
              <select
                id="s-citizenship"
                value={studentExt.citizenship || 'WNI'}
                onChange={(e) => setStudentExt({ ...studentExt, citizenship: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="WNI">WNI (Warga Negara Indonesia)</option>
                <option value="WNA">WNA (Warga Negara Asing)</option>
              </select>
            </div>

            <div>
              <label htmlFor="s-lang" className="mb-1 block text-xs font-medium">
                Bahasa Sehari-hari di Rumah
              </label>
              <input
                id="s-lang"
                type="text"
                value={studentExt.daily_language || ''}
                onChange={(e) => setStudentExt({ ...studentExt, daily_language: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-living" className="mb-1 block text-xs font-medium">
                Tinggal Bersama
              </label>
              <select
                id="s-living"
                value={studentExt.living_with || 'Orang Tua Kandung'}
                onChange={(e) => setStudentExt({ ...studentExt, living_with: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Orang Tua Kandung">Orang Tua Kandung</option>
                <option value="Wali">Wali</option>
                <option value="Keluarga Besar">Keluarga Besar (Kakek/Nenek/Paman/Bibi)</option>
              </select>
            </div>

            <div>
              <label htmlFor="s-transport" className="mb-1 block text-xs font-medium">
                Moda Transportasi ke Sekolah
              </label>
              <select
                id="s-transport"
                value={studentExt.transportation || 'Antar Jemput Pribadi'}
                onChange={(e) => setStudentExt({ ...studentExt, transportation: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Antar Jemput Pribadi">Antar Jemput Kendaraan Pribadi</option>
                <option value="Jemputan Sekolah">Layanan Jemputan Sekolah</option>
                <option value="Jalan Kaki">Jalan Kaki</option>
                <option value="Transportasi Umum">Transportasi Umum</option>
              </select>
            </div>

            <div>
              <label htmlFor="s-dist" className="mb-1 block text-xs font-medium">
                Jarak Rumah ke Sekolah (km)
              </label>
              <input
                id="s-dist"
                type="text"
                placeholder="Contoh: 3.5 km"
                value={studentExt.distance_km || ''}
                onChange={(e) => setStudentExt({ ...studentExt, distance_km: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-time" className="mb-1 block text-xs font-medium">
                Perkiraan Waktu Tempuh (menit)
              </label>
              <input
                id="s-time"
                type="text"
                placeholder="Contoh: 15 menit"
                value={studentExt.travel_time_minutes || ''}
                onChange={(e) =>
                  setStudentExt({ ...studentExt, travel_time_minutes: e.target.value })
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="s-hobby" className="mb-1 block text-xs font-medium">
                Hobi / Minat Bakat
              </label>
              <input
                id="s-hobby"
                type="text"
                placeholder="Contoh: Membaca, Sepak Bola, Melukis"
                value={studentExt.hobbies || ''}
                onChange={(e) => setStudentExt({ ...studentExt, hobbies: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="s-asp" className="mb-1 block text-xs font-medium">
                Cita-cita / Karakter Unggulan Anak
              </label>
              <input
                id="s-asp"
                type="text"
                placeholder="Contoh: Hafidz Qur'an & Dokter"
                value={studentExt.aspirations || ''}
                onChange={(e) => setStudentExt({ ...studentExt, aspirations: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
          </fieldset>

          <div className="flex justify-end border-t border-stone-100 pt-4 dark:border-stone-800">
            <button
              type="submit"
              disabled={!verified || savingDossier}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {savingDossier ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Simpan Profil Lengkap Siswa</span>
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 2: DATA LENGKAP ORANG TUA */}
      {subTab === 'ortu' && (
        <form
          onSubmit={(e) => handleSaveDossier(e, 'Data Lengkap Orang Tua')}
          className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
        >
          <div>
            <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
              Data Lengkap Orang Tua & Kontak Darurat
            </h3>
            <p className="mt-1 text-xs text-stone-500">
              Data Ayah, Bunda/Ibu, alamat domisili, serta kontak darurat untuk administrasi dapodik & komunikasi sekolah.
            </p>
          </div>

          <fieldset disabled={!verified} className="space-y-6 disabled:opacity-60">
            {/* DATA AYAH */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-400">Data Lengkap Ayah</h4>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="p-f-name" className="mb-1 block text-xs font-medium">Nama Lengkap Ayah *</label>
                  <input
                    id="p-f-name"
                    type="text"
                    required
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-nik" className="mb-1 block text-xs font-medium">NIK Ayah (16 Digit) *</label>
                  <input
                    id="p-f-nik"
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    required
                    placeholder="16 digit NIK sesuai KTP"
                    value={parentExt.father_nik || ''}
                    onChange={(e) => setParentExt({ ...parentExt, father_nik: e.target.value.replace(/\D/g, '') })}
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-phone" className="mb-1 block text-xs font-medium">No. HP / WhatsApp Ayah *</label>
                  <input
                    id="p-f-phone"
                    type="tel"
                    required
                    value={fatherPhone}
                    onChange={(e) => setFatherPhone(e.target.value)}
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-bplace" className="mb-1 block text-xs font-medium">Tempat Lahir Ayah</label>
                  <input
                    id="p-f-bplace"
                    type="text"
                    value={parentExt.father_birth_place || ''}
                    onChange={(e) => setParentExt({ ...parentExt, father_birth_place: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-bdate" className="mb-1 block text-xs font-medium">Tanggal Lahir Ayah</label>
                  <input
                    id="p-f-bdate"
                    type="date"
                    value={parentExt.father_birth_date || ''}
                    onChange={(e) => setParentExt({ ...parentExt, father_birth_date: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-edu" className="mb-1 block text-xs font-medium">Pendidikan Terakhir Ayah</label>
                  <select
                    id="p-f-edu"
                    value={parentExt.father_education || 'S1'}
                    onChange={(e) => setParentExt({ ...parentExt, father_education: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  >
                    {EDUCATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-f-occ" className="mb-1 block text-xs font-medium">Pekerjaan Ayah *</label>
                  <input
                    id="p-f-occ"
                    type="text"
                    required
                    placeholder="Contoh: Karyawan Swasta / Dokter / Wirausaha"
                    value={parentExt.father_occupation || ''}
                    onChange={(e) => setParentExt({ ...parentExt, father_occupation: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-work" className="mb-1 block text-xs font-medium">Nama Instansi / Kantor Ayah</label>
                  <input
                    id="p-f-work"
                    type="text"
                    value={parentExt.father_workplace || ''}
                    onChange={(e) => setParentExt({ ...parentExt, father_workplace: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-f-inc" className="mb-1 block text-xs font-medium">Penghasilan Per Bulan</label>
                  <select
                    id="p-f-inc"
                    value={parentExt.father_income || INCOME_OPTIONS[1]}
                    onChange={(e) => setParentExt({ ...parentExt, father_income: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  >
                    {INCOME_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* DATA BUNDA / IBU */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-400">Data Lengkap Bunda / Ibu</h4>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="p-m-name" className="mb-1 block text-xs font-medium">Nama Lengkap Bunda/Ibu *</label>
                  <input
                    id="p-m-name"
                    type="text"
                    required
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-nik" className="mb-1 block text-xs font-medium">NIK Bunda/Ibu (16 Digit) *</label>
                  <input
                    id="p-m-nik"
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    required
                    placeholder="16 digit NIK sesuai KTP"
                    value={parentExt.mother_nik || ''}
                    onChange={(e) => setParentExt({ ...parentExt, mother_nik: e.target.value.replace(/\D/g, '') })}
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-phone" className="mb-1 block text-xs font-medium">No. HP / WhatsApp Bunda *</label>
                  <input
                    id="p-m-phone"
                    type="tel"
                    required
                    value={motherPhone}
                    onChange={(e) => setMotherPhone(e.target.value)}
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-bplace" className="mb-1 block text-xs font-medium">Tempat Lahir Bunda</label>
                  <input
                    id="p-m-bplace"
                    type="text"
                    value={parentExt.mother_birth_place || ''}
                    onChange={(e) => setParentExt({ ...parentExt, mother_birth_place: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-bdate" className="mb-1 block text-xs font-medium">Tanggal Lahir Bunda</label>
                  <input
                    id="p-m-bdate"
                    type="date"
                    value={parentExt.mother_birth_date || ''}
                    onChange={(e) => setParentExt({ ...parentExt, mother_birth_date: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-edu" className="mb-1 block text-xs font-medium">Pendidikan Terakhir Bunda</label>
                  <select
                    id="p-m-edu"
                    value={parentExt.mother_education || 'S1'}
                    onChange={(e) => setParentExt({ ...parentExt, mother_education: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  >
                    {EDUCATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-m-occ" className="mb-1 block text-xs font-medium">Pekerjaan Bunda/Ibu *</label>
                  <input
                    id="p-m-occ"
                    type="text"
                    required
                    placeholder="Contoh: Ibu Rumah Tangga / Guru / Dokter"
                    value={parentExt.mother_occupation || ''}
                    onChange={(e) => setParentExt({ ...parentExt, mother_occupation: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-work" className="mb-1 block text-xs font-medium">Nama Instansi / Kantor Bunda</label>
                  <input
                    id="p-m-work"
                    type="text"
                    value={parentExt.mother_workplace || ''}
                    onChange={(e) => setParentExt({ ...parentExt, mother_workplace: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-m-inc" className="mb-1 block text-xs font-medium">Penghasilan Per Bulan</label>
                  <select
                    id="p-m-inc"
                    value={parentExt.mother_income || INCOME_OPTIONS[0]}
                    onChange={(e) => setParentExt({ ...parentExt, mother_income: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  >
                    {INCOME_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* DOMISILI & KONTAK DARURAT */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-400">Alamat Domisili & Kontak Darurat</h4>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label htmlFor="p-addr" className="mb-1 block text-xs font-medium">Alamat Tempat Tinggal Saat Ini *</label>
                  <textarea
                    id="p-addr"
                    rows={2}
                    required
                    value={homeAddress}
                    onChange={(e) => setHomeAddress(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-em-name" className="mb-1 block text-xs font-medium">Nama Kontak Darurat</label>
                  <input
                    id="p-em-name"
                    type="text"
                    placeholder="Keluarga terdekat yang bisa dihubungi"
                    value={parentExt.emergency_contact_name || ''}
                    onChange={(e) =>
                      setParentExt({ ...parentExt, emergency_contact_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-em-rel" className="mb-1 block text-xs font-medium">Hubungan dengan Siswa</label>
                  <input
                    id="p-em-rel"
                    type="text"
                    placeholder="Contoh: Nenek / Paman / Tante"
                    value={parentExt.emergency_contact_relation || ''}
                    onChange={(e) =>
                      setParentExt({ ...parentExt, emergency_contact_relation: e.target.value })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-em-phone" className="mb-1 block text-xs font-medium">No. Telepon Darurat</label>
                  <input
                    id="p-em-phone"
                    type="tel"
                    placeholder="08xxxxxxxxxx"
                    value={parentExt.emergency_contact_phone || ''}
                    onChange={(e) =>
                      setParentExt({ ...parentExt, emergency_contact_phone: e.target.value })
                    }
                    className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end border-t border-stone-100 pt-4 dark:border-stone-800">
            <button
              type="submit"
              disabled={!verified || savingDossier}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {savingDossier ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Simpan Data Lengkap Orang Tua</span>
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 3: DATA KESEHATAN SISWA */}
      {subTab === 'kesehatan' && (
        <form
          onSubmit={(e) => handleSaveDossier(e, 'Data Kesehatan Siswa')}
          className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]"
        >
          <div>
            <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
              Data Kesehatan & Riwayat Medis Siswa
            </h3>
            <p className="mt-1 text-xs text-stone-500">
              Informasi medis sangat penting bagi UKS dan wali kelas untuk menjaga keamanan & kenyamanan belajar ananda di sekolah.
            </p>
          </div>

          <fieldset disabled={!verified} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 disabled:opacity-60">
            <div>
              <label htmlFor="h-blood" className="mb-1 block text-xs font-medium">Golongan Darah *</label>
              <select
                id="h-blood"
                value={health.blood_type || 'Belum Diketahui'}
                onChange={(e) =>
                  setHealth({
                    ...health,
                    blood_type: e.target.value as StudentHealthProfile['blood_type'],
                  })
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="A">Golongan Darah A</option>
                <option value="B">Golongan Darah B</option>
                <option value="AB">Golongan Darah AB</option>
                <option value="O">Golongan Darah O</option>
                <option value="Belum Diketahui">Belum Diketahui</option>
              </select>
            </div>

            <div>
              <label htmlFor="h-rhesus" className="mb-1 block text-xs font-medium">Rhesus</label>
              <select
                id="h-rhesus"
                value={health.rhesus || 'Belum Diketahui'}
                onChange={(e) =>
                  setHealth({ ...health, rhesus: e.target.value as StudentHealthProfile['rhesus'] })
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="+">Positif (+)</option>
                <option value="-">Negatif (-)</option>
                <option value="Belum Diketahui">Belum Diketahui</option>
              </select>
            </div>

            <div>
              <label htmlFor="h-imun" className="mb-1 block text-xs font-medium">Status Imunisasi Dasar *</label>
              <select
                id="h-imun"
                value={health.immunization_status || 'Lengkap'}
                onChange={(e) => setHealth({ ...health, immunization_status: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Lengkap">Lengkap</option>
                <option value="Sebagian">Sebagian</option>
                <option value="Belum Lengkap">Belum Lengkap</option>
              </select>
            </div>

            <div>
              <label htmlFor="h-height" className="mb-1 block text-xs font-medium">Tinggi Badan (cm) *</label>
              <input
                id="h-height"
                type="number"
                min={30}
                max={220}
                required
                placeholder="Contoh: 118"
                value={health.height_cm ?? ''}
                onChange={(e) =>
                  setHealth({ ...health, height_cm: e.target.value ? Number(e.target.value) : null })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-weight" className="mb-1 block text-xs font-medium">Berat Badan (kg) *</label>
              <input
                id="h-weight"
                type="number"
                min={5}
                max={150}
                step="0.1"
                required
                placeholder="Contoh: 22.5"
                value={health.weight_kg ?? ''}
                onChange={(e) =>
                  setHealth({ ...health, weight_kg: e.target.value ? Number(e.target.value) : null })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-head" className="mb-1 block text-xs font-medium">Lingkar Kepala (cm)</label>
              <input
                id="h-head"
                type="number"
                min={25}
                max={80}
                step="0.5"
                placeholder="Opsional (mis. 51)"
                value={health.head_circumference_cm ?? ''}
                onChange={(e) =>
                  setHealth({
                    ...health,
                    head_circumference_cm: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-vision" className="mb-1 block text-xs font-medium">Kondisi Penglihatan</label>
              <select
                id="h-vision"
                value={health.vision_condition || 'Normal'}
                onChange={(e) => setHealth({ ...health, vision_condition: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Normal">Normal</option>
                <option value="Memakai Kacamata">Memakai Kacamata</option>
                <option value="Perlu Pemeriksaan Lanjut">Perlu Pemeriksaan Lanjut</option>
              </select>
            </div>

            <div>
              <label htmlFor="h-hearing" className="mb-1 block text-xs font-medium">Kondisi Pendengaran</label>
              <select
                id="h-hearing"
                value={health.hearing_condition || 'Normal'}
                onChange={(e) => setHealth({ ...health, hearing_condition: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              >
                <option value="Normal">Normal</option>
                <option value="Memakai Alat Bantu Dengar">Memakai Alat Bantu Dengar</option>
                <option value="Perlu Pemeriksaan Lanjut">Perlu Pemeriksaan Lanjut</option>
              </select>
            </div>

            <div>
              <label htmlFor="h-bpjs" className="mb-1 block text-xs font-medium">No. BPJS / Asuransi Kesehatan</label>
              <input
                id="h-bpjs"
                type="text"
                placeholder="Opsional"
                value={health.health_insurance_number || ''}
                onChange={(e) => setHealth({ ...health, health_insurance_number: e.target.value })}
                className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="h-allergy" className="mb-1 block text-xs font-medium">
                Alergi (Makanan, Obat, Debu, Dingin, dll.)
              </label>
              <input
                id="h-allergy"
                type="text"
                placeholder="Tuliskan 'Tidak ada' jika tidak memiliki alergi"
                value={health.allergies || ''}
                onChange={(e) => setHealth({ ...health, allergies: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="h-history" className="mb-1 block text-xs font-medium">
                Riwayat Penyakit Berat / Rawat Inap / Kejang / Asma
              </label>
              <textarea
                id="h-history"
                rows={2}
                placeholder="Tuliskan 'Tidak ada' bila belum pernah mengalami penyakit berat atau rawat inap"
                value={health.medical_history || ''}
                onChange={(e) => setHealth({ ...health, medical_history: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-meds" className="mb-1 block text-xs font-medium">Obat Rutin yang Dikonsumsi</label>
              <input
                id="h-meds"
                type="text"
                placeholder="Kosongkan atau isi 'Tidak ada'"
                value={health.routine_medication || ''}
                onChange={(e) => setHealth({ ...health, routine_medication: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-diet" className="mb-1 block text-xs font-medium">Pantangan Makanan Khusus</label>
              <input
                id="h-diet"
                type="text"
                placeholder="Contoh: Bebas gluten / susu sapi / tidak ada"
                value={health.dietary_restrictions || ''}
                onChange={(e) => setHealth({ ...health, dietary_restrictions: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div>
              <label htmlFor="h-clinic" className="mb-1 block text-xs font-medium">Dokter / Klinik / RS Rujukan Keluarga</label>
              <input
                id="h-clinic"
                type="text"
                placeholder="Opsional"
                value={health.preferred_clinic_or_doctor || ''}
                onChange={(e) =>
                  setHealth({ ...health, preferred_clinic_or_doctor: e.target.value })
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="h-notes" className="mb-1 block text-xs font-medium">
                Catatan Kesehatan / Imunisasi Tambahan untuk Sekolah
              </label>
              <textarea
                id="h-notes"
                rows={2}
                placeholder="Informasi kesehatan lain yang perlu diperhatikan oleh guru atau UKS"
                value={health.special_medical_notes || ''}
                onChange={(e) => setHealth({ ...health, special_medical_notes: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
              />
            </div>
          </fieldset>

          <div className="flex justify-end border-t border-stone-100 pt-4 dark:border-stone-800">
            <button
              type="submit"
              disabled={!verified || savingDossier}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {savingDossier ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Simpan Data Kesehatan Siswa</span>
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 4: UPLOAD DOKUMEN PERSYARATAN */}
      {subTab === 'dokumen' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
                  Dokumen Persyaratan Wajib
                </h3>
                <p className="mt-1 text-xs text-stone-500">
                  Unggah file format JPG, JPEG, PNG, atau PDF (maksimal 5 MB per berkas).
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-emerald-800 dark:text-emerald-400">
                {completion.uploadedRequiredDocsCount}/{completion.totalRequiredDocsCount} Berkas Wajib Terunggah
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {STANDARD_DOCUMENT_SLOTS.map((slot) => {
                const uploadedDoc = docs.find((d) => d.doc_type === slot.type);
                const isUploading = uploadingSlot === slot.type;
                const isDeleting = uploadedDoc && deletingDocId === uploadedDoc.id;

                return (
                  <div
                    key={slot.type}
                    className={`flex flex-col justify-between rounded-xl border p-4 ${
                      uploadedDoc
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                        : 'border-stone-200 bg-stone-50/50 dark:border-stone-800 dark:bg-[#0E1712]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                            {slot.label}
                          </p>
                          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                            {slot.description}
                          </p>
                        </div>
                        {uploadedDoc ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Terunggah</span>
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-semibold text-amber-700 dark:text-amber-400">
                            Wajib
                          </span>
                        )}
                      </div>

                      {uploadedDoc && (
                        <div className="mt-3 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#121D17]">
                          <p className="truncate font-semibold text-stone-800 dark:text-stone-200">
                            {uploadedDoc.file_name}
                          </p>
                          <p className="font-mono-tabular mt-0.5 text-[11px] text-stone-500">
                            {formatFileSize(uploadedDoc.file_size)} · Diunggah{' '}
                            {uploadedDoc.uploaded_at.slice(0, 10)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <label
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                          !verified || isUploading
                            ? 'pointer-events-none bg-stone-200 text-stone-500 dark:bg-stone-800'
                            : uploadedDoc
                            ? 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#121D17] dark:text-stone-200'
                            : 'bg-emerald-800 text-white hover:bg-emerald-900 dark:bg-emerald-700'
                        }`}
                      >
                        {isUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{uploadedDoc ? `Ganti ${slot.label}` : `Upload ${slot.label}`}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf"
                          disabled={!verified || isUploading}
                          onChange={(e) => handleUploadDocument(slot.type, slot.label, e)}
                          className="sr-only"
                        />
                      </label>

                      {uploadedDoc && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewDocument({
                                filePath: uploadedDoc.file_path,
                                fileName: uploadedDoc.file_name,
                                fileMime: uploadedDoc.file_mime,
                                title: `${slot.label} — ${selectedReg.student_name}`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#121D17] dark:text-stone-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Lihat</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(isDeleting)}
                            onClick={() => handleDeleteDocument(uploadedDoc)}
                            aria-label={`Hapus ${slot.label}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                          >
                            {isDeleting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dokumen Pendukung Lainnya */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#121D17]">
            <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
              Dokumen Pendukung Tambahan (Opsional)
            </h3>
            <p className="mt-1 text-xs text-stone-500">
              Unggah berkas tambahan seperti Rapor Terakhir, Surat Pindah Sekolah, Hasil Tes Psikolog, Piagam Prestasi, atau Surat Imunisasi.
            </p>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="custom-doc-label" className="mb-1 block text-xs font-medium">
                  Nama / Keterangan Dokumen Tambahan
                </label>
                <input
                  id="custom-doc-label"
                  type="text"
                  disabled={!verified}
                  placeholder="Contoh: Rapor Semester Terakhir / Surat Pindah"
                  value={customDocLabel}
                  onChange={(e) => setCustomDocLabel(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm disabled:opacity-60 dark:border-stone-700 dark:bg-[#0B120E]"
                />
              </div>

              <label
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
                  !verified || uploadingSlot === 'dokumen_pendukung'
                    ? 'pointer-events-none bg-stone-200 text-stone-500 dark:bg-stone-800'
                    : 'bg-emerald-800 text-white hover:bg-emerald-900 dark:bg-emerald-700'
                }`}
              >
                {uploadingSlot === 'dokumen_pendukung' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FilePlus2 className="h-4 w-4" />
                )}
                <span>Upload Dokumen Tambahan</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf"
                  disabled={!verified || uploadingSlot === 'dokumen_pendukung'}
                  onChange={(e) =>
                    handleUploadDocument('dokumen_pendukung', 'Dokumen Pendukung', e)
                  }
                  className="sr-only"
                />
              </label>
            </div>

            {supportingDocs.length > 0 && (
              <div className="mt-5 space-y-2.5">
                {supportingDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200 p-3.5 sm:flex-row sm:items-center dark:border-stone-800"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {doc.doc_label}
                      </p>
                      <p className="truncate text-xs text-stone-500">
                        {doc.file_name} · {formatFileSize(doc.file_size)} · {doc.uploaded_at.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewDocument({
                            filePath: doc.file_path,
                            fileName: doc.file_name,
                            fileMime: doc.file_mime,
                            title: doc.doc_label,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:bg-stone-50 dark:border-stone-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Lihat</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingDocId === doc.id}
                        onClick={() => handleDeleteDocument(doc)}
                        aria-label={`Hapus ${doc.doc_label}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
