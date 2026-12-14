import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  Landmark,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { PublicHeader } from '../../components/PublicHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { psbService } from '../../services/psbService';
import type {
  EducationUnit,
  Gender,
  ProcedureContact,
  PublicDashboardOverview,
  RegistrationDraft,
  RegistrationPath,
  RegistrationRecord,
} from '../../types/psb';
import {
  calculateAgeFromBirthDate,
  calculateRegistrationFee,
  formatCurrencyIDR,
  INFORMATION_SOURCE_OPTIONS,
  validateEmail,
  validateIndonesianPhone,
  validatePassword,
  validateUploadFile,
  validateUsername,
} from '../../utils/psbLogic';

const DRAFT_STORAGE_KEY = 'psb_aljannah_registration_draft_v1';

interface RegistrationWizardPageProps {
  initialUnit?: EducationUnit;
  onNavigate: (path: string) => void;
}

const STEP_LABELS = [
  'Akun Orang Tua',
  'Jalur & Info',
  'Data Siswa',
  'Data Orang Tua',
  'Bukti Bayar',
  'Ringkasan',
];

export function RegistrationWizardPage({
  initialUnit,
  onNavigate,
}: RegistrationWizardPageProps) {
  const { user, parentProfile, token, setSession } = useAuth();
  const { showToast } = useToast();

  const [overview, setOverview] = useState<PublicDashboardOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const isExistingParent = Boolean(user && user.role === 'parent');

  // Wizard Step (1..6, 6 = Ringkasan)
  const [step, setStep] = useState<number>(isExistingParent ? 2 : 1);

  // Step 1: Account
  const [email, setEmail] = useState(user?.email || '');
  const [username, setUsername] = useState(user?.username || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Step 2: Path & Info
  const [registrationPath, setRegistrationPath] = useState<RegistrationPath>('Gelombang 1');
  const [procedureContact, setProcedureContact] = useState<ProcedureContact>('Keduanya');
  const [informationSources, setInformationSources] = useState<string[]>([]);
  const [otherInformationSource, setOtherInformationSource] = useState('');

  // Step 3: Student
  const [studentName, setStudentName] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<Gender>('Laki-laki');
  const [unit, setUnit] = useState<EducationUnit>(initialUnit || 'SD');
  const [educationLevels, setEducationLevels] = useState<string[]>(
    initialUnit === 'Pra Dasar'
      ? ['TK A']
      : initialUnit === 'SMP'
      ? ['Kelas 7']
      : initialUnit === 'SMA'
      ? ['Kelas 10']
      : ['Kelas 1']
  );
  const [studentAddress, setStudentAddress] = useState(parentProfile?.address || '');
  const [specialNeeds, setSpecialNeeds] = useState(false);
  const [specialNeedsDescription, setSpecialNeedsDescription] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [siblingCount, setSiblingCount] = useState<number>(0);
  const [isTransfer, setIsTransfer] = useState(false);
  const [transferPreviousSchool, setTransferPreviousSchool] = useState('');
  const [transferLastGrade, setTransferLastGrade] = useState('');
  const [transferReason, setTransferReason] = useState('');

  // Step 4: Parents
  const [fatherName, setFatherName] = useState(parentProfile?.father_name || '');
  const [fatherPhone, setFatherPhone] = useState(parentProfile?.father_phone || '');
  const [motherName, setMotherName] = useState(parentProfile?.mother_name || '');
  const [motherPhone, setMotherPhone] = useState(parentProfile?.mother_phone || '');

  // Step 5: Payment Proof
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [uploadedProof, setUploadedProof] = useState<{
    filePath: string;
    fileName: string;
    fileMime: string;
  } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);

  // Step 6: Review & Submit
  const [agreedStatement, setAgreedStatement] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<RegistrationRecord | null>(null);

  const idempotencyKeyRef = useRef<string>(
    `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  useEffect(() => {
    psbService
      .getPublicOverview()
      .then((data) => {
        setOverview(data);
        if (data.settings.available_paths.length > 0) {
          setRegistrationPath((prev) =>
            data.settings.available_paths.includes(prev)
              ? prev
              : data.settings.available_paths[0]
          );
        }
      })
      .catch((err) => {
        showToast(
          'Gagal memuat konfigurasi PSB',
          err instanceof Error ? err.message : undefined,
          'error'
        );
      })
      .finally(() => setLoadingOverview(false));
  }, [showToast]);

  // Check for saved draft on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        setHasSavedDraft(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Sync if user is already logged in
  useEffect(() => {
    if (isExistingParent && user) {
      setEmail(user.email);
      setUsername(user.username);
      if (step === 1) setStep(2);
    }
    if (parentProfile) {
      setFatherName((v) => v || parentProfile.father_name);
      setFatherPhone((v) => v || parentProfile.father_phone);
      setMotherName((v) => v || parentProfile.mother_name);
      setMotherPhone((v) => v || parentProfile.mother_phone);
      setStudentAddress((v) => v || parentProfile.address);
    }
  }, [isExistingParent, user, parentProfile, step]);

  // Autosave non-sensitive draft fields (NEVER save password!)
  useEffect(() => {
    if (submittedRecord) return;
    const draft: RegistrationDraft = {
      step,
      email,
      username,
      registration_path: registrationPath,
      procedure_contact: procedureContact,
      information_sources: informationSources,
      other_information_source: otherInformationSource,
      student_name: studentName,
      birth_place: birthPlace,
      birth_date: birthDate,
      gender,
      unit,
      education_levels: educationLevels,
      student_address: studentAddress,
      special_needs: specialNeeds,
      special_needs_description: specialNeedsDescription,
      previous_school: previousSchool,
      sibling_count: siblingCount,
      is_transfer: isTransfer,
      transfer_previous_school: transferPreviousSchool,
      transfer_last_grade: transferLastGrade,
      transfer_reason: transferReason,
      father_name: fatherName,
      father_phone: fatherPhone,
      mother_name: motherName,
      mother_phone: motherPhone,
      saved_at: new Date().toISOString(),
    };
    try {
      if (studentName || email || fatherName) {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      }
    } catch {
      // Ignore storage errors
    }
  }, [
    step,
    email,
    username,
    registrationPath,
    procedureContact,
    informationSources,
    otherInformationSource,
    studentName,
    birthPlace,
    birthDate,
    gender,
    unit,
    educationLevels,
    studentAddress,
    specialNeeds,
    specialNeedsDescription,
    previousSchool,
    siblingCount,
    isTransfer,
    transferPreviousSchool,
    transferLastGrade,
    transferReason,
    fatherName,
    fatherPhone,
    motherName,
    motherPhone,
    submittedRecord,
  ]);

  const restoreDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as RegistrationDraft;
      if (!isExistingParent) {
        setEmail(d.email || '');
        setUsername(d.username || '');
      }
      setRegistrationPath(d.registration_path || 'Gelombang 1');
      setProcedureContact(d.procedure_contact || 'Keduanya');
      setInformationSources(Array.isArray(d.information_sources) ? d.information_sources : []);
      setOtherInformationSource(d.other_information_source || '');
      setStudentName(d.student_name || '');
      setBirthPlace(d.birth_place || '');
      setBirthDate(d.birth_date || '');
      setGender(d.gender || 'Laki-laki');
      setUnit(d.unit || 'SD');
      setEducationLevels(Array.isArray(d.education_levels) ? d.education_levels : ['Kelas 1']);
      setStudentAddress(d.student_address || '');
      setSpecialNeeds(Boolean(d.special_needs));
      setSpecialNeedsDescription(d.special_needs_description || '');
      setPreviousSchool(d.previous_school || '');
      setSiblingCount(Number(d.sibling_count || 0));
      setIsTransfer(Boolean(d.is_transfer));
      setTransferPreviousSchool(d.transfer_previous_school || '');
      setTransferLastGrade(d.transfer_last_grade || '');
      setTransferReason(d.transfer_reason || '');
      setFatherName(d.father_name || '');
      setFatherPhone(d.father_phone || '');
      setMotherName(d.mother_name || '');
      setMotherPhone(d.mother_phone || '');
      setStep(isExistingParent ? Math.max(2, Math.min(5, d.step || 2)) : 1);
      setHasSavedDraft(false);
      showToast('Draft dipulihkan', 'Silakan periksa kembali dan lanjutkan pengisian.', 'info');
    } catch {
      showToast('Gagal memulihkan draft', undefined, 'error');
    }
  };

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setHasSavedDraft(false);
      showToast('Draft dihapus', undefined, 'info');
    } catch {
      // Ignore
    }
  };

  const ageInfo = useMemo(() => calculateAgeFromBirthDate(birthDate), [birthDate]);

  const feeBreakdown = useMemo(() => {
    const fees = overview?.fees || [];
    const rule = overview?.settings.pra_dasar_multi_fee_rule || 'highest';
    return calculateRegistrationFee(unit, educationLevels, fees, rule, specialNeeds);
  }, [overview, unit, educationLevels, specialNeeds]);

  const availableUnitLevels = useMemo(() => {
    const map = overview?.settings.unit_levels || {
      'Pra Dasar': ['Toddler', 'Playgroup', 'TK A', 'TK B', 'Inklusi'],
      SD: ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'],
      SMP: ['Kelas 7', 'Kelas 8', 'Kelas 9'],
      SMA: ['Kelas 10', 'Kelas 11', 'Kelas 12'],
    };
    return map[unit] || [];
  }, [overview, unit]);

  const handleUnitChange = (nextUnit: EducationUnit) => {
    setUnit(nextUnit);
    const levels = overview?.settings.unit_levels?.[nextUnit];
    if (nextUnit === 'Pra Dasar') {
      setEducationLevels(['TK A']);
    } else if (levels && levels.length > 0) {
      setEducationLevels([levels[0]]);
    } else {
      setEducationLevels([]);
    }
  };

  const togglePraDasarLevel = (lvl: string) => {
    setEducationLevels((prev) =>
      prev.includes(lvl) ? prev.filter((item) => item !== lvl) : [...prev, lvl]
    );
  };

  const toggleInfoSource = (src: string) => {
    setInformationSources((prev) =>
      prev.includes(src) ? prev.filter((item) => item !== src) : [...prev, src]
    );
  };

  const handleFileSelection = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStepError(null);

    const validation = validateUploadFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.valid) {
      setStepError(validation.error || 'File tidak valid.');
      showToast('File tidak valid', validation.error, 'error');
      return;
    }

    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    const preview = URL.createObjectURL(file);
    setProofFile(file);
    setProofPreviewUrl(preview);

    // Upload immediately when in standalone server mode, or keep ready for Supabase upload upon auth
    if (!psbService.isSupabaseMode() || token) {
      setUploadingProof(true);
      try {
        const res = await psbService.uploadPaymentProof(file, token);
        setUploadedProof(res);
        showToast('Bukti pembayaran diunggah', `${res.fileName} siap diverifikasi.`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mengunggah bukti pembayaran.';
        setStepError(msg);
        showToast('Upload gagal', msg, 'error');
      } finally {
        setUploadingProof(false);
      }
    } else {
      setUploadedProof({
        filePath: '',
        fileName: file.name,
        fileMime: file.type,
      });
      showToast('File dipilih', `${file.name} akan diunggah saat pengiriman formulir.`, 'info');
    }
  };

  const handleCopyAccount = async () => {
    const acc = overview?.settings.account_number || '7325237621';
    try {
      await navigator.clipboard.writeText(acc);
      showToast('Nomor rekening disalin', `${acc} (BSI a.n. Yayasan Masdalifah)`, 'success');
    } catch {
      showToast('Salin manual', acc, 'info');
    }
  };

  const validateAndAdvance = async () => {
    setStepError(null);

    if (step === 1 && !isExistingParent) {
      if (!validateEmail(email)) {
        setStepError('Masukkan alamat email yang valid.');
        return;
      }
      const uCheck = validateUsername(username);
      if (!uCheck.valid) {
        setStepError(uCheck.error || 'Username tidak valid.');
        return;
      }
      const pCheck = validatePassword(password, confirmPassword);
      if (!pCheck.valid) {
        setStepError(pCheck.error || 'Password tidak valid.');
        return;
      }
      try {
        const avail = await psbService.checkAvailability(email.trim(), username.trim());
        if (avail.emailTaken) {
          setStepError('Email sudah terdaftar. Silakan login menggunakan akun Anda.');
          return;
        }
        if (avail.usernameTaken) {
          setStepError('Username sudah digunakan. Pilih username lain.');
          return;
        }
      } catch {
        // Proceed if availability endpoint unavailable
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!registrationPath) {
        setStepError('Pilih jalur pendaftaran.');
        return;
      }
      if (informationSources.length === 0) {
        setStepError('Pilih minimal satu sumber informasi Sekolah IAS Al-Jannah.');
        return;
      }
      if (informationSources.includes('Lainnya') && !otherInformationSource.trim()) {
        setStepError('Mohon isi sumber informasi lainnya.');
        return;
      }
      setStep(3);
      return;
    }

    if (step === 3) {
      if (!studentName.trim() || !birthPlace.trim() || !studentAddress.trim()) {
        setStepError('Nama lengkap, tempat lahir, dan alamat lengkap wajib diisi.');
        return;
      }
      if (!ageInfo.valid) {
        setStepError('Tanggal lahir calon siswa tidak valid.');
        return;
      }
      if (educationLevels.length === 0) {
        setStepError('Pilih minimal satu jenjang pendidikan.');
        return;
      }
      if (specialNeeds && !specialNeedsDescription.trim()) {
        setStepError('Mohon jelaskan kebutuhan khusus dan informasi pendukung yang diperlukan.');
        return;
      }
      if (
        isTransfer &&
        (!transferPreviousSchool.trim() || !transferLastGrade.trim() || !transferReason.trim())
      ) {
        setStepError('Lengkapi asal sekolah sebelumnya, kelas terakhir, dan alasan pindah.');
        return;
      }
      setStep(4);
      return;
    }

    if (step === 4) {
      if (!fatherName.trim() || !motherName.trim()) {
        setStepError('Nama Ayah dan Nama Ibu wajib diisi.');
        return;
      }
      const fp = validateIndonesianPhone(fatherPhone);
      if (!fp.valid) {
        setStepError(`Telepon Ayah: ${fp.error}`);
        return;
      }
      const mp = validateIndonesianPhone(motherPhone);
      if (!mp.valid) {
        setStepError(`Telepon Ibu: ${mp.error}`);
        return;
      }
      setFatherPhone(fp.normalized);
      setMotherPhone(mp.normalized);
      setStep(5);
      return;
    }

    if (step === 5) {
      if (!uploadedProof) {
        setStepError('Silakan unggah bukti pembayaran formulir (JPG, PNG, atau PDF maks. 5 MB).');
        return;
      }
      setStep(6);
    }
  };

  const handleFinalSubmit = async () => {
    setStepError(null);
    if (!agreedStatement) {
      setStepError('Centang pernyataan kebenaran data sebelum mengirim formulir.');
      return;
    }
    if (submitting) return;
    setSubmitting(true);

    try {
      const result = await psbService.submitRegistration(
        {
          idempotencyKey: idempotencyKeyRef.current,
          email: email.trim(),
          username: username.trim(),
          password: isExistingParent ? undefined : password,
          confirmPassword: isExistingParent ? undefined : confirmPassword,
          registration_path: registrationPath,
          procedure_contact: procedureContact,
          information_sources: informationSources,
          other_information_source: otherInformationSource.trim(),
          student_name: studentName.trim(),
          birth_place: birthPlace.trim(),
          birth_date: birthDate,
          gender,
          unit,
          education_levels: educationLevels,
          student_address: studentAddress.trim(),
          special_needs: specialNeeds,
          special_needs_description: specialNeedsDescription.trim(),
          previous_school: previousSchool.trim(),
          sibling_count: Number(siblingCount || 0),
          is_transfer: isTransfer,
          transfer_previous_school: transferPreviousSchool.trim(),
          transfer_last_grade: transferLastGrade.trim(),
          transfer_reason: transferReason.trim(),
          father_name: fatherName.trim(),
          father_phone: fatherPhone.trim(),
          mother_name: motherName.trim(),
          mother_phone: motherPhone.trim(),
          proof_file_path: uploadedProof?.filePath || null,
          proof_file_name: uploadedProof?.fileName || null,
          proof_file_mime: uploadedProof?.fileMime || null,
        },
        token,
        proofFile
      );

      if (result.token && !result.pendingVerification) {
        setSession({
          token: result.token,
          user: result.user,
          parentProfile: result.parentProfile,
        });
      }
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      setSubmittedRecord(result.registration);
      showToast(
        'Pendaftaran berhasil dikirim!',
        result.pendingVerification
          ? `Nomor ${result.registration.registration_number} tersimpan. Menunggu verifikasi admin sebelum login.`
          : `Nomor Pendaftaran: ${result.registration.registration_number}`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim pendaftaran.';
      setStepError(msg);
      showToast('Pendaftaran gagal', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingOverview) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-[#0B120E]">
        <PublicHeader
          onNavigate={onNavigate}
          currentPath="/daftar"
          isLoggedIn={Boolean(user)}
          userRole={user?.role}
        />
        <div className="flex h-96 items-center justify-center gap-2 text-sm text-stone-600 dark:text-stone-300">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
          <span>Memuat formulir pendaftaran PSB...</span>
        </div>
      </div>
    );
  }

  if (overview && !overview.settings.registration_open) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-[#0B120E]">
        <PublicHeader
          onNavigate={onNavigate}
          currentPath="/daftar"
          isLoggedIn={Boolean(user)}
          userRole={user?.role}
        />
        <div className="mx-auto max-w-xl px-4 py-20 text-center">
          <h1 className="font-serif-display text-2xl font-bold text-stone-950 dark:text-stone-50">
            Pendaftaran PSB Sedang Ditutup
          </h1>
          <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">
            Periode Penerimaan Siswa Baru untuk Tahun Ajaran {overview.settings.academic_year} saat ini belum dibuka atau telah berakhir.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-6 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  if (submittedRecord) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-[#0B120E]">
        <PublicHeader
          onNavigate={onNavigate}
          currentPath="/daftar"
          isLoggedIn={Boolean(user)}
          userRole={user?.role}
        />
        <main className="mx-auto max-w-2xl px-4 py-14">
          <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm dark:border-emerald-900 dark:bg-[#121D17]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-5 font-serif-display text-2xl font-bold text-stone-950 dark:text-stone-50">
              Pendaftaran Berhasil Dikirim
            </h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
              Data calon siswa <strong>{submittedRecord.student_name}</strong> telah tersimpan dalam sistem PSB Sekolah IAS Al-Jannah dan saat ini <strong>sedang menunggu verifikasi administrator</strong>.
            </p>

            <div className="mt-6 rounded-xl border border-stone-200 bg-stone-50 p-5 dark:border-stone-800 dark:bg-[#0B120E]">
              <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                Nomor Pendaftaran Anda
              </p>
              <p className="font-mono-tabular mt-1.5 text-3xl font-bold tracking-wider text-emerald-800 dark:text-emerald-400">
                {submittedRecord.registration_number}
              </p>
              <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                Unit {submittedRecord.unit} ({submittedRecord.education_levels.join(', ')}) · Total Formulir {formatCurrencyIDR(submittedRecord.payment?.payment_amount || 0)}
              </p>
            </div>

            {!user && (
              <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-left text-xs leading-relaxed text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="font-semibold">Status Akun: Menunggu Verifikasi Admin</p>
                <p className="mt-1">
                  Setelah admin memverifikasi pembayaran/pendaftaran Anda, Anda dapat langsung masuk melalui halaman Login Orang Tua menggunakan email atau username serta password yang baru saja didaftarkan.
                </p>
              </div>
            )}

            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                >
                  <span>Buka Dashboard Orang Tua</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
                  >
                    <span>Login Orang Tua</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <span>Kembali ke Beranda</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-[#0B120E]">
      <PublicHeader
        onNavigate={onNavigate}
        currentPath="/daftar"
        isLoggedIn={Boolean(user)}
        userRole={user?.role}
      />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif-display text-2xl font-bold text-stone-950 sm:text-3xl dark:text-stone-50">
              Formulir Pendaftaran Siswa Baru
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
              Tahun Ajaran {overview?.settings.academic_year || '2026/2027'} · Lengkapi 5 tahap pendaftaran
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isExistingParent ? '/dashboard' : '/')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-emerald-800 dark:text-stone-400 dark:hover:text-emerald-400"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isExistingParent ? 'Kembali ke Dashboard' : 'Kembali ke Beranda'}</span>
          </button>
        </div>

        {hasSavedDraft && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Ditemukan draft pengisian formulir sebelumnya yang belum selesai.</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={restoreDraft}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Lanjutkan Draft</span>
              </button>
              <button
                type="button"
                onClick={clearDraft}
                aria-label="Hapus draft"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400 px-2.5 py-1.5 font-medium hover:bg-amber-100 dark:border-amber-700 dark:hover:bg-amber-900/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        )}

        {/* Step Progress Bar */}
        <nav aria-label="Tahapan pendaftaran" className="mb-8">
          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {STEP_LABELS.map((label, idx) => {
              const num = idx + 1;
              const isDone = step > num;
              const isCurrent = step === num;
              const isLockedExisting = isExistingParent && num === 1;
              return (
                <li
                  key={label}
                  className={`rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                    isCurrent
                      ? 'border-emerald-700 bg-emerald-800 font-semibold text-white dark:border-emerald-600 dark:bg-emerald-700'
                      : isDone || isLockedExisting
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-stone-200 bg-white text-stone-500 dark:border-stone-800 dark:bg-[#121D17] dark:text-stone-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular">0{num}</span>
                    {(isDone || isLockedExisting) && <Check className="h-3.5 w-3.5" />}
                  </div>
                  <p className="mt-1 truncate">{label}</p>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-[#121D17]">
          {stepError && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {stepError}
            </div>
          )}

          {/* STEP 1: DATA AKUN ORANG TUA */}
          {step === 1 && !isExistingParent && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                  Tahap 1 — Data Akun Orang Tua
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Akun ini digunakan untuk memantau status verifikasi, mencetak formulir, dan mengelola pendaftaran anak Anda.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-email" className="mb-1.5 block text-sm font-medium">
                    Email Orang Tua *
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-username" className="mb-1.5 block text-sm font-medium">
                    Username (Unik) *
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="contoh: ayah_zayd"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-pass" className="mb-1.5 block text-sm font-medium">
                    Password (min. 8 karakter) *
                  </label>
                  <div className="relative">
                    <input
                      id="reg-pass"
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-400"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-confirm-pass" className="mb-1.5 block text-sm font-medium">
                    Konfirmasi Password *
                  </label>
                  <div className="relative">
                    <input
                      id="reg-confirm-pass"
                      type={showConfirmPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass((v) => !v)}
                      aria-label={showConfirmPass ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-400"
                    >
                      {showConfirmPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: DATA JALUR DAN INFORMASI PENDAFTARAN */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                  Tahap 2 — Data Jalur dan Informasi Pendaftaran
                </h2>
                {isExistingParent && (
                  <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                    Mendaftar sebagai akun terdaftar: {user?.email} ({user?.username})
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold">A. Jalur Pendaftaran *</label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(overview?.settings.available_paths || [
                    'Beasiswa Prestasi',
                    'Early Bird',
                    'Pindahan',
                    'Gelombang 1',
                    'Gelombang 2',
                  ]).map((p) => (
                    <label
                      key={p}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-3 text-sm transition ${
                        registrationPath === p
                          ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100'
                          : 'border-stone-200 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-900'
                      }`}
                    >
                      <input
                        type="radio"
                        name="registrationPath"
                        value={p}
                        checked={registrationPath === p}
                        onChange={() => setRegistrationPath(p)}
                        className="text-emerald-800 focus:ring-emerald-700"
                      />
                      <span>{p}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold">
                  B. Informasi Prosedur PSB dapat disampaikan kepada *
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['Ayah', 'Bunda', 'Keduanya'] as ProcedureContact[]).map((contact) => (
                    <label
                      key={contact}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
                        procedureContact === contact
                          ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100'
                          : 'border-stone-200 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-900'
                      }`}
                    >
                      <input
                        type="radio"
                        name="procedureContact"
                        value={contact}
                        checked={procedureContact === contact}
                        onChange={() => setProcedureContact(contact)}
                        className="text-emerald-800"
                      />
                      <span>{contact}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold">
                  C. Mendapatkan Informasi Mengenai Sekolah IAS AL-JANNAH dari * (boleh pilih lebih dari satu)
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {INFORMATION_SOURCE_OPTIONS.map((opt) => (
                    <label
                      key={opt}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-stone-200 px-3.5 py-2.5 text-xs leading-relaxed hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-900"
                    >
                      <input
                        type="checkbox"
                        checked={informationSources.includes(opt)}
                        onChange={() => toggleInfoSource(opt)}
                        className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-800 focus:ring-emerald-700"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>

                {informationSources.includes('Lainnya') && (
                  <div className="mt-3">
                    <label htmlFor="other-info-src" className="mb-1 block text-xs font-medium">
                      Sebutkan sumber informasi lainnya *
                    </label>
                    <input
                      id="other-info-src"
                      type="text"
                      value={otherInformationSource}
                      onChange={(e) => setOtherInformationSource(e.target.value)}
                      placeholder="Tuliskan sumber informasi..."
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: DATA CALON PESERTA DIDIK */}
          {step === 3 && (
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                Tahap 3 — Data Calon Peserta Didik
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="student-name" className="mb-1.5 block text-sm font-medium">
                    1. Nama Lengkap Siswa *
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Sesuai Akta Kelahiran / Kartu Keluarga"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div>
                  <label htmlFor="birth-place" className="mb-1.5 block text-sm font-medium">
                    2. Tempat Lahir *
                  </label>
                  <input
                    id="birth-place"
                    type="text"
                    required
                    value={birthPlace}
                    onChange={(e) => setBirthPlace(e.target.value)}
                    placeholder="Kota / Kabupaten"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div>
                  <label htmlFor="birth-date" className="mb-1.5 block text-sm font-medium">
                    3. Tanggal Lahir *
                  </label>
                  <input
                    id="birth-date"
                    type="date"
                    required
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div>
                  <label htmlFor="student-age" className="mb-1.5 block text-sm font-medium">
                    4. Umur (Otomatis)
                  </label>
                  <input
                    id="student-age"
                    type="text"
                    readOnly
                    value={ageInfo.valid ? ageInfo.label : 'Pilih tanggal lahir'}
                    className="w-full rounded-xl border border-stone-200 bg-stone-100 px-3.5 py-2.5 text-sm font-medium text-stone-700 dark:border-stone-800 dark:bg-[#0B120E] dark:text-stone-300"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-sm font-medium">5. Jenis Kelamin *</span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['Laki-laki', 'Perempuan'] as Gender[]).map((g) => (
                      <label
                        key={g}
                        className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-sm ${
                          gender === g
                            ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100'
                            : 'border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        <input
                          type="radio"
                          name="gender"
                          value={g}
                          checked={gender === g}
                          onChange={() => setGender(g)}
                        />
                        <span>{g}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium">6. Unit Pendidikan *</span>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(['Pra Dasar', 'SD', 'SMP', 'SMA'] as EducationUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => handleUnitChange(u)}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                          unit === u
                            ? 'border-emerald-700 bg-emerald-800 text-white dark:border-emerald-500 dark:bg-emerald-700'
                            : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#0B120E] dark:text-stone-200'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium">
                    7. Jenjang Pendidikan {unit === 'Pra Dasar' ? '(Boleh pilih lebih dari satu)' : ''} *
                  </span>
                  {unit === 'Pra Dasar' ? (
                    <div className="flex flex-wrap gap-2.5">
                      {availableUnitLevels.map((lvl) => (
                        <label
                          key={lvl}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm ${
                            educationLevels.includes(lvl)
                              ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100'
                              : 'border-stone-200 dark:border-stone-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={educationLevels.includes(lvl)}
                            onChange={() => togglePraDasarLevel(lvl)}
                            className="h-4 w-4 rounded text-emerald-800"
                          />
                          <span>{lvl}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <select
                      aria-label="Pilih jenjang atau kelas"
                      value={educationLevels[0] || ''}
                      onChange={(e) => setEducationLevels([e.target.value])}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    >
                      {availableUnitLevels.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="student-address" className="mb-1.5 block text-sm font-medium">
                    8. Alamat Lengkap *
                  </label>
                  <textarea
                    id="student-address"
                    rows={2}
                    required
                    value={studentAddress}
                    onChange={(e) => setStudentAddress(e.target.value)}
                    placeholder="Jalan, RT/RW, Kelurahan, Kecamatan, Kota/Kabupaten"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium">
                    9. Apakah Calon Siswa Berkebutuhan Khusus? *
                  </span>
                  <div className="flex gap-3">
                    {[
                      { label: 'Tidak', value: false },
                      { label: 'Ya', value: true },
                    ].map((opt) => (
                      <label
                        key={opt.label}
                        className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-sm ${
                          specialNeeds === opt.value
                            ? 'border-emerald-700 bg-emerald-50 font-semibold dark:border-emerald-500 dark:bg-emerald-950/50'
                            : 'border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        <input
                          type="radio"
                          name="specialNeeds"
                          checked={specialNeeds === opt.value}
                          onChange={() => setSpecialNeeds(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                  {specialNeeds && (
                    <div className="mt-3">
                      <label htmlFor="special-needs-desc" className="mb-1 block text-xs font-medium">
                        Jelaskan kebutuhan khusus dan informasi pendukung yang diperlukan *
                      </label>
                      <textarea
                        id="special-needs-desc"
                        rows={2}
                        value={specialNeedsDescription}
                        onChange={(e) => setSpecialNeedsDescription(e.target.value)}
                        placeholder="Contoh: asesmen tumbuh kembang, kebutuhan pendamping khusus (shadow teacher), dll."
                        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="prev-school" className="mb-1.5 block text-sm font-medium">
                    10. Asal Sekolah
                  </label>
                  <input
                    id="prev-school"
                    type="text"
                    value={previousSchool}
                    onChange={(e) => setPreviousSchool(e.target.value)}
                    placeholder="Nama TK / SD / SMP sebelumnya (jika ada)"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div>
                  <label htmlFor="sibling-count" className="mb-1.5 block text-sm font-medium">
                    11. Jumlah Saudara
                  </label>
                  <input
                    id="sibling-count"
                    type="number"
                    min={0}
                    max={20}
                    value={siblingCount}
                    onChange={(e) => setSiblingCount(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium">
                    12. Apakah Siswa Pindahan? *
                  </span>
                  <div className="flex gap-3">
                    {[
                      { label: 'Tidak', value: false },
                      { label: 'Ya', value: true },
                    ].map((opt) => (
                      <label
                        key={opt.label}
                        className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-sm ${
                          isTransfer === opt.value
                            ? 'border-emerald-700 bg-emerald-50 font-semibold dark:border-emerald-500 dark:bg-emerald-950/50'
                            : 'border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        <input
                          type="radio"
                          name="isTransfer"
                          checked={isTransfer === opt.value}
                          onChange={() => setIsTransfer(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>

                  {isTransfer && (
                    <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2 dark:border-stone-800 dark:bg-[#0B120E]">
                      <div>
                        <label htmlFor="transfer-school" className="mb-1 block text-xs font-medium">
                          Asal Sekolah Sebelumnya *
                        </label>
                        <input
                          id="transfer-school"
                          type="text"
                          value={transferPreviousSchool}
                          onChange={(e) => setTransferPreviousSchool(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#121D17]"
                        />
                      </div>
                      <div>
                        <label htmlFor="transfer-grade" className="mb-1 block text-xs font-medium">
                          Kelas Terakhir *
                        </label>
                        <input
                          id="transfer-grade"
                          type="text"
                          value={transferLastGrade}
                          onChange={(e) => setTransferLastGrade(e.target.value)}
                          placeholder="Contoh: Kelas 3"
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#121D17]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="transfer-reason" className="mb-1 block text-xs font-medium">
                          Alasan Pindah Sekolah *
                        </label>
                        <input
                          id="transfer-reason"
                          type="text"
                          value={transferReason}
                          onChange={(e) => setTransferReason(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-[#121D17]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: DATA ORANG TUA */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                  Tahap 4 — Data Orang Tua
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Nomor telepon menggunakan format Indonesia (contoh: 081234567890 atau +6281234567890).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div className="space-y-4 rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-400">
                    A. Data Ayah
                  </h3>
                  <div>
                    <label htmlFor="father-name" className="mb-1 block text-xs font-medium">
                      Nama Ayah *
                    </label>
                    <input
                      id="father-name"
                      type="text"
                      required
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                  </div>
                  <div>
                    <label htmlFor="father-phone" className="mb-1 block text-xs font-medium">
                      Nomor Telepon Ayah *
                    </label>
                    <input
                      id="father-phone"
                      type="tel"
                      required
                      value={fatherPhone}
                      onChange={(e) => setFatherPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                  </div>
                </div>

                <div className="space-y-4 rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-400">
                    B. Data Ibu
                  </h3>
                  <div>
                    <label htmlFor="mother-name" className="mb-1 block text-xs font-medium">
                      Nama Ibu *
                    </label>
                    <input
                      id="mother-name"
                      type="text"
                      required
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                  </div>
                  <div>
                    <label htmlFor="mother-phone" className="mb-1 block text-xs font-medium">
                      Nomor Telepon Ibu *
                    </label>
                    <input
                      id="mother-phone"
                      type="tel"
                      required
                      value={motherPhone}
                      onChange={(e) => setMotherPhone(e.target.value)}
                      placeholder="0813xxxxxxxx"
                      className="font-mono-tabular w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-[#0B120E]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: UPLOAD BUKTI PEMBAYARAN */}
          {step === 5 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                  Tahap 5 — Upload Bukti Pembayaran Formulir
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Silakan transfer sesuai total rincian biaya formulir, lalu unggah bukti transfer Anda.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Rekening Card */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-950 p-5 text-white dark:border-emerald-800">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <Landmark className="h-4 w-4" />
                    <span>Rekening Tujuan Transfer</span>
                  </div>
                  <p className="mt-3 text-sm font-semibold">
                    {overview?.settings.bank_name || 'BSI (Bank Syariah Indonesia)'}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-2xl font-bold tracking-wider text-amber-300">
                      {overview?.settings.account_number || '7325237621'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyAccount}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin</span>
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-emerald-100">
                    Atas Nama: <strong>{overview?.settings.account_holder || 'Yayasan Masdalifah'}</strong>
                  </p>
                </div>

                {/* Fee Breakdown */}
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-5 dark:border-stone-800 dark:bg-[#0B120E]">
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    Rincian Biaya Formulir ({unit})
                  </h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {feeBreakdown.items.map((item) => (
                      <div key={item.label} className="flex justify-between gap-3">
                        <span className="text-stone-600 dark:text-stone-300">{item.label}</span>
                        <span className="font-mono-tabular font-semibold">
                          {formatCurrencyIDR(item.amount)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-stone-200 pt-2.5 text-sm font-bold text-emerald-900 dark:border-stone-800 dark:text-emerald-400">
                      <span>Total Pembayaran</span>
                      <span className="font-mono-tabular">
                        {formatCurrencyIDR(feeBreakdown.totalFee)}
                      </span>
                    </div>
                  </div>
                  {feeBreakdown.note && (
                    <p className="mt-2.5 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                      {feeBreakdown.note}
                    </p>
                  )}
                </div>
              </div>

              {/* Upload Zone */}
              <div>
                <label
                  htmlFor="payment-proof-input"
                  className="mb-2 block text-sm font-semibold text-stone-900 dark:text-stone-100"
                >
                  Unggah Bukti Transfer (JPG, JPEG, PNG, atau PDF · Maksimal 5 MB) *
                </label>
                <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 p-6 text-center dark:border-stone-700 dark:bg-[#0B120E]">
                  <Upload className="h-8 w-8 text-emerald-700 dark:text-emerald-400" />
                  <p className="mt-2 text-sm font-medium text-stone-800 dark:text-stone-200">
                    Pilih file bukti pembayaran dari perangkat Anda
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Format didukung: JPG, JPEG, PNG, PDF (maks. 5 MB)
                  </p>
                  <input
                    id="payment-proof-input"
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                    onChange={handleFileSelection}
                    className="mt-4 block w-full max-w-xs cursor-pointer text-xs text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-800 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-900 dark:text-stone-300"
                  />
                  {uploadingProof && (
                    <p className="mt-3 flex items-center gap-2 text-xs text-emerald-700">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Mengunggah bukti pembayaran...</span>
                    </p>
                  )}
                </div>

                {uploadedProof && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                      <span className="flex items-center gap-2">
                        <FileCheck className="h-4 w-4" />
                        <span>File siap dikirim: {uploadedProof.fileName}</span>
                      </span>
                      <span>Status awal: Menunggu Verifikasi</span>
                    </div>
                    {proofPreviewUrl && (
                      <div className="mt-3">
                        {uploadedProof.fileMime.includes('pdf') ? (
                          <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white p-3 text-xs dark:border-stone-700 dark:bg-[#121D17]">
                            <FileText className="h-4 w-4 text-red-600" />
                            <span>Pratinjau dokumen PDF terlampir ({uploadedProof.fileName})</span>
                          </div>
                        ) : (
                          <img
                            src={proofPreviewUrl}
                            alt="Pratinjau bukti transfer"
                            className="max-h-56 rounded-lg border border-stone-200 object-contain dark:border-stone-700"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 6: RINGKASAN & SUBMIT */}
          {step === 6 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-950 dark:text-stone-50">
                  Ringkasan Data Pendaftaran
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Periksa seluruh data sebelum mengirimkan formulir pendaftaran secara resmi.
                </p>
              </div>

              <div className="space-y-4 text-sm">
                <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-emerald-900 dark:text-emerald-400">
                      Akun & Jalur Pendaftaran
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-400"
                    >
                      Ubah
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-stone-600 dark:text-stone-300">
                    Email: <strong>{email}</strong> · Username: <strong>{username}</strong>
                  </p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
                    Jalur: <strong>{registrationPath}</strong> · Kontak Prosedur:{' '}
                    <strong>{procedureContact}</strong>
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-emerald-900 dark:text-emerald-400">
                      Data Calon Peserta Didik
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-400"
                    >
                      Ubah
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-stone-600 sm:grid-cols-2 dark:text-stone-300">
                    <p>Nama: <strong>{studentName}</strong></p>
                    <p>TTL: <strong>{birthPlace}, {birthDate} ({ageInfo.label})</strong></p>
                    <p>Jenis Kelamin: <strong>{gender}</strong></p>
                    <p>Unit / Jenjang: <strong>{unit} ({educationLevels.join(', ')})</strong></p>
                    <p className="sm:col-span-2">Alamat: <strong>{studentAddress}</strong></p>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-emerald-900 dark:text-emerald-400">
                      Data Orang Tua & Pembayaran
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-400"
                    >
                      Ubah
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-stone-600 dark:text-stone-300">
                    Ayah: <strong>{fatherName}</strong> ({fatherPhone}) · Ibu: <strong>{motherName}</strong> ({motherPhone})
                  </p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
                    Total Formulir: <strong className="font-mono-tabular">{formatCurrencyIDR(feeBreakdown.totalFee)}</strong> · Bukti: <strong>{uploadedProof?.fileName}</strong>
                  </p>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs leading-relaxed dark:border-stone-800 dark:bg-[#0B120E]">
                <input
                  type="checkbox"
                  checked={agreedStatement}
                  onChange={(e) => setAgreedStatement(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-emerald-800"
                />
                <span>
                  Saya menyatakan bahwa seluruh data calon peserta didik, data orang tua, serta bukti pembayaran yang diunggah adalah benar dan dapat dipertanggungjawabkan sesuai ketentuan PSB Sekolah IAS Al-Jannah.
                </span>
              </label>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="mt-8 flex items-center justify-between border-t border-stone-200 pt-6 dark:border-stone-800">
            {step > (isExistingParent ? 2 : 1) ? (
              <button
                type="button"
                onClick={() => {
                  setStepError(null);
                  setStep((s) => s - 1);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Sebelumnya</span>
              </button>
            ) : (
              <div />
            )}

            {step < 6 ? (
              <button
                type="button"
                disabled={uploadingProof}
                onClick={validateAndAdvance}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <span>{step === 5 ? 'Tinjau Ringkasan' : 'Lanjutkan'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>{submitting ? 'Mengirim Pendaftaran...' : 'Kirim Formulir Pendaftaran'}</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
