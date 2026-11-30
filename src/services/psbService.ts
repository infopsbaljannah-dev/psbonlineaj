import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import type {
  Announcement,
  ParentProfile,
  PaymentRecord,
  PublicDashboardOverview,
  PublicQuotaStat,
  RegistrationFeeConfig,
  RegistrationRecord,
  RegistrationStatus,
  SchoolQuota,
  SchoolSettings,
  UserProfile,
  UserRole,
} from '../types/psb';
import { calculateAgeFromBirthDate, calculateRegistrationFee } from '../utils/psbLogic';

export interface AuthResponse {
  token: string;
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
    throw new Error(String(data.error || `Terjadi kesalahan (${res.status}).`));
  }
  return data as T;
}

export const psbService = {
  isSupabaseMode(): boolean {
    return isSupabaseConfigured && supabase !== null;
  },

  async getPublicOverview(): Promise<PublicDashboardOverview> {
    if (supabase) {
      const [{ data: settingsRow, error: sErr }, { data: fees }, { data: announcements }] =
        await Promise.all([
          supabase.from('school_settings').select('*').order('created_at', { ascending: false }).limit(1).single(),
          supabase.from('registration_fees').select('*'),
          supabase.from('announcements').select('*').eq('is_active', true).order('created_at', { ascending: false }),
        ]);
      if (sErr || !settingsRow) {
        throw new Error(sErr?.message || 'Gagal memuat pengaturan PSB dari Supabase.');
      }
      const settings = settingsRow as SchoolSettings;
      const { data: quotaRows, error: qErr } = await supabase.rpc('get_public_quota_stats', {
        target_academic_year: settings.academic_year,
      });
      if (qErr) throw new Error(qErr.message);

      const quotas = (quotaRows || []) as PublicQuotaStat[];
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
      // In Supabase mode, uniqueness is enforced cleanly on Auth signUp + profiles unique constraint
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
        if (resErr || !resolvedEmail) {
          throw new Error('Username tidak ditemukan atau akun tidak aktif.');
        }
        emailToUse = resolvedEmail;
      }

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password,
      });
      if (authErr || !authData.user || !authData.session) {
        throw new Error('Email/username atau password salah.');
      }

      const { data: profile, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authData.user.id)
        .single();
      if (profErr || !profile) {
        throw new Error('Profil pengguna tidak ditemukan.');
      }
      if (!profile.is_active) {
        await supabase.auth.signOut();
        throw new Error('Akun Anda sedang dinonaktifkan oleh administrator.');
      }
      if (expectedRole && profile.role !== expectedRole) {
        await supabase.auth.signOut();
        throw new Error(
          expectedRole === 'admin'
            ? 'Akun ini tidak memiliki hak akses administrator.'
            : 'Silakan masuk melalui portal administrator.'
        );
      }

      const { data: parentProfile } = await supabase
        .from('parent_profiles')
        .select('*')
        .eq('user_id', authData.user.id)
        .maybeSingle();

      return {
        token: authData.session.access_token,
        user: profile as UserProfile,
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

  async getProofPreviewUrl(filePath: string, token: string): Promise<string> {
    if (supabase) {
      const { data, error } = await supabase.storage
        .from('payment-proofs')
        .createSignedUrl(filePath, 300);
      if (error || !data?.signedUrl) {
        throw new Error('Gagal membuat tautan pratinjau file.');
      }
      return data.signedUrl;
    }

    const res = await fetch(`/api/files/${encodeURIComponent(filePath)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error('Gagal memuat pratinjau bukti pembayaran.');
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
          email: payload.email,
          password: payload.password || '',
          options: {
            data: { username: payload.username },
          },
        });
        if (signUpErr || !signUpData.user) {
          throw new Error(signUpErr?.message || 'Gagal membuat akun orang tua.');
        }
        userId = signUpData.user.id;
        activeSessionToken = signUpData.session?.access_token || '';
      } else {
        const { data: uData } = await supabase.auth.getUser();
        userId = uData.user?.id;
      }

      let proofPath = payload.proof_file_path || null;
      let proofName = payload.proof_file_name || null;
      let proofMime = payload.proof_file_mime || null;

      if (pendingFile && userId) {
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
        throw new Error(rpcErr?.message || 'Gagal menyimpan data pendaftaran.');
      }

      const list = await this.getParentRegistrations(activeSessionToken || '');
      const created = list.find((r) => r.id === rpcRes.registration_id) || list[0];
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).single();
      const { data: parentProfile } = await supabase
        .from('parent_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      return {
        token: activeSessionToken || '',
        user: profile as UserProfile,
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
      return (data || []).map((row) => ({
        ...row,
        payment: Array.isArray(row.payment) ? row.payment[0] : row.payment,
      })) as RegistrationRecord[];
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
      const { data, error } = await supabase
        .from('parent_profiles')
        .update(payload)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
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
        .single();
      if (error) throw new Error(error.message);
      return data as RegistrationRecord;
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
      if (error) throw new Error(error.message);
      const list = await this.getParentRegistrations(token);
      return list.find((r) => r.payment?.id === paymentId) || list[0];
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/parent/payments/${paymentId}/reupload`,
      { method: 'POST', body: JSON.stringify(fileInfo) },
      token
    );
    return res.registration;
  },

  async getAdminDashboard(token: string): Promise<AdminDashboardPayload> {
    if (supabase) {
      const [overview, { data: regs, error: rErr }, { data: anns }, { data: fees }, { data: quotas }, { data: profiles }] =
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
        ]);
      if (rErr) throw new Error(rErr.message);
      return {
        overview,
        registrations: (regs || []) as RegistrationRecord[],
        allAnnouncements: (anns || []) as Announcement[],
        allFees: (fees || []) as RegistrationFeeConfig[],
        allQuotas: (quotas || []) as SchoolQuota[],
        users: (profiles || []) as UserProfile[],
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
      const { data: pay } = await supabase
        .from('payments')
        .update({
          payment_status: decision,
          verified_by: userRes.user?.id,
          verified_at: new Date().toISOString(),
          admin_notes,
        })
        .eq('id', paymentId)
        .select('*')
        .single();
      if (pay) {
        await supabase
          .from('registrations')
          .update({
            registration_status: decision === 'verified' ? 'verified' : 'submitted',
            allow_parent_edit: decision !== 'verified',
          })
          .eq('id', pay.registration_id);
      }
      const dash = await this.getAdminDashboard(token);
      return dash.registrations.find((r) => r.payment?.id === paymentId)!;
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
    allow_parent_edit: boolean
  ): Promise<RegistrationRecord> {
    if (supabase) {
      const { data, error } = await supabase
        .from('registrations')
        .update({ registration_status, allow_parent_edit })
        .eq('id', registrationId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as RegistrationRecord;
    }

    const res = await apiRequest<{ registration: RegistrationRecord }>(
      `/api/admin/registrations/${registrationId}/status`,
      { method: 'PUT', body: JSON.stringify({ registration_status, allow_parent_edit }) },
      token
    );
    return res.registration;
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
      await supabase.from('school_settings').update(payload.settings).eq('id', payload.settings.id);
      for (const q of payload.quotas) {
        await supabase.from('school_quotas').update({ quota: q.quota }).eq('id', q.id);
      }
      for (const f of payload.fees) {
        await supabase
          .from('registration_fees')
          .update({
            fee_amount: f.fee_amount,
            additional_inclusion_fee: f.additional_inclusion_fee,
          })
          .eq('id', f.id);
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
      await supabase.from('announcements').insert(payload);
      const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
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
      await supabase.from('announcements').update(payload).eq('id', id);
      const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
      return { allAnnouncements: (data || []) as Announcement[] };
    }
    return apiRequest(`/api/admin/announcements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },

  async deleteAnnouncement(token: string, id: string): Promise<{ allAnnouncements: Announcement[] }> {
    if (supabase) {
      await supabase.from('announcements').delete().eq('id', id);
      const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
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
        .single();
      if (error) throw new Error(error.message);
      return { user: data as UserProfile };
    }
    return apiRequest(`/api/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },
};
