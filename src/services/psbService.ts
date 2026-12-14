import {
  isEnvSupabaseConfigured,
  isSupabaseConfigured,
  probeSupabaseOnlineConnection,
  setRuntimeSupabasePublicConfig,
  supabase,
  type SupabaseTableDiagnostic,
} from '../lib/supabaseClient';
import type {
  AcademicYearSummary,
  Announcement,
  BackupLogEntry,
  ParentExtendedProfile,
  ParentProfile,
  PaymentRecord,
  PublicDashboardOverview,
  PublicQuotaStat,
  RegistrationFeeConfig,
  RegistrationRecord,
  RegistrationStatus,
  SchoolQuota,
  SchoolSettings,
  SqlQueryResult,
  StudentDocumentItem,
  StudentDocumentType,
  StudentExtendedProfile,
  StudentHealthProfile,
  SupabaseConnectionConfig,
  UserProfile,
  UserRole,
} from '../types/psb';
import {
  calculateAgeFromBirthDate,
  calculateRegistrationFee,
  computeDossierCompletion,
  evaluateParentLoginAccess,
  exportRegistrationsToCSV,
} from '../utils/psbLogic';
import {
  buildAcademicYearJsonBackup,
  evaluateReadOnlySql,
  filterBackupDatasetByAcademicYear,
  generateAcademicYearSqlBackup,
} from '../utils/supabaseAdminLogic';

export interface AuthResponse {
  token: string;
  pendingVerification?: boolean;
  user: UserProfile;
  parentProfile: ParentProfile | null;
}

export interface AdminDashboardPayload {
  overview: PublicDashboardOverview;
  registrations: RegistrationRecord[];
  allAnnouncements: Announcement[];
  allFees: RegistrationFeeConfig[];
  allQuotas: SchoolQuota[];
  users: Array<
    UserProfile & {
      father_name?: string;
      mother_name?: string;
      registrations_count?: number;
      verified_registrations_count?: number;
    }
  >;
}

export interface RegistrationSubmitPayload {
  idempotencyKey?: string;
  email: string;
  username: string;
  password?: string;
  confirmPassword?: string;
  registration_path: string;
  procedure_contact: string;
  information_sources: string[];
  other_information_source: string;
  student_name: string;
  birth_place: string;
  birth_date: string;
  gender: string;
  unit: string;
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
  proof_file_path?: string | null;
  proof_file_name?: string | null;
  proof_file_mime?: string | null;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error('Respons server tidak valid.');
  }
  if (!res.ok) {
    const err = new Error(String(data.error || `Terjadi kesalahan (${res.status}).`)) as Error & {
      code?: string;
    };
    if (typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }
  return data as T;
}

function createDefaultSchoolSettings(): SchoolSettings {
  return {
    id: '',
    academic_year: '2026/2027',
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
    updated_at: new Date().toISOString(),
  };
}

function formatSupabaseReadableError(err: { code?: string; message?: string } | null | undefined, fallback: string): string {
  const msg = err?.message || '';
  if (err?.code === '42501' || msg.toLowerCase().includes('permission denied')) {
    return `Izin akses database Supabase belum aktif (${msg || 'permission denied'}). Jalankan skrip GRANT & RLS di Supabase Dashboard → SQL Editor.`;
  }
  if (err?.code === 'PGRST116' || msg.toLowerCase().includes('cannot coerce the result to a single json object')) {
    return 'Data yang diminta belum tersedia atau lebih dari satu baris di Supabase. Pastikan tabel awal (seed.sql) dan profil pengguna sudah terisi.';
  }
  return msg || fallback;
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function parseStorageLocation(rawPath: string): { bucket: string; objectPath: string } {
  const sepIndex = rawPath.indexOf('::');
  if (sepIndex > 0) {
    return {
      bucket: rawPath.slice(0, sepIndex),
      objectPath: rawPath.slice(sepIndex + 2),
    };
  }
  return { bucket: 'payment-proofs', objectPath: rawPath };
}

async function confirmParentAuthInSupabase(token: string, userId: string): Promise<void> {
  if (!supabase || !userId) return;
  try {
    const { error: rpcErr } = await supabase.rpc('admin_confirm_parent_auth', {
      target_user_id: userId,
    });
    if (!rpcErr) return;
  } catch {
    // Fallback to optional server service-role confirmation endpoint below
  }

  try {
    await fetch('/api/admin/supabase/confirm-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ userId }),
    });
  } catch {
    // Non-fatal: trigger on registrations/payments or Migrasi 003 handles DB-side confirmation
  }
}

export const psbService = {
  isSupabaseMode(): boolean {
    return isSupabaseConfigured && supabase !== null;
  },

  async getPublicOverview(): Promise<PublicDashboardOverview> {
    if (supabase) {
      const [{ data: settingsRow, error: sErr }, { data: fees }, { data: announcements }] =
        await Promise.all([
          supabase.from('school_settings').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('registration_fees').select('*'),
          supabase.from('announcements').select('*').eq('is_active', true).order('created_at', { ascending: false }),
        ]);
      if (sErr) {
        const msg = sErr.message || '';
        if (sErr.code === '42501' || msg.toLowerCase().includes('permission denied')) {
          throw new Error(
            'Peringatan Supabase: permission denied for table school_settings. Jalankan perintah GRANT USAGE & GRANT SELECT di Supabase Dashboard → SQL Editor.'
          );
        }
        throw new Error(formatSupabaseReadableError(sErr, 'Gagal memuat pengaturan PSB dari Supabase.'));
      }
      const settings = (settingsRow as SchoolSettings | null) || createDefaultSchoolSettings();
      const { data: quotaRows, error: qErr } = await supabase.rpc('get_public_quota_stats', {
        target_academic_year: settings.academic_year,
      });
      if (qErr) {
        throw new Error(formatSupabaseReadableError(qErr, 'Gagal memuat statistik kuota PSB dari Supabase.'));
      }

      const rawQuotas = (quotaRows || []) as PublicQuotaStat[];
      const defaultUnits: Array<PublicQuotaStat['unit']> = ['Pra Dasar', 'SD', 'SMP', 'SMA'];
      const quotas: PublicQuotaStat[] =
        rawQuotas.length > 0
          ? rawQuotas
          : defaultUnits.map((unit) => ({
              unit,
              quota: unit === 'Pra Dasar' ? 60 : unit === 'SD' ? 112 : 96,
              verified_count: 0,
              total_submitted_count: 0,
              remaining_quota: unit === 'Pra Dasar' ? 60 : unit === 'SD' ? 112 : 96,
            }));

      return {
        settings,
        quotas,
        fees: (fees || []) as RegistrationFeeConfig[],
        announcements: (announcements || []) as Announcement[],
        total_verified_registrants: quotas.reduce((sum, q) => sum + Number(q.verified_count || 0), 0),
        total_submitted_registrants: quotas.reduce((sum, q) => sum + Number(q.total_submitted_count || 0), 0),
      };
    }

    return apiRequest<PublicDashboardOverview>('/api/public/overview');
  },

  async checkAvailability(email: string, username: string): Promise<{ emailTaken: boolean; usernameTaken: boolean }> {
    if (supabase) {
      const { data, error } = await supabase.rpc('check_registration_availability', {
        check_email: email,
        check_username: username,
      });
      if (!error && data && typeof data === 'object') {
        return {
          emailTaken: Boolean((data as Record<string, unknown>).emailTaken),
          usernameTaken: Boolean((data as Record<string, unknown>).usernameTaken),
        };
      }
      return { emailTaken: false, usernameTaken: false };
    }
    return apiRequest('/api/auth/check-availability', {
      method: 'POST',
      body: JSON.stringify({ email, username }),
    });
  },

  async getAdminStatus(): Promise<{ hasAdmin: boolean; usesEnvPasscode: boolean }> {
    if (supabase) {
      return { hasAdmin: true, usesEnvPasscode: false };
    }
    return apiRequest('/api/auth/admin-status');
  },

  async claimAdminAccount(payload: {
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    passcode?: string;
  }): Promise<AuthResponse> {
    return apiRequest<AuthResponse>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async login(
    identifier: string,
    password: string,
    rememberMe: boolean,
    expectedRole?: UserRole
  ): Promise<AuthResponse> {
    if (supabase) {
      let emailToUse = identifier.trim();
      if (!emailToUse.includes('@')) {
        const { data: resolvedEmail, error: resErr } = await supabase.rpc('resolve_login_email', {
          identifier: emailToUse,
        });
        if (resolvedEmail) {
          emailToUse = String(resolvedEmail);
        } else if (
          resErr &&
          (resErr.code === '42501' || (resErr.message || '').toLowerCase().includes('permission denied'))
        ) {
          throw new Error(
            'Izin fungsi login Supabase (resolve_login_email) belum aktif. Jalankan Migrasi 002 di SQL Editor Supabase, atau masuk menggunakan alamat email.'
          );
        } else {
          throw new Error(
            'Username tidak ditemukan atau akun belum aktif di database. Periksa kembali username Anda atau coba masuk menggunakan alamat email.'
          );
        }
      }

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password,
      });
      if (authErr || !authData.user || !authData.session) {
        const msg = (authErr?.message || '').toLowerCase();
        if (msg.includes('email not confirmed')) {
          throw new Error(
            'Akun belum terkonfirmasi otomatis di Supabase Auth. Pastikan administrator sudah menjalankan skrip "Migrasi 003: Auto-Konfirmasi Akun Ortu Tanpa Email" pada menu Admin → Database Supabase → SQL Editor (sekali saja), lalu coba login kembali.'
          );
        }
        throw new Error('Email/username atau password salah.');
      }

      const { data: initialProfile, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authData.user.id)
        .maybeSingle();

      if (profErr) {
        throw new Error(formatSupabaseReadableError(profErr, 'Gagal membaca profil pengguna dari Supabase.'));
      }

      let profile = initialProfile as UserProfile | null;

      // Jika user dibuat langsung di Authentication -> Users sebelum trigger/backfill berjalan
      if (!profile) {
        if (expectedRole === 'admin') {
          await supabase.auth.signOut();
          throw new Error(
            'Akun berhasil diverifikasi, tetapi baris profil admin belum ada di tabel public.profiles. Jalankan SQL "Migrasi: Tetapkan Administrator" di SQL Editor Supabase.'
          );
        }
        const fallbackUsername = String(
          authData.user.user_metadata?.username ||
            `${(authData.user.email || emailToUse).split('@')[0]}_${authData.user.id.slice(0, 6)}`
        );
        const { data: insertedProfile } = await supabase
          .from('profiles')
          .upsert(
            {
              id: authData.user.id,
              email: (authData.user.email || emailToUse).toLowerCase(),
              username: fallbackUsername,
              role: 'parent',
              is_active: true,
            },
            { onConflict: 'id' }
          )
          .select('*')
          .maybeSingle();

        profile = (insertedProfile as UserProfile | null) || {
          id: authData.user.id,
          email: (authData.user.email || emailToUse).toLowerCase(),
          username: fallbackUsername,
          role: 'parent',
          is_active: true,
          created_at: new Date().toISOString(),
        };
      }

      if (expectedRole && profile.role !== expectedRole) {
        await supabase.auth.signOut();
        throw new Error(
          expectedRole === 'admin'
            ? 'Akun ini tidak memiliki hak akses administrator.'
            : 'Silakan masuk melalui portal administrator.'
        );
      }

      if (profile.role === 'parent') {
        const { data: parentRegs, error: regCheckErr } = await supabase
          .from('registrations')
          .select('id, registration_status')
          .eq('parent_user_id', authData.user.id);
        if (regCheckErr) {
          await supabase.auth.signOut();
          throw new Error(
            formatSupabaseReadableError(
              regCheckErr,
              'Gagal memeriksa status verifikasi pendaftaran Anda.'
            )
          );
        }
        const regIds = (parentRegs || []).map((r) => r.id);
        let paymentsByReg = new Map<string, string>();
        if (regIds.length > 0) {
          const { data: payRows } = await supabase
            .from('payments')
            .select('registration_id, payment_status')
            .in('registration_id', regIds);
          for (const p of payRows || []) {
            paymentsByReg.set(p.registration_id, p.payment_status);
          }
        }
        const normalizedRegs = (parentRegs || []).map((row) => ({
          registration_status: row.registration_status as RegistrationStatus,
          payment: paymentsByReg.has(row.id)
            ? { payment_status: paymentsByReg.get(row.id) }
            : null,
        }));
        const access = evaluateParentLoginAccess(normalizedRegs, profile.is_active);
        if (!access.allowed) {
          await supabase.auth.signOut();
          const err = new Error(
            access.message || 'Akun Anda masih menunggu verifikasi admin.'
          ) as Error & { code?: string };
          err.code =
            access.reason === 'pending_verification'
              ? 'PENDING_ADMIN_VERIFICATION'
              : 'ACCOUNT_DISABLED';
          throw err;
        }
      } else if (!profile.is_active) {
        await supabase.auth.signOut();
        throw new Error('Akun Anda sedang dinonaktifkan oleh administrator.');
      }

      const { data: parentProfile } = await supabase
        .from('parent_profiles')
        .select('*')
        .eq('user_id', authData.user.id)
        .maybeSingle();

      return {
        token: authData.session.access_token,
        user: profile,
        parentProfile: (parentProfile as ParentProfile) || null,
      };
    }

    return apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, rememberMe, expectedRole }),
    });
  },

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    if (supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw new Error(error.message);
      return {
        message: 'Tautan reset password telah dikirim ke alamat email Anda.',
      };
    }
    return apiRequest('/api/auth/reset-password-request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async changePassword(
    token: string,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ message: string }> {
    if (supabase) {
      if (newPassword !== confirmPassword || newPassword.length < 8) {
        throw new Error('Password baru minimal 8 karakter dan harus cocok.');
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      return { message: 'Password berhasil diperbarui.' };
    }
    return apiRequest(
      '/api/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      },
      token
    );
  },

  async uploadPaymentProof(
    file: File,
    token?: string | null
  ): Promise<{ filePath: string; fileName: string; fileMime: string }> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id || 'pending';
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      const objectPath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const { error } = await supabase.storage
        .from('payment-proofs')
        .upload(objectPath, file, { upsert: false, contentType: file.type });
      if (error) throw new Error(`Gagal mengunggah bukti pembayaran: ${error.message}`);
      return {
        filePath: objectPath,
        fileName: file.name,
        fileMime: file.type,
      };
    }

    const formData = new FormData();
    formData.append('file', file);
    return apiRequest(
      '/api/uploads/payment-proof',
      { method: 'POST', body: formData },
      token
    );
  },

  async uploadStudentDocument(
    file: File,
    token?: string | null
  ): Promise<{ filePath: string; fileName: string; fileMime: string; fileSize: number }> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id || 'pending';
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      const objectPath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;

      const primary = await supabase.storage
        .from('student-documents')
        .upload(objectPath, file, { upsert: false, contentType: file.type });

      if (!primary.error) {
        return {
          filePath: `student-documents::${objectPath}`,
          fileName: file.name,
          fileMime: file.type,
          fileSize: file.size,
        };
      }

      // Fallback ke payment-proofs apabila bucket student-documents belum dibuat pada proyek Supabase lama
      const fallbackPath = `${userId}/docs/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const fallback = await supabase.storage
        .from('payment-proofs')
        .upload(fallbackPath, file, { upsert: false, contentType: file.type });

      if (fallback.error) {
        throw new Error(`Gagal mengunggah dokumen: ${fallback.error.message || primary.error.message}`);
      }

      return {
        filePath: `payment-proofs::${fallbackPath}`,
        fileName: file.name,
        fileMime: file.type,
        fileSize: file.size,
      };
    }

    const formData = new FormData();
    formData.append('file', file);
    return apiRequest(
      '/api/uploads/student-document',
      { method: 'POST', body: formData },
      token
    );
  },

  async getProofPreviewUrl(filePath: string, token: string): Promise<string> {
    if (supabase) {
      const { bucket, objectPath } = parseStorageLocation(filePath);
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(objectPath, 300);
      if (error || !data?.signedUrl) {
        throw new Error('Gagal membuat tautan pratinjau file.');
      }
      return data.signedUrl;
    }

    const res = await fetch(`/api/files/${encodeURIComponent(filePath)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error('Gagal memuat pratinjau dokumen.');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async submitRegistration(
    payload: RegistrationSubmitPayload,
    token?: string | null,
    pendingFile?: File | null
  ): Promise<AuthResponse & { registration: RegistrationRecord }> {
    if (supabase) {
      let activeSessionToken = token;
      let userId: string | undefined;

      if (!activeSessionToken) {
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email: payload.email.trim(),
          password: payload.password || '',
          options: {
            data: { username: payload.username.trim(), role: 'parent', psb_signup: true },
          },
        });
        if (signUpErr || !signUpData.user) {
          const msg = (signUpErr?.message || '').toLowerCase();
          if (msg.includes('already registered')) {
            // Pulihkan pendaftaran yang terputus sebelumnya bila belum ada satupun data pendaftaran
            const { data: recoverySignIn, error: recErr } = await supabase.auth.signInWithPassword({
              email: payload.email.trim(),
              password: payload.password || '',
            });
            if (!recErr && recoverySignIn.user && recoverySignIn.session) {
              const { data: existingRegs } = await supabase
                .from('registrations')
                .select('id')
                .eq('parent_user_id', recoverySignIn.user.id)
                .limit(1);
              if (!existingRegs || existingRegs.length === 0) {
                userId = recoverySignIn.user.id;
                activeSessionToken = recoverySignIn.session.access_token;
              } else {
                await supabase.auth.signOut();
                throw new Error(
                  'Email ini sudah terdaftar dan memiliki data pendaftaran. Silakan masuk melalui Login Orang Tua.'
                );
              }
            } else if ((recErr?.message || '').toLowerCase().includes('email not confirmed')) {
              throw new Error(
                'Email ini sudah terdaftar tetapi belum terkonfirmasi di database Supabase. Pastikan Admin sudah menjalankan "Migrasi 003: Auto-Konfirmasi Akun Ortu" di menu Admin → Database Supabase → SQL Editor.'
              );
            } else {
              throw new Error(
                'Email ini sudah terdaftar di Supabase. Silakan masuk (Login Orang Tua) terlebih dahulu lalu lanjutkan pendaftaran.'
              );
            }
          } else {
            throw new Error(formatSupabaseReadableError(signUpErr, 'Gagal membuat akun orang tua di Supabase.'));
          }
        } else {
          userId = signUpData.user.id;
          activeSessionToken = signUpData.session?.access_token || '';
          if (!activeSessionToken) {
            // Trigger 003 otomatis mengisi email_confirmed_at saat insert auth.users; coba sign-in langsung
            const { data: autoSignIn, error: autoSignInErr } =
              await supabase.auth.signInWithPassword({
                email: payload.email.trim(),
                password: payload.password || '',
              });
            if (!autoSignInErr && autoSignIn.session?.access_token) {
              activeSessionToken = autoSignIn.session.access_token;
              userId = autoSignIn.user?.id || userId;
            } else {
              throw new Error(
                'Akun dibuat tetapi Supabase Auth belum mengizinkan sesi langsung. Jalankan skrip "Migrasi 003: Auto-Konfirmasi Akun Ortu" sekali di Admin → Database Supabase → SQL Editor agar pendaftar tidak perlu konfirmasi email manual.'
              );
            }
          }
        }
      } else {
        const { data: uData } = await supabase.auth.getUser();
        userId = uData.user?.id;
      }

      let proofPath = payload.proof_file_path || null;
      let proofName = payload.proof_file_name || null;
      let proofMime = payload.proof_file_mime || null;

      if (pendingFile && userId && !proofPath) {
        const uploaded = await this.uploadPaymentProof(pendingFile, activeSessionToken);
        proofPath = uploaded.filePath;
        proofName = uploaded.fileName;
        proofMime = uploaded.fileMime;
      }

      const overview = await this.getPublicOverview();
      const feeBreakdown = calculateRegistrationFee(
        payload.unit as never,
        payload.education_levels,
        overview.fees,
        overview.settings.pra_dasar_multi_fee_rule,
        payload.special_needs
      );
      const ageInfo = calculateAgeFromBirthDate(payload.birth_date);

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('create_registration_with_payment', {
        payload: {
          ...payload,
          age: ageInfo.years,
          age_label: ageInfo.label,
          payment_amount: feeBreakdown.totalFee,
          base_fee_amount: feeBreakdown.baseFee,
          inclusion_fee_amount: feeBreakdown.inclusionFee,
          proof_file_path: proofPath,
          proof_file_name: proofName,
          proof_file_mime: proofMime,
        },
      });
      if (rpcErr || !rpcRes) {
        throw new Error(formatSupabaseReadableError(rpcErr, 'Gagal menyimpan data pendaftaran ke Supabase.'));
      }

      const list = await this.getParentRegistrations(activeSessionToken || '');
      const created = list.find((r) => r.id === rpcRes.registration_id) || list[0];
      if (!created) {
        throw new Error('Pendaftaran berhasil dikirim, namun gagal memuat ulang ringkasan data. Silakan cek Dashboard Orang Tua.');
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      const { data: parentProfile } = await supabase
        .from('parent_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const resolvedUser: UserProfile = (profile as UserProfile | null) || {
        id: userId || '',
        email: payload.email.trim().toLowerCase(),
        username: payload.username.trim(),
        role: 'parent',
        is_active: true,
        created_at: new Date().toISOString(),
      };

      const isNewUnverifiedRegistration = !token;
      if (isNewUnverifiedRegistration) {
        // Orang tua baru dapat login setelah diverifikasi oleh administrator
        await supabase.auth.signOut();
      }

      return {
        token: isNewUnverifiedRegistration ? '' : activeSessionToken || '',
        pendingVerification: isNewUnverifiedRegistration,
        user: resolvedUser,
        parentProfile: (parentProfile as ParentProfile) || null,
        registration: created,
      };
    }

    return apiRequest(
      '/api/registrations/submit',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async getParentRegistrations(token: string): Promise<RegistrationRecord[]> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id;
      if (!userId) return [];
      const { data, error } = await supabase
        .from('registrations')
        .select('*, parent_profile:parent_profiles(*), payment:payments(*, history:payment_status_history(*))')
        .eq('parent_user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);

      const baseRows = (data || []).map((row) => ({
        ...row,
        payment: Array.isArray(row.payment) ? row.payment[0] : row.payment,
      })) as RegistrationRecord[];

      const regIds = baseRows.map((r) => r.id);
      if (regIds.length === 0) return baseRows;

      const [dossierRes, docRes] = await Promise.all([
        supabase.from('student_dossiers').select('*').in('registration_id', regIds),
        supabase.from('student_documents').select('*').in('registration_id', regIds).order('uploaded_at', { ascending: false }),
      ]);

      const dossierMap = new Map<string, { student_extended?: StudentExtendedProfile; health_profile?: StudentHealthProfile; post_verification_completed?: boolean }>();
      if (!dossierRes.error || !isMissingRelationError(dossierRes.error)) {
        for (const d of (dossierRes.data || []) as Array<Record<string, unknown>>) {
          dossierMap.set(String(d.registration_id), {
            student_extended: (d.student_extended as StudentExtendedProfile) || null,
            health_profile: (d.health_profile as StudentHealthProfile) || null,
            post_verification_completed: Boolean(d.post_verification_completed),
          });
        }
      }

      const docsMap = new Map<string, StudentDocumentItem[]>();
      if (!docRes.error || !isMissingRelationError(docRes.error)) {
        for (const doc of (docRes.data || []) as StudentDocumentItem[]) {
          const list = docsMap.get(doc.registration_id) || [];
          list.push(doc);
          docsMap.set(doc.registration_id, list);
        }
      }

      return baseRows.map((r) => {
        const dossier = dossierMap.get(r.id);
        return {
          ...r,
          student_extended: dossier?.student_extended || null,
          health_profile: dossier?.health_profile || null,
          post_verification_completed: Boolean(dossier?.post_verification_completed),
          documents: docsMap.get(r.id) || [],
        };
      });
    }

    const res = await apiRequest<{ registrations: RegistrationRecord[] }>(
      '/api/parent/registrations',
      {},
      token
    );
    return res.registrations;
  },

  async updateParentProfile(
    token: string,
    payload: {
      father_name: string;
      mother_name: string;
      father_phone: string;
      mother_phone: string;
      address: string;
    }
  ): Promise<ParentProfile> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id;
      if (!userId) {
        throw new Error('Sesi orang tua tidak ditemukan. Silakan login kembali.');
      }
      const { data, error } = await supabase
        .from('parent_profiles')
        .upsert({ user_id: userId, ...payload }, { onConflict: 'user_id' })
        .select('*')
        .maybeSingle();
      if (error) throw new Error(formatSupabaseReadableError(error, 'Gagal memperbarui profil orang tua.'));
      if (!data) throw new Error('Data profil orang tua gagal disimpan ke Supabase.');
      return data as ParentProfile;
    }

    const res = await apiRequest<{ parentProfile: ParentProfile }>(
      '/api/parent/profile',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
    return res.parentProfile;
  },

  async updateParentRegistration(
    token: string,
    registrationId: string,
    payload: Partial<RegistrationRecord>
  ): Promise<RegistrationRecord> {
    if (supabase) {
      const { data, error } = await supabase
        .from('registrations')
        .update(payload)
        .eq('id', registrationId)
        .select('*, parent_profile:parent_profiles(*), payment:payments(*)')
        .maybeSingle();
      if (error) throw new Error(formatSupabaseReadableError(error, 'Gagal memperbarui data pendaftaran.'));
      if (!data) throw new Error('Data pendaftaran tidak ditemukan atau sudah dikunci oleh administrator.');
      return {
        ...data,
        payment: Array.isArray(data.payment) ? data.payment[0] : data.payment,
      } as RegistrationRecord;
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/parent/registrations/${registrationId}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
    return res.registration;
  },

  async reuploadPaymentProof(
    token: string,
    paymentId: string,
    fileInfo: { proof_file_path: string; proof_file_name: string; proof_file_mime: string }
  ): Promise<RegistrationRecord> {
    if (supabase) {
      const { error } = await supabase
        .from('payments')
        .update({
          ...fileInfo,
          payment_status: 'pending_verification',
          admin_notes: null,
        })
        .eq('id', paymentId);
      if (error) throw new Error(formatSupabaseReadableError(error, 'Gagal mengunggah ulang bukti pembayaran.'));
      const list = await this.getParentRegistrations(token);
      const updated = list.find((r) => r.payment?.id === paymentId) || list[0];
      if (!updated) throw new Error('Data pembayaran tidak ditemukan setelah pembaruan.');
      return updated;
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/parent/payments/${paymentId}/reupload`,
      { method: 'POST', body: JSON.stringify(fileInfo) },
      token
    );
    return res.registration;
  },

  async savePostVerificationDossier(
    token: string,
    registrationId: string,
    payload: {
      student_extended: StudentExtendedProfile;
      parent_extended: ParentExtendedProfile;
      health_profile: StudentHealthProfile;
      parent_basic?: {
        father_name: string;
        mother_name: string;
        father_phone: string;
        mother_phone: string;
        address: string;
      };
    }
  ): Promise<{ registration: RegistrationRecord; parentProfile: ParentProfile | null }> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id;
      if (!userId) throw new Error('Sesi orang tua tidak ditemukan.');

      let updatedParentProfile: ParentProfile | null = null;
      const parentUpdate: Record<string, unknown> = {
        user_id: userId,
        extended_profile: payload.parent_extended,
      };
      if (payload.parent_basic) {
        parentUpdate.father_name = payload.parent_basic.father_name;
        parentUpdate.mother_name = payload.parent_basic.mother_name;
        parentUpdate.father_phone = payload.parent_basic.father_phone;
        parentUpdate.mother_phone = payload.parent_basic.mother_phone;
        parentUpdate.address = payload.parent_basic.address;
      }

      const { data: ppData, error: ppErr } = await supabase
        .from('parent_profiles')
        .upsert(parentUpdate, { onConflict: 'user_id' })
        .select('*')
        .maybeSingle();
      if (ppErr) throw new Error(formatSupabaseReadableError(ppErr, 'Gagal menyimpan data lengkap orang tua.'));
      updatedParentProfile = (ppData as ParentProfile) || null;

      const existingRegs = await this.getParentRegistrations(token);
      const targetReg = existingRegs.find((r) => r.id === registrationId);
      const simulatedReg: RegistrationRecord | null = targetReg
        ? {
            ...targetReg,
            student_extended: payload.student_extended,
            health_profile: payload.health_profile,
          }
        : null;
      const completed = simulatedReg
        ? computeDossierCompletion(simulatedReg, updatedParentProfile).percentage === 100
        : false;

      const { error: dErr } = await supabase
        .from('student_dossiers')
        .upsert(
          {
            registration_id: registrationId,
            student_extended: payload.student_extended,
            health_profile: payload.health_profile,
            post_verification_completed: completed,
          },
          { onConflict: 'registration_id' }
        );
      if (dErr) {
        if (isMissingRelationError(dErr)) {
          throw new Error(
            'Tabel kelengkapan siswa (student_dossiers) belum dibuat di Supabase. Jalankan "Migrasi 002: Kelengkapan Data Siswa" di menu Database Supabase -> SQL Editor.'
          );
        }
        throw new Error(formatSupabaseReadableError(dErr, 'Gagal menyimpan profil lengkap & kesehatan siswa.'));
      }

      const refreshed = await this.getParentRegistrations(token);
      const updatedReg = refreshed.find((r) => r.id === registrationId);
      if (!updatedReg) throw new Error('Data pendaftaran tidak ditemukan setelah penyimpanan.');

      return { registration: updatedReg, parentProfile: updatedParentProfile };
    }

    return apiRequest<{ registration: RegistrationRecord; parentProfile: ParentProfile | null }>(
      `/api/parent/registrations/${registrationId}/dossier`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  async saveStudentDocument(
    token: string,
    registrationId: string,
    doc: {
      doc_type: StudentDocumentType;
      doc_label: string;
      file_path: string;
      file_name: string;
      file_mime: string;
      file_size: number;
    }
  ): Promise<{ registration: RegistrationRecord }> {
    if (supabase) {
      if (doc.doc_type !== 'dokumen_pendukung') {
        const { data: existingDocs } = await supabase
          .from('student_documents')
          .select('id, file_path')
          .eq('registration_id', registrationId)
          .eq('doc_type', doc.doc_type);

        if (existingDocs && existingDocs.length > 0) {
          for (const old of existingDocs) {
            const { bucket, objectPath } = parseStorageLocation(old.file_path);
            await supabase.storage.from(bucket).remove([objectPath]).catch(() => undefined);
          }
          await supabase
            .from('student_documents')
            .delete()
            .eq('registration_id', registrationId)
            .eq('doc_type', doc.doc_type);
        }
      }

      const { error: insErr } = await supabase.from('student_documents').insert({
        registration_id: registrationId,
        ...doc,
      });
      if (insErr) {
        if (isMissingRelationError(insErr)) {
          throw new Error(
            'Tabel student_documents belum dibuat di Supabase. Jalankan "Migrasi 002" di SQL Editor Supabase.'
          );
        }
        throw new Error(formatSupabaseReadableError(insErr, 'Gagal menyimpan metadata dokumen.'));
      }

      const refreshed = await this.getParentRegistrations(token);
      const updatedReg = refreshed.find((r) => r.id === registrationId);
      if (!updatedReg) throw new Error('Data pendaftaran tidak ditemukan.');
      return { registration: updatedReg };
    }

    return apiRequest<{ registration: RegistrationRecord }>(
      `/api/parent/registrations/${registrationId}/documents`,
      { method: 'POST', body: JSON.stringify(doc) },
      token
    );
  },

  async deleteStudentDocument(
    token: string,
    registrationId: string,
    docId: string
  ): Promise<{ registration: RegistrationRecord }> {
    if (supabase) {
      const { data: docRow } = await supabase
        .from('student_documents')
        .select('file_path')
        .eq('id', docId)
        .maybeSingle();

      const { error: delErr } = await supabase.from('student_documents').delete().eq('id', docId);
      if (delErr) throw new Error(formatSupabaseReadableError(delErr, 'Gagal menghapus dokumen.'));

      if (docRow?.file_path) {
        const { bucket, objectPath } = parseStorageLocation(docRow.file_path);
        await supabase.storage.from(bucket).remove([objectPath]).catch(() => undefined);
      }

      const refreshed = await this.getParentRegistrations(token);
      const updatedReg = refreshed.find((r) => r.id === registrationId);
      if (!updatedReg) throw new Error('Data pendaftaran tidak ditemukan.');
      return { registration: updatedReg };
    }

    return apiRequest<{ registration: RegistrationRecord }>(
      `/api/parent/documents/${docId}`,
      { method: 'DELETE' },
      token
    );
  },

  async getAdminDashboard(token: string): Promise<AdminDashboardPayload> {
    if (supabase) {
      const [overview, { data: regs, error: rErr }, { data: anns }, { data: fees }, { data: quotas }, { data: profiles }, dossierRes, docRes] =
        await Promise.all([
          this.getPublicOverview(),
          supabase
            .from('registrations')
            .select('*, parent_profile:parent_profiles(*), payment:payments(*, history:payment_status_history(*))')
            .order('created_at', { ascending: false }),
          supabase.from('announcements').select('*').order('created_at', { ascending: false }),
          supabase.from('registration_fees').select('*'),
          supabase.from('school_quotas').select('*'),
          supabase.from('profiles').select('*').order('created_at', { ascending: false }),
          supabase.from('student_dossiers').select('*'),
          supabase.from('student_documents').select('*').order('uploaded_at', { ascending: false }),
        ]);
      if (rErr) throw new Error(formatSupabaseReadableError(rErr, 'Gagal memuat data pendaftar dari Supabase.'));

      const dossierMap = new Map<string, { student_extended?: StudentExtendedProfile; health_profile?: StudentHealthProfile; post_verification_completed?: boolean }>();
      if (!dossierRes.error || !isMissingRelationError(dossierRes.error)) {
        for (const d of (dossierRes.data || []) as Array<Record<string, unknown>>) {
          dossierMap.set(String(d.registration_id), {
            student_extended: (d.student_extended as StudentExtendedProfile) || null,
            health_profile: (d.health_profile as StudentHealthProfile) || null,
            post_verification_completed: Boolean(d.post_verification_completed),
          });
        }
      }

      const docsMap = new Map<string, StudentDocumentItem[]>();
      if (!docRes.error || !isMissingRelationError(docRes.error)) {
        for (const doc of (docRes.data || []) as StudentDocumentItem[]) {
          const list = docsMap.get(doc.registration_id) || [];
          list.push(doc);
          docsMap.set(doc.registration_id, list);
        }
      }

      const normalizedRegs = (regs || []).map((row) => {
        const payment = Array.isArray(row.payment) ? row.payment[0] : row.payment;
        const dossier = dossierMap.get(row.id);
        return {
          ...row,
          payment,
          student_extended: dossier?.student_extended || null,
          health_profile: dossier?.health_profile || null,
          post_verification_completed: Boolean(dossier?.post_verification_completed),
          documents: docsMap.get(row.id) || [],
        };
      }) as RegistrationRecord[];

      const enrichedUsers = ((profiles || []) as UserProfile[]).map((u) => {
        const userRegs = normalizedRegs.filter((r) => r.parent_user_id === u.id);
        const firstPp = userRegs.find((r) => r.parent_profile)?.parent_profile;
        const verifiedCount = userRegs.filter(
          (r) =>
            r.registration_status === 'verified' ||
            r.registration_status === 'accepted' ||
            r.payment?.payment_status === 'verified'
        ).length;
        return {
          ...u,
          father_name: firstPp?.father_name ?? '',
          mother_name: firstPp?.mother_name ?? '',
          registrations_count: userRegs.length,
          verified_registrations_count: verifiedCount,
        };
      });

      const activeYear = overview.settings.academic_year;
      const defaultQuotas: SchoolQuota[] = (['Pra Dasar', 'SD', 'SMP', 'SMA'] as const).map((unit) => ({
        id: `default-q-${unit}`,
        academic_year: activeYear,
        unit,
        quota: unit === 'Pra Dasar' ? 60 : unit === 'SD' ? 112 : 96,
        updated_at: new Date().toISOString(),
      }));

      const defaultFees: RegistrationFeeConfig[] = [
        { id: 'default-f-toddler', unit: 'Pra Dasar', education_level: 'Toddler', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-pg', unit: 'Pra Dasar', education_level: 'Playgroup', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-tka', unit: 'Pra Dasar', education_level: 'TK A', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-tkb', unit: 'Pra Dasar', education_level: 'TK B', fee_amount: 500000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-sd', unit: 'SD', education_level: 'Kelas 1', fee_amount: 800000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-smp', unit: 'SMP', education_level: 'Kelas 7', fee_amount: 850000, additional_inclusion_fee: 200000, academic_year: activeYear },
        { id: 'default-f-sma', unit: 'SMA', education_level: 'Kelas 10', fee_amount: 950000, additional_inclusion_fee: 200000, academic_year: activeYear },
      ];

      return {
        overview,
        registrations: normalizedRegs,
        allAnnouncements: (anns || []) as Announcement[],
        allFees: ((fees && fees.length > 0 ? fees : defaultFees) as RegistrationFeeConfig[]),
        allQuotas: ((quotas && quotas.length > 0 ? quotas : defaultQuotas) as SchoolQuota[]),
        users: enrichedUsers,
      };
    }

    return apiRequest<AdminDashboardPayload>('/api/admin/dashboard', {}, token);
  },

  async verifyPayment(
    token: string,
    paymentId: string,
    decision: 'verified' | 'rejected',
    admin_notes: string
  ): Promise<RegistrationRecord> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const { data: prevPay } = await supabase
        .from('payments')
        .select('payment_status')
        .eq('id', paymentId)
        .maybeSingle();

      const { data: pay, error: payErr } = await supabase
        .from('payments')
        .update({
          payment_status: decision,
          verified_by: userRes.user?.id || null,
          verified_at: new Date().toISOString(),
          admin_notes,
        })
        .eq('id', paymentId)
        .select('*')
        .maybeSingle();
      if (payErr) throw new Error(formatSupabaseReadableError(payErr, 'Gagal memverifikasi pembayaran di Supabase.'));
      if (!pay) throw new Error('Data pembayaran tidak ditemukan atau Anda tidak memiliki izin verifikasi admin.');

      const { data: updatedReg, error: regErr } = await supabase
        .from('registrations')
        .update({
          registration_status: decision === 'verified' ? 'verified' : 'submitted',
          allow_parent_edit: decision !== 'verified',
        })
        .eq('id', pay.registration_id)
        .select('parent_user_id')
        .maybeSingle();
      if (regErr) throw new Error(formatSupabaseReadableError(regErr, 'Gagal memperbarui status pendaftaran.'));

      if (decision === 'verified' && updatedReg?.parent_user_id) {
        await supabase
          .from('profiles')
          .update({ is_active: true })
          .eq('id', updatedReg.parent_user_id);
        await confirmParentAuthInSupabase(token, updatedReg.parent_user_id);
      }

      await supabase.from('payment_status_history').insert({
        payment_id: paymentId,
        previous_status: prevPay?.payment_status || 'pending_verification',
        new_status: decision,
        notes: admin_notes || (decision === 'verified' ? 'Pembayaran diverifikasi admin' : 'Pembayaran ditolak admin'),
        changed_by: userRes.user?.id || null,
        changed_by_name: 'Administrator',
      });

      const dash = await this.getAdminDashboard(token);
      const updated = dash.registrations.find((r) => r.payment?.id === paymentId);
      if (!updated) throw new Error('Data pendaftar tidak ditemukan setelah verifikasi.');
      return updated;
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/admin/payments/${paymentId}/verify`,
      { method: 'POST', body: JSON.stringify({ decision, admin_notes }) },
      token
    );
    return res.registration;
  },

  async updateRegistrationStatus(
    token: string,
    registrationId: string,
    registration_status: RegistrationStatus,
    allow_parent_edit: boolean,
    options?: { verify_payment?: boolean }
  ): Promise<RegistrationRecord> {
    if (supabase) {
      const { data, error } = await supabase
        .from('registrations')
        .update({ registration_status, allow_parent_edit })
        .eq('id', registrationId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(formatSupabaseReadableError(error, 'Gagal memperbarui status pendaftaran.'));
      if (!data) throw new Error('Data pendaftaran tidak ditemukan atau hak akses admin diperlukan.');
      if ((registration_status === 'verified' || registration_status === 'accepted') && data.parent_user_id) {
        await supabase.from('profiles').update({ is_active: true }).eq('id', data.parent_user_id);
        await confirmParentAuthInSupabase(token, data.parent_user_id);
        if (options?.verify_payment) {
          const { data: userRes } = await supabase.auth.getUser();
          const { data: payRow } = await supabase
            .from('payments')
            .select('id, payment_status')
            .eq('registration_id', registrationId)
            .maybeSingle();
          if (payRow && payRow.payment_status !== 'verified') {
            await supabase
              .from('payments')
              .update({
                payment_status: 'verified',
                verified_by: userRes.user?.id || null,
                verified_at: new Date().toISOString(),
                admin_notes: 'Diverifikasi oleh administrator melalui Data Pendaftar.',
              })
              .eq('id', payRow.id);
            await supabase.from('payment_status_history').insert({
              payment_id: payRow.id,
              previous_status: payRow.payment_status,
              new_status: 'verified',
              notes: 'Diverifikasi oleh administrator melalui Data Pendaftar.',
              changed_by: userRes.user?.id || null,
              changed_by_name: 'Administrator',
            });
          }
        }
      }
      return data as RegistrationRecord;
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/admin/registrations/${registrationId}/status`,
      {
        method: 'PUT',
        body: JSON.stringify({
          registration_status,
          allow_parent_edit,
          verify_payment: Boolean(options?.verify_payment),
        }),
      },
      token
    );
    return res.registration;
  },

  async verifyParentAccountAdmin(
    token: string,
    userId: string
  ): Promise<{ user: UserProfile; updatedCount: number }> {
    if (supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      const { data: updatedUser, error: uErr } = await supabase
        .from('profiles')
        .update({ is_active: true })
        .eq('id', userId)
        .select('*')
        .maybeSingle();
      if (uErr) throw new Error(formatSupabaseReadableError(uErr, 'Gagal mengaktifkan akun pengguna.'));
      if (!updatedUser) throw new Error('Profil pengguna tidak ditemukan.');

      await confirmParentAuthInSupabase(token, userId);

      const { data: regs } = await supabase
        .from('registrations')
        .select('id, registration_status')
        .eq('parent_user_id', userId);

      let updatedCount = 0;
      for (const r of regs || []) {
        if (r.registration_status !== 'rejected') {
          if (r.registration_status !== 'verified' && r.registration_status !== 'accepted') {
            await supabase
              .from('registrations')
              .update({ registration_status: 'verified', allow_parent_edit: false })
              .eq('id', r.id);
            updatedCount += 1;
          }
          const { data: pay } = await supabase
            .from('payments')
            .select('id, payment_status')
            .eq('registration_id', r.id)
            .maybeSingle();
          if (pay && pay.payment_status !== 'verified') {
            await supabase
              .from('payments')
              .update({
                payment_status: 'verified',
                verified_by: userRes.user?.id || null,
                verified_at: new Date().toISOString(),
                admin_notes: 'Akun & pendaftaran diverifikasi oleh administrator.',
              })
              .eq('id', pay.id);
            await supabase.from('payment_status_history').insert({
              payment_id: pay.id,
              previous_status: pay.payment_status,
              new_status: 'verified',
              notes: 'Akun & pendaftaran diverifikasi oleh administrator.',
              changed_by: userRes.user?.id || null,
              changed_by_name: 'Administrator',
            });
          }
        }
      }

      return { user: updatedUser as UserProfile, updatedCount };
    }

    return apiRequest<{ user: UserProfile; updatedCount: number }>(
      `/api/admin/users/${userId}/verify-account`,
      { method: 'POST' },
      token
    );
  },

  async saveSchoolSettings(
    token: string,
    payload: {
      settings: SchoolSettings;
      quotas: SchoolQuota[];
      fees: RegistrationFeeConfig[];
    }
  ): Promise<{ overview: PublicDashboardOverview }> {
    if (supabase) {
      const { error: sErr } = await supabase
        .from('school_settings')
        .upsert(
          {
            academic_year: payload.settings.academic_year,
            registration_open: payload.settings.registration_open,
            registration_start: payload.settings.registration_start,
            registration_end: payload.settings.registration_end,
            available_paths: payload.settings.available_paths,
            pra_dasar_multi_fee_rule: payload.settings.pra_dasar_multi_fee_rule,
            bank_name: payload.settings.bank_name,
            account_number: payload.settings.account_number,
            account_holder: payload.settings.account_holder,
            unit_levels: payload.settings.unit_levels,
          },
          { onConflict: 'academic_year' }
        );
      if (sErr) throw new Error(formatSupabaseReadableError(sErr, 'Gagal menyimpan pengaturan umum PSB ke Supabase.'));

      if (payload.quotas.length > 0) {
        const { error: qErr } = await supabase
          .from('school_quotas')
          .upsert(
            payload.quotas.map((q) => ({
              academic_year: q.academic_year || payload.settings.academic_year,
              unit: q.unit,
              quota: q.quota,
            })),
            { onConflict: 'academic_year,unit' }
          );
        if (qErr) throw new Error(formatSupabaseReadableError(qErr, 'Gagal menyimpan kuota unit ke Supabase.'));
      }

      if (payload.fees.length > 0) {
        const { error: fErr } = await supabase
          .from('registration_fees')
          .upsert(
            payload.fees.map((f) => ({
              academic_year: f.academic_year || payload.settings.academic_year,
              unit: f.unit,
              education_level: f.education_level,
              fee_amount: f.fee_amount,
              additional_inclusion_fee: f.additional_inclusion_fee,
            })),
            { onConflict: 'academic_year,unit,education_level' }
          );
        if (fErr) throw new Error(formatSupabaseReadableError(fErr, 'Gagal menyimpan tarif formulir ke Supabase.'));
      }

      return { overview: await this.getPublicOverview() };
    }

    return apiRequest('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },

  async createAnnouncement(
    token: string,
    payload: { title: string; content: string; is_active: boolean }
  ): Promise<{ allAnnouncements: Announcement[] }> {
    if (supabase) {
      const { error: insErr } = await supabase.from('announcements').insert(payload);
      if (insErr) throw new Error(formatSupabaseReadableError(insErr, 'Gagal menerbitkan pengumuman ke Supabase.'));
      const { data, error: selErr } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false });
      if (selErr) throw new Error(formatSupabaseReadableError(selErr, 'Gagal memuat ulang pengumuman.'));
      return { allAnnouncements: (data || []) as Announcement[] };
    }
    return apiRequest('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },

  async updateAnnouncement(
    token: string,
    id: string,
    payload: Partial<Announcement>
  ): Promise<{ allAnnouncements: Announcement[] }> {
    if (supabase) {
      const { error: updErr } = await supabase.from('announcements').update(payload).eq('id', id);
      if (updErr) throw new Error(formatSupabaseReadableError(updErr, 'Gagal memperbarui pengumuman di Supabase.'));
      const { data, error: selErr } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false });
      if (selErr) throw new Error(formatSupabaseReadableError(selErr, 'Gagal memuat ulang pengumuman.'));
      return { allAnnouncements: (data || []) as Announcement[] };
    }
    return apiRequest(`/api/admin/announcements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },

  async deleteAnnouncement(token: string, id: string): Promise<{ allAnnouncements: Announcement[] }> {
    if (supabase) {
      const { error: delErr } = await supabase.from('announcements').delete().eq('id', id);
      if (delErr) throw new Error(formatSupabaseReadableError(delErr, 'Gagal menghapus pengumuman di Supabase.'));
      const { data, error: selErr } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false });
      if (selErr) throw new Error(formatSupabaseReadableError(selErr, 'Gagal memuat ulang pengumuman.'));
      return { allAnnouncements: (data || []) as Announcement[] };
    }
    return apiRequest(`/api/admin/announcements/${id}`, { method: 'DELETE' }, token);
  },

  async updateUserAccount(
    token: string,
    userId: string,
    payload: { is_active?: boolean; role?: UserRole }
  ): Promise<{ user: UserProfile }> {
    if (supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', userId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(formatSupabaseReadableError(error, 'Gagal memperbarui akun pengguna di Supabase.'));
      if (!data) throw new Error('Profil pengguna tidak ditemukan atau hak akses admin diperlukan.');
      return { user: data as UserProfile };
    }
    return apiRequest(`/api/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },

  async getSupabaseAdminOverview(token: string): Promise<{
    config: SupabaseConnectionConfig;
    envConfigured: boolean;
    backupLogs: BackupLogEntry[];
    academicYears: AcademicYearSummary[];
  }> {
    if (supabase) {
      const dash = await this.getAdminDashboard(token);
      const yearSet = new Set<string>();
      yearSet.add(dash.overview.settings.academic_year);
      for (const q of dash.allQuotas) yearSet.add(q.academic_year);
      for (const f of dash.allFees) yearSet.add(f.academic_year);
      for (const r of dash.registrations) yearSet.add(r.academic_year);

      const academicYears: AcademicYearSummary[] = Array.from(yearSet)
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a))
        .map((yr) => {
          const regs = dash.registrations.filter((r) => r.academic_year === yr);
          const verified = regs.filter(
            (r) =>
              r.payment?.payment_status === 'verified' ||
              r.registration_status === 'verified' ||
              r.registration_status === 'accepted'
          ).length;
          return {
            academic_year: yr,
            is_current: yr === dash.overview.settings.academic_year,
            registrations_count: regs.length,
            verified_count: verified,
            payments_count: regs.filter((r) => Boolean(r.payment)).length,
            quotas_count: dash.allQuotas.filter((q) => q.academic_year === yr).length,
            fees_count: dash.allFees.filter((f) => f.academic_year === yr).length,
          };
        });

      return {
        config: {
          supabase_url: import.meta.env.VITE_SUPABASE_URL || '',
          supabase_anon_key: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
          project_label: 'Mode Supabase Online Aktif',
          runtime_enabled: true,
          last_tested_at: new Date().toISOString(),
          last_test_status: 'connected',
          last_test_message: 'Aplikasi sedang terhubung langsung ke Supabase Online.',
          updated_at: new Date().toISOString(),
        },
        envConfigured: isEnvSupabaseConfigured,
        backupLogs: [],
        academicYears,
      };
    }

    const [cfgRes, yearsRes] = await Promise.all([
      apiRequest<{
        config: SupabaseConnectionConfig;
        envConfigured: boolean;
        backupLogs: BackupLogEntry[];
      }>('/api/admin/supabase-config', {}, token),
      apiRequest<{
        academicYears: AcademicYearSummary[];
        backupLogs: BackupLogEntry[];
      }>('/api/admin/academic-years', {}, token),
    ]);

    return {
      config: cfgRes.config,
      envConfigured: cfgRes.envConfigured,
      backupLogs: cfgRes.backupLogs,
      academicYears: yearsRes.academicYears,
    };
  },

  async saveSupabaseConfig(
    token: string,
    payload: Partial<SupabaseConnectionConfig>
  ): Promise<{ config: SupabaseConnectionConfig }> {
    if (payload.runtime_enabled !== undefined) {
      setRuntimeSupabasePublicConfig(
        payload.runtime_enabled && payload.supabase_url && payload.supabase_anon_key
          ? {
              url: payload.supabase_url,
              anonKey: payload.supabase_anon_key,
              enabled: true,
            }
          : null
      );
    }

    if (supabase) {
      return {
        config: {
          supabase_url: payload.supabase_url || '',
          supabase_anon_key: payload.supabase_anon_key || '',
          project_label: payload.project_label || 'PSB Online Sekolah IAS Al-Jannah',
          runtime_enabled: Boolean(payload.runtime_enabled),
          last_tested_at: payload.last_tested_at || new Date().toISOString(),
          last_test_status: payload.last_test_status || 'connected',
          last_test_message: payload.last_test_message || 'Konfigurasi browser diperbarui.',
          updated_at: new Date().toISOString(),
        },
      };
    }

    return apiRequest<{ config: SupabaseConnectionConfig }>(
      '/api/admin/supabase-config',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async testSupabaseConnection(
    url: string,
    anonKey: string
  ): Promise<{
    ok: boolean;
    status: 'connected' | 'schema_missing' | 'error';
    message: string;
    tables: SupabaseTableDiagnostic[];
  }> {
    return probeSupabaseOnlineConnection(url, anonKey);
  },

  async runAdminSqlQuery(token: string, query: string): Promise<SqlQueryResult> {
    if (supabase) {
      const dash = await this.getAdminDashboard(token);
      return evaluateReadOnlySql(query, {
        registrations: dash.registrations as unknown as Array<Record<string, unknown>>,
        payments: dash.registrations
          .map((r) => r.payment)
          .filter(Boolean) as unknown as Array<Record<string, unknown>>,
        school_settings: [dash.overview.settings] as unknown as Array<Record<string, unknown>>,
        school_quotas: dash.allQuotas as unknown as Array<Record<string, unknown>>,
        registration_fees: dash.allFees as unknown as Array<Record<string, unknown>>,
        announcements: dash.allAnnouncements as unknown as Array<Record<string, unknown>>,
        profiles: dash.users as unknown as Array<Record<string, unknown>>,
      });
    }

    return apiRequest<SqlQueryResult>(
      '/api/admin/sql-query',
      {
        method: 'POST',
        body: JSON.stringify({ query }),
      },
      token
    );
  },

  async exportAcademicYearBackup(
    token: string,
    academicYear: string,
    format: 'json' | 'sql' | 'csv',
    exportedBy: string
  ): Promise<{
    filename: string;
    mimeType: string;
    content: string;
    backupLogs?: BackupLogEntry[];
  }> {
    if (supabase) {
      const dash = await this.getAdminDashboard(token);
      const payments = dash.registrations.map((r) => r.payment).filter(Boolean) as PaymentRecord[];
      const parentProfiles = dash.registrations
        .map((r) => r.parent_profile)
        .filter(Boolean) as ParentProfile[];

      const dataset = filterBackupDatasetByAcademicYear(
        academicYear,
        {
          settings: dash.overview.settings,
          quotas: dash.allQuotas,
          fees: dash.allFees,
          announcements: dash.allAnnouncements,
          parentProfiles,
          registrations: dash.registrations,
          payments,
          paymentHistory: [],
          users: dash.users,
        },
        exportedBy
      );

      const safeYearSlug =
        academicYear === 'ALL' ? 'semua-tahun' : academicYear.replace(/[^a-zA-Z0-9_-]+/g, '-');
      const dateSlug = new Date().toISOString().slice(0, 10);
      const filename = `backup-psb-aljannah-${safeYearSlug}-${dateSlug}.${format}`;

      if (format === 'json') {
        return {
          filename,
          mimeType: 'application/json;charset=utf-8',
          content: buildAcademicYearJsonBackup(dataset),
        };
      }
      if (format === 'sql') {
        return {
          filename,
          mimeType: 'application/sql;charset=utf-8',
          content: generateAcademicYearSqlBackup(dataset),
        };
      }
      return {
        filename,
        mimeType: 'text/csv;charset=utf-8',
        content: '\uFEFF' + exportRegistrationsToCSV(dataset.registrations),
      };
    }

    return apiRequest<{
      filename: string;
      mimeType: string;
      content: string;
      backupLogs: BackupLogEntry[];
    }>(
      `/api/admin/backup?academicYear=${encodeURIComponent(academicYear)}&format=${encodeURIComponent(format)}`,
      {},
      token
    );
  },
};
