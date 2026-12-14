import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  computePublicOverview,
  enrichRegistration,
  getDefaultSupabaseConfig,
  hashPassword,
  loadDatabase,
  nextRegistrationNumbers,
  saveDatabase,
  UPLOADS_DIR,
  validateMagicBytes,
  verifyPassword,
  type StoredUser,
} from './src/server/store';
import type {
  AcademicYearSummary,
  EducationUnit,
  Gender,
  ParentExtendedProfile,
  PaymentStatus,
  ProcedureContact,
  RegistrationPath,
  RegistrationRecord,
  RegistrationStatus,
  StudentDocumentItem,
  StudentDocumentType,
  StudentExtendedProfile,
  StudentHealthProfile,
  SupabaseTestStatus,
  UserRole,
} from './src/types/psb';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  calculateAgeFromBirthDate,
  calculateRegistrationFee,
  computeDossierCompletion,
  evaluateParentLoginAccess,
  exportRegistrationsToCSV,
  isRegistrationVerified,
  MAX_UPLOAD_SIZE_BYTES,
  validateEmail,
  validateIndonesianPhone,
  validateNik,
  validatePassword,
  validateUsername,
} from './src/utils/psbLogic';
import {
  buildAcademicYearJsonBackup,
  evaluateReadOnlySql,
  filterBackupDatasetByAcademicYear,
  generateAcademicYearSqlBackup,
  validateSupabaseUrl,
} from './src/utils/supabaseAdminLogic';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
}

function signToken(user: StoredUser, rememberMe = false): string {
  const ttlMs = rememberMe ? 1000 * 60 * 60 * 24 * 14 : 1000 * 60 * 60 * 12;
  const payload: TokenPayload = {
    sub: user.id,
    role: user.role,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    is_active: user.is_active,
    created_at: user.created_at,
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login terlebih dahulu.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah kedaluwarsa atau tidak valid.' });
    return;
  }
  const db = loadDatabase();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.is_active) {
    res.status(403).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
    return;
  }
  if (user.role === 'parent') {
    const parentRegs = db.registrations
      .filter((r) => r.parent_user_id === user.id)
      .map((r) => ({
        registration_status: r.registration_status,
        payment: db.payments.find((p) => p.registration_id === r.id) || null,
      }));
    const access = evaluateParentLoginAccess(parentRegs, user.is_active);
    if (!access.allowed) {
      res.status(403).json({
        error: access.message,
        code:
          access.reason === 'pending_verification'
            ? 'PENDING_ADMIN_VERIFICATION'
            : 'ACCOUNT_DISABLED',
      });
      return;
    }
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Hanya administrator yang diizinkan.' });
      return;
    }
    next();
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
});

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Ensure store initialized
  loadDatabase();

  // PUBLIC OVERVIEW
  app.get('/api/public/overview', (_req, res) => {
    const db = loadDatabase();
    res.json(computePublicOverview(db));
  });

  // PUBLIC SUPABASE RUNTIME CONFIG (Publishable anon key only — keeps browsers in sync)
  app.get('/api/public/supabase-runtime', (_req, res) => {
    const db = loadDatabase();
    const cfg = db.supabase_config || getDefaultSupabaseConfig();
    const enabled = Boolean(cfg.runtime_enabled && cfg.supabase_url && cfg.supabase_anon_key);
    res.json({
      enabled,
      url: enabled ? cfg.supabase_url : '',
      anonKey: enabled ? cfg.supabase_anon_key : '',
    });
  });

  // CHECK USERNAME / EMAIL AVAILABILITY (for Step 1 validation)
  app.post('/api/auth/check-availability', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const db = loadDatabase();
    const emailTaken = email ? db.users.some((u) => u.email.toLowerCase() === email) : false;
    const usernameTaken = username
      ? db.users.some((u) => u.username.toLowerCase() === username)
      : false;
    res.json({ emailTaken, usernameTaken });
  });

  // ADMIN BOOTSTRAP STATUS (non-sensitive boolean only)
  app.get('/api/auth/admin-status', (_req, res) => {
    const db = loadDatabase();
    const hasAdmin = db.users.some((u) => u.role === 'admin' && u.is_active);
    const usesEnvPasscode = Boolean(
      process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length > 0
    );
    res.json({ hasAdmin, usesEnvPasscode });
  });

  // FIRST-RUN ADMIN CLAIM / BOOTSTRAP
  app.post('/api/auth/claim-admin', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');
    const passcode = String(req.body?.passcode || '');

    const db = loadDatabase();
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    const hasAdmin = db.users.some((u) => u.role === 'admin' && u.is_active);

    if (hasAdmin) {
      res.status(409).json({
        error: 'Akun administrator sudah terdaftar. Silakan masuk melalui form login admin.',
      });
      return;
    }

    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Kode otorisasi admin tidak valid.' });
        return;
      }
    }

    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Format email administrator tidak valid.' });
      return;
    }
    const unameCheck = validateUsername(username);
    if (!unameCheck.valid) {
      res.status(400).json({ error: unameCheck.error });
      return;
    }
    const passCheck = validatePassword(password, confirmPassword);
    if (!passCheck.valid) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Email sudah digunakan.' });
      return;
    }
    if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'Username sudah digunakan.' });
      return;
    }

    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      email,
      username,
      role: 'admin',
      is_active: true,
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    db.users.push(adminUser);
    saveDatabase(db);

    const token = signToken(adminUser, false);
    res.status(201).json({
      token,
      user: sanitizeUser(adminUser),
      parentProfile: null,
    });
  });

  // LOGIN (Email or Username)
  app.post('/api/auth/login', (req, res) => {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.rememberMe);
    const expectedRole = req.body?.expectedRole as UserRole | undefined;

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email/username dan password wajib diisi.' });
      return;
    }

    const db = loadDatabase();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier
    );

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Email/username atau password salah.' });
      return;
    }

    if (expectedRole && user.role !== expectedRole) {
      res.status(403).json({
        error:
          expectedRole === 'admin'
            ? 'Akun ini bukan akun administrator.'
            : 'Silakan login melalui portal administrator.',
      });
      return;
    }

    if (user.role === 'parent') {
      const parentRegs = db.registrations
        .filter((r) => r.parent_user_id === user.id)
        .map((r) => ({
          registration_status: r.registration_status,
          payment: db.payments.find((p) => p.registration_id === r.id) || null,
        }));
      const access = evaluateParentLoginAccess(parentRegs, user.is_active);
      if (!access.allowed) {
        res.status(403).json({
          error: access.message,
          code:
            access.reason === 'pending_verification'
              ? 'PENDING_ADMIN_VERIFICATION'
              : 'ACCOUNT_DISABLED',
        });
        return;
      }
    } else if (!user.is_active) {
      res.status(403).json({
        error: 'Akun Anda sedang dinonaktifkan oleh administrator sekolah.',
        code: 'ACCOUNT_DISABLED',
      });
      return;
    }

    const token = signToken(user, rememberMe);
    const parentProfile =
      db.parent_profiles.find((p) => p.user_id === user.id) ?? null;

    res.json({
      token,
      user: sanitizeUser(user),
      parentProfile,
    });
  });

  // REQUEST PASSWORD RESET (Simulated email reset notice in standalone mode)
  app.post('/api/auth/reset-password-request', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }
    // Always return generic non-enumerating success message
    res.json({
      message:
        'Jika email terdaftar pada sistem PSB IAS Al-Jannah, instruksi reset password akan dikirimkan ke kotak masuk Anda. Pada mode Supabase produksi, tautan pemulihan dikirim langsung melalui Supabase Auth.',
    });
  });

  // CURRENT SESSION
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const user = req.authUser!;
    const parentProfile =
      db.parent_profiles.find((p) => p.user_id === user.id) ?? null;
    res.json({
      user: sanitizeUser(user),
      parentProfile,
    });
  });

  // CHANGE PASSWORD
  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    const db = loadDatabase();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (!verifyPassword(currentPassword, user.password_hash)) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }
    const check = validatePassword(newPassword, confirmPassword);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    user.password_hash = hashPassword(newPassword);
    saveDatabase(db);
    res.json({ message: 'Password berhasil diperbarui.' });
  });

  // UPLOAD PAYMENT PROOF FILE
  app.post(
    '/api/uploads/payment-proof',
    upload.single('file'),
    (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'File bukti pembayaran tidak ditemukan.' });
        return;
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
        res.status(400).json({ error: 'Format file harus JPG, JPEG, PNG, atau PDF.' });
        return;
      }

      if (!validateMagicBytes(file.buffer, ext)) {
        res.status(400).json({
          error: 'Isi file tidak sesuai dengan format JPG, PNG, atau PDF yang diizinkan.',
        });
        return;
      }

      const safeFileName = `${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, safeFileName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Path file tidak valid.' });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);
      res.status(201).json({
        filePath: safeFileName,
        fileName: path.basename(file.originalname),
        fileMime: file.mimetype,
      });
    }
  );

  // UPLOAD STUDENT / PARENT / HEALTH DOCUMENT FILE (Authenticated parent or admin)
  app.post(
    '/api/uploads/student-document',
    requireAuth,
    upload.single('file'),
    (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'File dokumen tidak ditemukan.' });
        return;
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
        res.status(400).json({ error: 'Format file harus JPG, JPEG, PNG, atau PDF.' });
        return;
      }

      if (!validateMagicBytes(file.buffer, ext)) {
        res.status(400).json({
          error: 'Isi file tidak sesuai dengan format JPG, PNG, atau PDF yang diizinkan.',
        });
        return;
      }

      const safeFileName = `doc-${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, safeFileName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Path file tidak valid.' });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);
      res.status(201).json({
        filePath: safeFileName,
        fileName: path.basename(file.originalname),
        fileMime: file.mimetype,
        fileSize: file.size,
      });
    }
  );

  // AUTHENTICATED FILE PREVIEW (Owner or Admin only — payment proofs & student documents)
  app.get('/api/files/:fileName', requireAuth, (req: AuthenticatedRequest, res) => {
    const rawName = String(req.params.fileName || '');
    const safeName = path.basename(rawName);
    const resolved = path.resolve(UPLOADS_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File dokumen tidak ditemukan.' });
      return;
    }

    const db = loadDatabase();
    const user = req.authUser!;
    if (user.role !== 'admin') {
      const payment = db.payments.find((p) => p.proof_file_path === safeName);
      const studentDoc = (db.student_documents || []).find((d) => d.file_path === safeName);
      const regId = payment?.registration_id || studentDoc?.registration_id;
      const reg = regId ? db.registrations.find((r) => r.id === regId) : null;
      if (!reg || reg.parent_user_id !== user.id) {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke dokumen ini.' });
        return;
      }
    }

    res.sendFile(resolved);
  });

  // SUBMIT COMPLETE REGISTRATION (Supports both new parent account creation OR authenticated logged-in parent adding another child)
  app.post('/api/registrations/submit', (req: Request, res: Response) => {
    const db = loadDatabase();
    if (!db.school_settings.registration_open) {
      res.status(400).json({ error: 'Mohon maaf, pendaftaran PSB sedang ditutup.' });
      return;
    }

    const idempotencyKey = String(req.body?.idempotencyKey || '').trim();
    if (idempotencyKey && db.used_idempotency_keys.includes(idempotencyKey)) {
      res.status(409).json({
        error: 'Formulir ini sudah dikirim. Silakan cek dashboard orang tua Anda.',
      });
      return;
    }

    // Determine if caller is already authenticated parent
    let existingUser: StoredUser | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload) {
        existingUser = db.users.find((u) => u.id === payload.sub && u.is_active);
      }
    }

    // Validate account fields if creating new user
    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!existingUser) {
      if (!validateEmail(email)) {
        res.status(400).json({ error: 'Email orang tua tidak valid.' });
        return;
      }
      const uCheck = validateUsername(username);
      if (!uCheck.valid) {
        res.status(400).json({ error: uCheck.error });
        return;
      }
      const pCheck = validatePassword(password, confirmPassword);
      if (!pCheck.valid) {
        res.status(400).json({ error: pCheck.error });
        return;
      }
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        res.status(409).json({ error: 'Email sudah terdaftar. Silakan login terlebih dahulu.' });
        return;
      }
      if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        res.status(409).json({ error: 'Username sudah digunakan. Pilih username lain.' });
        return;
      }
    }

    // Validate Step 2
    const registrationPath = String(req.body?.registration_path || '') as RegistrationPath;
    const procedureContact = String(req.body?.procedure_contact || '') as ProcedureContact;
    const informationSources = Array.isArray(req.body?.information_sources)
      ? req.body.information_sources.map((s: unknown) => String(s))
      : [];
    const otherInformationSource = String(req.body?.other_information_source || '').trim();

    if (!db.school_settings.available_paths.includes(registrationPath)) {
      res.status(400).json({ error: 'Jalur pendaftaran tidak valid.' });
      return;
    }
    if (!['Ayah', 'Bunda', 'Keduanya'].includes(procedureContact)) {
      res.status(400).json({ error: 'Pilih penerima informasi prosedur PSB.' });
      return;
    }
    if (informationSources.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu sumber informasi Sekolah IAS Al-Jannah.' });
      return;
    }

    // Validate Step 3
    const studentName = String(req.body?.student_name || '').trim();
    const birthPlace = String(req.body?.birth_place || '').trim();
    const birthDate = String(req.body?.birth_date || '').trim();
    const gender = String(req.body?.gender || '') as Gender;
    const unit = String(req.body?.unit || '') as EducationUnit;
    const educationLevels = Array.isArray(req.body?.education_levels)
      ? req.body.education_levels.map((l: unknown) => String(l)).filter(Boolean)
      : [];
    const studentAddress = String(req.body?.student_address || '').trim();
    const specialNeeds = Boolean(req.body?.special_needs);
    const specialNeedsDesc = String(req.body?.special_needs_description || '').trim();
    const previousSchool = String(req.body?.previous_school || '').trim();
    const siblingCount = Math.max(0, Number(req.body?.sibling_count || 0));
    const isTransfer = Boolean(req.body?.is_transfer);
    const transferPreviousSchool = String(req.body?.transfer_previous_school || '').trim();
    const transferLastGrade = String(req.body?.transfer_last_grade || '').trim();
    const transferReason = String(req.body?.transfer_reason || '').trim();

    if (studentName.length < 2 || !birthPlace || !studentAddress) {
      res.status(400).json({ error: 'Data identitas dan alamat calon siswa wajib dilengkapi.' });
      return;
    }
    const ageInfo = calculateAgeFromBirthDate(birthDate);
    if (!ageInfo.valid) {
      res.status(400).json({ error: 'Tanggal lahir calon siswa tidak valid.' });
      return;
    }
    if (!['Laki-laki', 'Perempuan'].includes(gender)) {
      res.status(400).json({ error: 'Jenis kelamin wajib dipilih.' });
      return;
    }
    if (!['Pra Dasar', 'SD', 'SMP', 'SMA'].includes(unit)) {
      res.status(400).json({ error: 'Unit pendidikan tidak valid.' });
      return;
    }
    if (educationLevels.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu jenjang pendidikan.' });
      return;
    }
    if (specialNeeds && !specialNeedsDesc) {
      res.status(400).json({ error: 'Mohon isi keterangan kebutuhan khusus calon siswa.' });
      return;
    }
    if (isTransfer && (!transferPreviousSchool || !transferLastGrade || !transferReason)) {
      res.status(400).json({ error: 'Lengkapi data sekolah asal, kelas terakhir, dan alasan pindah.' });
      return;
    }

    // Validate Step 4
    const fatherName = String(req.body?.father_name || '').trim();
    const motherName = String(req.body?.mother_name || '').trim();
    const fatherPhoneCheck = validateIndonesianPhone(String(req.body?.father_phone || ''));
    const motherPhoneCheck = validateIndonesianPhone(String(req.body?.mother_phone || ''));

    if (!fatherName || !motherName) {
      res.status(400).json({ error: 'Nama Ayah dan Nama Ibu wajib diisi.' });
      return;
    }
    if (!fatherPhoneCheck.valid || !motherPhoneCheck.valid) {
      res.status(400).json({
        error: 'Nomor telepon Ayah dan Ibu harus menggunakan format Indonesia yang valid.',
      });
      return;
    }

    // Create or reuse user
    let userRecord: StoredUser;
    const now = new Date().toISOString();
    if (existingUser) {
      userRecord = existingUser;
    } else {
      userRecord = {
        id: `usr-${crypto.randomUUID()}`,
        email,
        username,
        role: 'parent',
        is_active: true,
        password_hash: hashPassword(password),
        created_at: now,
      };
      db.users.push(userRecord);
    }

    // Upsert parent profile
    let parentProfile = db.parent_profiles.find((p) => p.user_id === userRecord.id);
    if (!parentProfile) {
      parentProfile = {
        id: `pp-${crypto.randomUUID()}`,
        user_id: userRecord.id,
        father_name: fatherName,
        mother_name: motherName,
        father_phone: fatherPhoneCheck.normalized,
        mother_phone: motherPhoneCheck.normalized,
        address: studentAddress,
        created_at: now,
        updated_at: now,
      };
      db.parent_profiles.push(parentProfile);
    } else {
      parentProfile.father_name = fatherName;
      parentProfile.mother_name = motherName;
      parentProfile.father_phone = fatherPhoneCheck.normalized;
      parentProfile.mother_phone = motherPhoneCheck.normalized;
      parentProfile.address = studentAddress;
      parentProfile.updated_at = now;
    }

    // Server-side fee calculation (never trust client-submitted amount!)
    const activeFees = db.registration_fees.filter(
      (f) => f.academic_year === db.school_settings.academic_year
    );
    const feeBreakdown = calculateRegistrationFee(
      unit,
      educationLevels,
      activeFees,
      db.school_settings.pra_dasar_multi_fee_rule,
      specialNeeds
    );

    const { registrationNumber, paymentNumber } = nextRegistrationNumbers(db);
    const regId = `reg-${crypto.randomUUID()}`;
    const newReg: RegistrationRecord = {
      id: regId,
      registration_number: registrationNumber,
      parent_id: parentProfile.id,
      parent_user_id: userRecord.id,
      academic_year: db.school_settings.academic_year,
      registration_path: registrationPath,
      procedure_contact: procedureContact,
      information_sources: informationSources,
      other_information_source: otherInformationSource,
      student_name: studentName,
      birth_place: birthPlace,
      birth_date: birthDate,
      age: ageInfo.years,
      age_label: ageInfo.label,
      gender,
      unit,
      education_levels: educationLevels,
      student_address: studentAddress,
      special_needs: specialNeeds,
      special_needs_description: specialNeeds ? specialNeedsDesc : '',
      previous_school: previousSchool,
      sibling_count: siblingCount,
      is_transfer: isTransfer,
      transfer_previous_school: isTransfer ? transferPreviousSchool : '',
      transfer_last_grade: isTransfer ? transferLastGrade : '',
      transfer_reason: isTransfer ? transferReason : '',
      registration_status: 'submitted',
      allow_parent_edit: true,
      created_at: now,
      updated_at: now,
    };
    db.registrations.unshift(newReg);

    // Proof file validation if provided
    const proofFilePath = req.body?.proof_file_path
      ? path.basename(String(req.body.proof_file_path))
      : null;
    const proofFileName = req.body?.proof_file_name
      ? path.basename(String(req.body.proof_file_name))
      : null;
    const proofFileMime = req.body?.proof_file_mime
      ? String(req.body.proof_file_mime)
      : null;

    const paymentStatus: PaymentStatus = proofFilePath ? 'pending_verification' : 'unpaid';
    const paymentId = `pay-${crypto.randomUUID()}`;
    db.payments.push({
      id: paymentId,
      registration_id: regId,
      payment_number: paymentNumber,
      payment_amount: feeBreakdown.totalFee,
      base_fee_amount: feeBreakdown.baseFee,
      inclusion_fee_amount: feeBreakdown.inclusionFee,
      payment_method: 'Transfer Bank',
      bank_name: db.school_settings.bank_name,
      account_number: db.school_settings.account_number,
      account_holder: db.school_settings.account_holder,
      proof_file_path: proofFilePath,
      proof_file_name: proofFileName,
      proof_file_mime: proofFileMime,
      payment_status: paymentStatus,
      verified_by: null,
      verified_by_name: null,
      verified_at: null,
      admin_notes: null,
      created_at: now,
      updated_at: now,
    });

    db.payment_history.push({
      id: `ph-${crypto.randomUUID()}`,
      payment_id: paymentId,
      previous_status: null,
      new_status: paymentStatus,
      notes: proofFilePath
        ? 'Bukti pembayaran diunggah saat pendaftaran'
        : 'Pendaftaran berhasil dibuat, menunggu unggah bukti pembayaran',
      changed_by_name: 'Orang Tua',
      created_at: now,
    });

    if (idempotencyKey) {
      db.used_idempotency_keys.push(idempotencyKey);
      if (db.used_idempotency_keys.length > 500) {
        db.used_idempotency_keys = db.used_idempotency_keys.slice(-250);
      }
    }

    saveDatabase(db);

    const pendingVerification = !existingUser;
    const token = pendingVerification ? '' : signToken(userRecord, false);
    res.status(201).json({
      token,
      pendingVerification,
      user: sanitizeUser(userRecord),
      parentProfile,
      registration: enrichRegistration(db, newReg),
    });
  });

  // PARENT: GET OWN REGISTRATIONS
  app.get('/api/parent/registrations', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const userId = req.authUser!.id;
    const rows = db.registrations
      .filter((r) => r.parent_user_id === userId)
      .map((r) => enrichRegistration(db, r));
    res.json({ registrations: rows });
  });

  // PARENT: UPDATE OWN PROFILE
  app.put('/api/parent/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const user = req.authUser!;
    const fatherName = String(req.body?.father_name || '').trim();
    const motherName = String(req.body?.mother_name || '').trim();
    const fatherPhone = validateIndonesianPhone(String(req.body?.father_phone || ''));
    const motherPhone = validateIndonesianPhone(String(req.body?.mother_phone || ''));
    const address = String(req.body?.address || '').trim();

    if (!fatherName || !motherName) {
      res.status(400).json({ error: 'Nama Ayah dan Nama Ibu wajib diisi.' });
      return;
    }
    if (!fatherPhone.valid || !motherPhone.valid) {
      res.status(400).json({ error: 'Format nomor telepon Ayah/Ibu tidak valid.' });
      return;
    }

    const now = new Date().toISOString();
    let profile = db.parent_profiles.find((p) => p.user_id === user.id);
    if (!profile) {
      profile = {
        id: `pp-${crypto.randomUUID()}`,
        user_id: user.id,
        father_name: fatherName,
        mother_name: motherName,
        father_phone: fatherPhone.normalized,
        mother_phone: motherPhone.normalized,
        address,
        created_at: now,
        updated_at: now,
      };
      db.parent_profiles.push(profile);
    } else {
      profile.father_name = fatherName;
      profile.mother_name = motherName;
      profile.father_phone = fatherPhone.normalized;
      profile.mother_phone = motherPhone.normalized;
      profile.address = address;
      profile.updated_at = now;
    }

    saveDatabase(db);
    res.json({ parentProfile: profile });
  });

  // PARENT: UPDATE OWN REGISTRATION (only when allow_parent_edit is true and not yet verified/accepted)
  app.put('/api/parent/registrations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
      return;
    }
    if (reg.parent_user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'Anda tidak berhak mengubah data pendaftar lain.' });
      return;
    }
    if (!reg.allow_parent_edit || reg.registration_status === 'verified' || reg.registration_status === 'accepted') {
      res.status(403).json({ error: 'Data pendaftaran sudah dikunci setelah verifikasi.' });
      return;
    }

    const studentName = String(req.body?.student_name || reg.student_name).trim();
    const birthPlace = String(req.body?.birth_place || reg.birth_place).trim();
    const birthDate = String(req.body?.birth_date || reg.birth_date).trim();
    const studentAddress = String(req.body?.student_address || reg.student_address).trim();
    const previousSchool = String(req.body?.previous_school ?? reg.previous_school).trim();
    const siblingCount = Math.max(0, Number(req.body?.sibling_count ?? reg.sibling_count));
    const specialNeeds = Boolean(req.body?.special_needs ?? reg.special_needs);
    const specialNeedsDescription = String(
      req.body?.special_needs_description ?? reg.special_needs_description
    ).trim();

    const ageInfo = calculateAgeFromBirthDate(birthDate);
    if (!ageInfo.valid) {
      res.status(400).json({ error: 'Tanggal lahir tidak valid.' });
      return;
    }

    reg.student_name = studentName;
    reg.birth_place = birthPlace;
    reg.birth_date = birthDate;
    reg.age = ageInfo.years;
    reg.age_label = ageInfo.label;
    reg.student_address = studentAddress;
    reg.previous_school = previousSchool;
    reg.sibling_count = siblingCount;
    reg.special_needs = specialNeeds;
    reg.special_needs_description = specialNeeds ? specialNeedsDescription : '';
    reg.updated_at = new Date().toISOString();

    saveDatabase(db);
    res.json({ registration: enrichRegistration(db, reg) });
  });

  // PARENT: RE-UPLOAD PAYMENT PROOF (ONLY when unpaid or rejected — CANNOT self-verify!)
  app.post('/api/parent/payments/:paymentId/reupload', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Data pembayaran tidak ditemukan.' });
      return;
    }
    const reg = db.registrations.find((r) => r.id === payment.registration_id);
    if (!reg || reg.parent_user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    if (payment.payment_status !== 'unpaid' && payment.payment_status !== 'rejected') {
      res.status(400).json({
        error: 'Bukti pembayaran hanya dapat diunggah ulang jika belum diunggah atau ditolak.',
      });
      return;
    }

    const proofFilePath = path.basename(String(req.body?.proof_file_path || ''));
    const proofFileName = path.basename(String(req.body?.proof_file_name || ''));
    const proofFileMime = String(req.body?.proof_file_mime || '');
    if (!proofFilePath) {
      res.status(400).json({ error: 'File bukti pembayaran wajib diunggah.' });
      return;
    }

    const prevStatus = payment.payment_status;
    const now = new Date().toISOString();
    payment.proof_file_path = proofFilePath;
    payment.proof_file_name = proofFileName;
    payment.proof_file_mime = proofFileMime;
    payment.payment_status = 'pending_verification';
    payment.admin_notes = null;
    payment.updated_at = now;

    db.payment_history.push({
      id: `ph-${crypto.randomUUID()}`,
      payment_id: payment.id,
      previous_status: prevStatus,
      new_status: 'pending_verification',
      notes: 'Orang tua mengunggah ulang bukti pembayaran',
      changed_by_name: req.authUser!.username,
      created_at: now,
    });

    saveDatabase(db);
    res.json({ registration: enrichRegistration(db, reg) });
  });

  // PARENT: SAVE POST-VERIFICATION DOSSIER (Student extended, Parent extended, Health profile)
  app.put('/api/parent/registrations/:id/dossier', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
      return;
    }
    if (reg.parent_user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'Anda tidak berhak mengubah data pendaftar lain.' });
      return;
    }
    const enrichedCheck = enrichRegistration(db, reg);
    if (!isRegistrationVerified(enrichedCheck)) {
      res.status(403).json({
        error: 'Lengkapi data lanjutan hanya tersedia setelah pendaftaran diverifikasi oleh administrator.',
      });
      return;
    }

    const studentExtInput = (req.body?.student_extended || {}) as StudentExtendedProfile;
    const parentExtInput = (req.body?.parent_extended || {}) as ParentExtendedProfile;
    const healthInput = (req.body?.health_profile || {}) as StudentHealthProfile;
    const parentBasic = req.body?.parent_basic as
      | {
          father_name?: string;
          mother_name?: string;
          father_phone?: string;
          mother_phone?: string;
          address?: string;
        }
      | undefined;

    if (studentExtInput.nik && studentExtInput.nik.trim()) {
      const nikCheck = validateNik(studentExtInput.nik);
      if (!nikCheck.valid) {
        res.status(400).json({ error: `NIK Siswa: ${nikCheck.error}` });
        return;
      }
      studentExtInput.nik = nikCheck.normalized;
    }
    if (studentExtInput.family_card_number && studentExtInput.family_card_number.trim()) {
      const kkCheck = validateNik(studentExtInput.family_card_number);
      if (!kkCheck.valid) {
        res.status(400).json({ error: `Nomor KK: ${kkCheck.error}` });
        return;
      }
      studentExtInput.family_card_number = kkCheck.normalized;
    }
    if (parentExtInput.father_nik && parentExtInput.father_nik.trim()) {
      const fNikCheck = validateNik(parentExtInput.father_nik);
      if (!fNikCheck.valid) {
        res.status(400).json({ error: `NIK Ayah: ${fNikCheck.error}` });
        return;
      }
      parentExtInput.father_nik = fNikCheck.normalized;
    }
    if (parentExtInput.mother_nik && parentExtInput.mother_nik.trim()) {
      const mNikCheck = validateNik(parentExtInput.mother_nik);
      if (!mNikCheck.valid) {
        res.status(400).json({ error: `NIK Ibu/Bunda: ${mNikCheck.error}` });
        return;
      }
      parentExtInput.mother_nik = mNikCheck.normalized;
    }
    if (parentExtInput.emergency_contact_phone && parentExtInput.emergency_contact_phone.trim()) {
      const emPhone = validateIndonesianPhone(parentExtInput.emergency_contact_phone);
      if (!emPhone.valid) {
        res.status(400).json({ error: `Nomor Kontak Darurat: ${emPhone.error}` });
        return;
      }
      parentExtInput.emergency_contact_phone = emPhone.normalized;
    }

    const now = new Date().toISOString();
    reg.student_extended = {
      ...(reg.student_extended || {}),
      ...studentExtInput,
      updated_at: now,
    };
    reg.health_profile = {
      ...(reg.health_profile || {}),
      ...healthInput,
      updated_at: now,
    };

    let parentProfile = db.parent_profiles.find((p) => p.user_id === req.authUser!.id);
    if (parentProfile) {
      if (parentBasic) {
        if (parentBasic.father_name?.trim()) parentProfile.father_name = parentBasic.father_name.trim();
        if (parentBasic.mother_name?.trim()) parentProfile.mother_name = parentBasic.mother_name.trim();
        if (parentBasic.father_phone?.trim()) {
          const fp = validateIndonesianPhone(parentBasic.father_phone);
          if (!fp.valid) {
            res.status(400).json({ error: `Nomor Telepon Ayah: ${fp.error}` });
            return;
          }
          parentProfile.father_phone = fp.normalized;
        }
        if (parentBasic.mother_phone?.trim()) {
          const mp = validateIndonesianPhone(parentBasic.mother_phone);
          if (!mp.valid) {
            res.status(400).json({ error: `Nomor Telepon Ibu: ${mp.error}` });
            return;
          }
          parentProfile.mother_phone = mp.normalized;
        }
        if (typeof parentBasic.address === 'string' && parentBasic.address.trim()) {
          parentProfile.address = parentBasic.address.trim();
        }
      }
      parentProfile.extended_profile = {
        ...(parentProfile.extended_profile || {}),
        ...parentExtInput,
        updated_at: now,
      };
      parentProfile.updated_at = now;
    }

    const tempEnriched = enrichRegistration(db, reg);
    const completion = computeDossierCompletion(tempEnriched, parentProfile || null);
    reg.post_verification_completed = completion.percentage === 100;
    reg.updated_at = now;

    saveDatabase(db);
    res.json({
      registration: enrichRegistration(db, reg),
      parentProfile: parentProfile || null,
    });
  });

  // PARENT: SAVE UPLOADED STUDENT DOCUMENT METADATA
  app.post('/api/parent/registrations/:id/documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
      return;
    }
    if (reg.parent_user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'Anda tidak berhak mengunggah dokumen untuk pendaftar lain.' });
      return;
    }
    const enrichedCheck = enrichRegistration(db, reg);
    if (!isRegistrationVerified(enrichedCheck)) {
      res.status(403).json({
        error: 'Upload dokumen lanjutan tersedia setelah pendaftaran diverifikasi admin.',
      });
      return;
    }

    const allowedDocTypes: StudentDocumentType[] = [
      'pas_foto_siswa',
      'kartu_keluarga',
      'ktp_ayah',
      'ktp_ibu',
      'akta_kelahiran',
      'surat_kesehatan',
      'dokumen_pendukung',
    ];
    const docType = String(req.body?.doc_type || '') as StudentDocumentType;
    if (!allowedDocTypes.includes(docType)) {
      res.status(400).json({ error: 'Jenis dokumen tidak valid.' });
      return;
    }

    const docLabel = String(req.body?.doc_label || '').trim() || 'Dokumen Persyaratan';
    const filePath = path.basename(String(req.body?.file_path || ''));
    const fileName = path.basename(String(req.body?.file_name || ''));
    const fileMime = String(req.body?.file_mime || 'application/octet-stream');
    const fileSize = Math.max(0, Number(req.body?.file_size || 0));

    if (!filePath || !fileName) {
      res.status(400).json({ error: 'File dokumen wajib diunggah.' });
      return;
    }

    const resolved = path.resolve(UPLOADS_DIR, filePath);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(400).json({ error: 'File hasil upload tidak ditemukan di server.' });
      return;
    }

    if (!Array.isArray(db.student_documents)) db.student_documents = [];

    if (docType !== 'dokumen_pendukung') {
      const existingSameSlot = db.student_documents.filter(
        (d) => d.registration_id === reg.id && d.doc_type === docType
      );
      for (const old of existingSameSlot) {
        const stillUsed = db.student_documents.some(
          (d) => d.id !== old.id && d.file_path === old.file_path
        );
        if (!stillUsed) {
          const oldPath = path.resolve(UPLOADS_DIR, path.basename(old.file_path));
          if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
          }
        }
      }
      db.student_documents = db.student_documents.filter(
        (d) => !(d.registration_id === reg.id && d.doc_type === docType)
      );
    }

    const docItem: StudentDocumentItem = {
      id: `doc-${crypto.randomUUID()}`,
      registration_id: reg.id,
      doc_type: docType,
      doc_label: docLabel,
      file_path: filePath,
      file_name: fileName,
      file_mime: fileMime,
      file_size: fileSize,
      uploaded_at: new Date().toISOString(),
    };
    db.student_documents.unshift(docItem);

    const parentProfile = db.parent_profiles.find((p) => p.user_id === req.authUser!.id) || null;
    const tempEnriched = enrichRegistration(db, reg);
    reg.post_verification_completed =
      computeDossierCompletion(tempEnriched, parentProfile).percentage === 100;
    reg.updated_at = new Date().toISOString();

    saveDatabase(db);
    res.status(201).json({
      document: docItem,
      registration: enrichRegistration(db, reg),
    });
  });

  // PARENT: DELETE STUDENT DOCUMENT
  app.delete('/api/parent/documents/:docId', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    if (!Array.isArray(db.student_documents)) db.student_documents = [];
    const target = db.student_documents.find((d) => d.id === req.params.docId);
    if (!target) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    const reg = db.registrations.find((r) => r.id === target.registration_id);
    if (!reg || reg.parent_user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus dokumen ini.' });
      return;
    }

    db.student_documents = db.student_documents.filter((d) => d.id !== target.id);
    const stillUsed = db.student_documents.some((d) => d.file_path === target.file_path);
    if (!stillUsed) {
      const oldPath = path.resolve(UPLOADS_DIR, path.basename(target.file_path));
      if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    const parentProfile = db.parent_profiles.find((p) => p.user_id === req.authUser!.id) || null;
    const tempEnriched = enrichRegistration(db, reg);
    reg.post_verification_completed =
      computeDossierCompletion(tempEnriched, parentProfile).percentage === 100;
    reg.updated_at = new Date().toISOString();

    saveDatabase(db);
    res.json({ registration: enrichRegistration(db, reg) });
  });

  // ============================================================================
  // ADMIN ROUTES (Protected by requireAdmin)
  // ============================================================================
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    const db = loadDatabase();
    const overview = computePublicOverview(db);
    const registrations = db.registrations.map((r) => enrichRegistration(db, r));
    const users = db.users.map((u) => {
      const pp = db.parent_profiles.find((p) => p.user_id === u.id);
      const userRegs = db.registrations.filter((r) => r.parent_user_id === u.id);
      const verifiedRegsCount = userRegs.filter((r) => {
        const pay = db.payments.find((p) => p.registration_id === r.id);
        return (
          r.registration_status === 'verified' ||
          r.registration_status === 'accepted' ||
          pay?.payment_status === 'verified'
        );
      }).length;
      return {
        ...sanitizeUser(u),
        father_name: pp?.father_name ?? '',
        mother_name: pp?.mother_name ?? '',
        registrations_count: userRegs.length,
        verified_registrations_count: verifiedRegsCount,
      };
    });
    res.json({
      overview,
      registrations,
      allAnnouncements: db.announcements,
      allFees: db.registration_fees,
      allQuotas: db.school_quotas,
      users,
    });
  });

  // ADMIN: VERIFY OR REJECT PAYMENT
  app.post('/api/admin/payments/:paymentId/verify', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
      return;
    }
    const reg = db.registrations.find((r) => r.id === payment.registration_id);
    if (!reg) {
      res.status(404).json({ error: 'Pendaftaran tidak ditemukan.' });
      return;
    }

    const decision = String(req.body?.decision || '');
    const adminNotes = String(req.body?.admin_notes || '').trim();
    if (decision !== 'verified' && decision !== 'rejected') {
      res.status(400).json({ error: 'Keputusan verifikasi harus disetujui atau ditolak.' });
      return;
    }
    if (decision === 'rejected' && !adminNotes) {
      res.status(400).json({ error: 'Catatan alasan penolakan wajib diisi.' });
      return;
    }

    const prevStatus = payment.payment_status;
    const now = new Date().toISOString();
    payment.payment_status = decision;
    payment.verified_by = req.authUser!.id;
    payment.verified_by_name = req.authUser!.username;
    payment.verified_at = now;
    payment.admin_notes = adminNotes || (decision === 'verified' ? 'Pembayaran terverifikasi oleh administrator.' : null);
    payment.updated_at = now;

    if (decision === 'verified') {
      reg.registration_status = 'verified';
      reg.allow_parent_edit = false;
      const parentUser = db.users.find((u) => u.id === reg.parent_user_id);
      if (parentUser) {
        parentUser.is_active = true;
      }
    } else {
      reg.registration_status = 'submitted';
      reg.allow_parent_edit = true;
    }
    reg.updated_at = now;

    db.payment_history.push({
      id: `ph-${crypto.randomUUID()}`,
      payment_id: payment.id,
      previous_status: prevStatus,
      new_status: decision,
      notes: payment.admin_notes,
      changed_by_name: `Admin (${req.authUser!.username})`,
      created_at: now,
    });

    saveDatabase(db);
    res.json({ registration: enrichRegistration(db, reg) });
  });

  // ADMIN: UPDATE REGISTRATION STATUS OR EDIT PERMISSION
  app.put('/api/admin/registrations/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const db = loadDatabase();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
      return;
    }
    const now = new Date().toISOString();
    const status = req.body?.registration_status as RegistrationStatus | undefined;
    const verifyPaymentToo = Boolean(req.body?.verify_payment);

    if (status && ['draft', 'submitted', 'under_review', 'verified', 'accepted', 'rejected'].includes(status)) {
      reg.registration_status = status;
      if (status === 'verified' || status === 'accepted') {
        const parentUser = db.users.find((u) => u.id === reg.parent_user_id);
        if (parentUser) {
          parentUser.is_active = true;
        }
        if (verifyPaymentToo) {
          const payment = db.payments.find((p) => p.registration_id === reg.id);
          if (payment && payment.payment_status !== 'verified') {
            const prevStatus = payment.payment_status;
            payment.payment_status = 'verified';
            payment.verified_by = req.authUser!.id;
            payment.verified_by_name = req.authUser!.username;
            payment.verified_at = now;
            payment.admin_notes = 'Diverifikasi oleh administrator melalui Data Pendaftar.';
            payment.updated_at = now;
            db.payment_history.push({
              id: `ph-${crypto.randomUUID()}`,
              payment_id: payment.id,
              previous_status: prevStatus,
              new_status: 'verified',
              notes: payment.admin_notes,
              changed_by_name: `Admin (${req.authUser!.username})`,
              created_at: now,
            });
          }
        }
      }
    }
    if (typeof req.body?.allow_parent_edit === 'boolean') {
      reg.allow_parent_edit = req.body.allow_parent_edit;
    }
    reg.updated_at = now;
    saveDatabase(db);
    res.json({ registration: enrichRegistration(db, reg) });
  });

  // ADMIN: UPDATE SETTINGS, QUOTAS, FEES
  app.put('/api/admin/settings', requireAdmin, (req: Request, res: Response) => {
    const db = loadDatabase();
    const now = new Date().toISOString();
    const incomingSettings = req.body?.settings;
    if (incomingSettings) {
      db.school_settings = {
        ...db.school_settings,
        academic_year: String(incomingSettings.academic_year || db.school_settings.academic_year),
        registration_open: Boolean(incomingSettings.registration_open),
        registration_start: String(incomingSettings.registration_start || db.school_settings.registration_start),
        registration_end: String(incomingSettings.registration_end || db.school_settings.registration_end),
        available_paths: Array.isArray(incomingSettings.available_paths)
          ? incomingSettings.available_paths
          : db.school_settings.available_paths,
        pra_dasar_multi_fee_rule: incomingSettings.pra_dasar_multi_fee_rule || db.school_settings.pra_dasar_multi_fee_rule,
        bank_name: String(incomingSettings.bank_name || db.school_settings.bank_name),
        account_number: String(incomingSettings.account_number || db.school_settings.account_number),
        account_holder: String(incomingSettings.account_holder || db.school_settings.account_holder),
        unit_levels: incomingSettings.unit_levels || db.school_settings.unit_levels,
        updated_at: now,
      };
    }

    if (Array.isArray(req.body?.quotas)) {
      for (const q of req.body.quotas) {
        const existing = db.school_quotas.find((item) => item.unit === q.unit);
        if (existing) {
          existing.quota = Math.max(0, Number(q.quota || 0));
          existing.academic_year = db.school_settings.academic_year;
          existing.updated_at = now;
        }
      }
    }

    if (Array.isArray(req.body?.fees)) {
      for (const f of req.body.fees) {
        const existing = db.registration_fees.find((item) => item.id === f.id);
        if (existing) {
          existing.fee_amount = Math.max(0, Number(f.fee_amount || 0));
          existing.additional_inclusion_fee = Math.max(0, Number(f.additional_inclusion_fee || 0));
          existing.academic_year = db.school_settings.academic_year;
        }
      }
    }

    saveDatabase(db);
    res.json({
      overview: computePublicOverview(db),
      allQuotas: db.school_quotas,
      allFees: db.registration_fees,
    });
  });

  // ADMIN: ANNOUNCEMENTS CRUD
  app.post('/api/admin/announcements', requireAdmin, (req: Request, res: Response) => {
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    const isActive = Boolean(req.body?.is_active ?? true);
    if (!title || !content) {
      res.status(400).json({ error: 'Judul dan isi pengumuman wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const item = {
      id: `ann-${crypto.randomUUID()}`,
      title,
      content,
      is_active: isActive,
      created_at: new Date().toISOString(),
    };
    db.announcements.unshift(item);
    saveDatabase(db);
    res.status(201).json({ announcement: item, allAnnouncements: db.announcements });
  });

  app.put('/api/admin/announcements/:id', requireAdmin, (req: Request, res: Response) => {
    const db = loadDatabase();
    const item = db.announcements.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
      return;
    }
    if (req.body?.title) item.title = String(req.body.title).trim();
    if (req.body?.content) item.content = String(req.body.content).trim();
    if (typeof req.body?.is_active === 'boolean') item.is_active = req.body.is_active;
    saveDatabase(db);
    res.json({ announcement: item, allAnnouncements: db.announcements });
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, (req: Request, res: Response) => {
    const db = loadDatabase();
    db.announcements = db.announcements.filter((a) => a.id !== req.params.id);
    saveDatabase(db);
    res.json({ allAnnouncements: db.announcements });
  });

  // ADMIN: VERIFY PARENT ACCOUNT & UNLOCK LOGIN
  app.post('/api/admin/users/:userId/verify-account', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const now = new Date().toISOString();
    target.is_active = true;

    let updatedCount = 0;
    for (const reg of db.registrations) {
      if (reg.parent_user_id === target.id && reg.registration_status !== 'rejected') {
        if (reg.registration_status !== 'verified' && reg.registration_status !== 'accepted') {
          reg.registration_status = 'verified';
          reg.allow_parent_edit = false;
          reg.updated_at = now;
          updatedCount += 1;
        }
        const payment = db.payments.find((p) => p.registration_id === reg.id);
        if (payment && payment.payment_status !== 'verified') {
          const prevStatus = payment.payment_status;
          payment.payment_status = 'verified';
          payment.verified_by = req.authUser!.id;
          payment.verified_by_name = req.authUser!.username;
          payment.verified_at = now;
          payment.admin_notes = 'Akun & pendaftaran diverifikasi oleh administrator.';
          payment.updated_at = now;
          db.payment_history.push({
            id: `ph-${crypto.randomUUID()}`,
            payment_id: payment.id,
            previous_status: prevStatus,
            new_status: 'verified',
            notes: payment.admin_notes,
            changed_by_name: `Admin (${req.authUser!.username})`,
            created_at: now,
          });
        }
      }
    }

    saveDatabase(db);
    res.json({ user: sanitizeUser(target), updatedCount });
  });

  // ADMIN (SUPABASE MODE): OPTIONAL SERVER-SIDE EMAIL CONFIRMATION VIA SERVICE ROLE KEY
  app.post('/api/admin/supabase/confirm-user', async (req: Request, res: Response) => {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    const db = loadDatabase();
    const supabaseUrl =
      process.env.VITE_SUPABASE_URL?.trim() || db.supabase_config?.supabase_url?.trim() || '';

    if (!serviceRoleKey || !supabaseUrl) {
      res.json({ confirmedViaServiceRole: false });
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token sesi administrator diperlukan.' });
      return;
    }

    const callerJwt = authHeader.slice(7).trim();
    const targetUserId = String(req.body?.userId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
      res.status(400).json({ error: 'ID pengguna Supabase tidak valid.' });
      return;
    }

    try {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: callerAuth, error: callerErr } = await supabaseAdmin.auth.getUser(callerJwt);
      if (callerErr || !callerAuth.user) {
        res.status(401).json({ error: 'Sesi administrator Supabase tidak valid.' });
        return;
      }

      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('role, is_active')
        .eq('id', callerAuth.user.id)
        .maybeSingle();

      if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
        res.status(403).json({ error: 'Akses ditolak. Hanya administrator aktif yang diizinkan.' });
        return;
      }

      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        email_confirm: true,
      });
      if (updErr) {
        res.status(400).json({ error: updErr.message });
        return;
      }

      res.json({ confirmedViaServiceRole: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal mengkonfirmasi akun Supabase.',
      });
    }
  });

  // ADMIN: ACCOUNT MANAGEMENT
  app.put('/api/admin/users/:userId', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }
    if (target.id === req.authUser!.id && req.body?.is_active === false) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }
    if (target.id === req.authUser!.id && req.body?.role === 'parent') {
      res.status(400).json({ error: 'Anda tidak dapat menurunkan role akun Anda sendiri.' });
      return;
    }
    if (typeof req.body?.is_active === 'boolean') {
      target.is_active = req.body.is_active;
    }
    if (req.body?.role === 'admin' || req.body?.role === 'parent') {
      target.role = req.body.role;
    }
    saveDatabase(db);
    res.json({ user: sanitizeUser(target) });
  });

  // ADMIN: SUPABASE DATABASE CONFIG & DIAGNOSTICS
  app.get('/api/admin/supabase-config', requireAdmin, (_req, res) => {
    const db = loadDatabase();
    const config = db.supabase_config || getDefaultSupabaseConfig();
    const envConfigured = Boolean(
      process.env.VITE_SUPABASE_URL?.trim() && process.env.VITE_SUPABASE_ANON_KEY?.trim()
    );
    res.json({
      config,
      envConfigured,
      backupLogs: db.backup_logs || [],
    });
  });

  app.put('/api/admin/supabase-config', requireAdmin, (req: Request, res: Response) => {
    const rawUrl = String(req.body?.supabase_url || '').trim();
    const rawAnonKey = String(req.body?.supabase_anon_key || '').trim();
    const projectLabel = String(req.body?.project_label || 'PSB Online Sekolah IAS Al-Jannah').trim();
    const runtimeEnabled = Boolean(req.body?.runtime_enabled);
    const lastTestedAt = req.body?.last_tested_at ? String(req.body.last_tested_at) : null;
    const rawTestStatus = String(req.body?.last_test_status || 'untested');
    const lastTestStatus: SupabaseTestStatus = ['untested', 'connected', 'schema_missing', 'error'].includes(
      rawTestStatus
    )
      ? (rawTestStatus as SupabaseTestStatus)
      : 'untested';
    const lastTestMessage = String(req.body?.last_test_message || '').trim();

    let normalizedUrl = '';
    if (rawUrl) {
      const urlCheck = validateSupabaseUrl(rawUrl);
      if (!urlCheck.valid) {
        res.status(400).json({ error: urlCheck.error });
        return;
      }
      normalizedUrl = urlCheck.normalized;
    }

    if (runtimeEnabled && (!normalizedUrl || !rawAnonKey)) {
      res.status(400).json({
        error: 'Project URL dan Anon/Public Key wajib diisi sebelum mengaktifkan mode koneksi Supabase.',
      });
      return;
    }

    const db = loadDatabase();
    const now = new Date().toISOString();
    db.supabase_config = {
      supabase_url: normalizedUrl,
      supabase_anon_key: rawAnonKey,
      project_label: projectLabel || 'PSB Online Sekolah IAS Al-Jannah',
      runtime_enabled: runtimeEnabled,
      last_tested_at: lastTestedAt,
      last_test_status: lastTestStatus,
      last_test_message:
        lastTestMessage || 'Konfigurasi koneksi Supabase disimpan pada server administrator.',
      updated_at: now,
    };
    saveDatabase(db);

    res.json({ config: db.supabase_config });
  });

  // ADMIN: SAFE READ-ONLY SQL SELECT RUNNER
  app.post('/api/admin/sql-query', requireAdmin, (req: Request, res: Response) => {
    const query = String(req.body?.query || '');
    const db = loadDatabase();
    try {
      const result = evaluateReadOnlySql(query, {
        registrations: db.registrations as unknown as Array<Record<string, unknown>>,
        payments: db.payments as unknown as Array<Record<string, unknown>>,
        payment_status_history: db.payment_history as unknown as Array<Record<string, unknown>>,
        parent_profiles: db.parent_profiles as unknown as Array<Record<string, unknown>>,
        school_settings: [db.school_settings] as unknown as Array<Record<string, unknown>>,
        school_quotas: db.school_quotas as unknown as Array<Record<string, unknown>>,
        registration_fees: db.registration_fees as unknown as Array<Record<string, unknown>>,
        announcements: db.announcements as unknown as Array<Record<string, unknown>>,
        profiles: db.users.map(sanitizeUser) as unknown as Array<Record<string, unknown>>,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Query SQL gagal dijalankan.',
      });
    }
  });

  // ADMIN: ACADEMIC YEARS SUMMARY & BACKUP PER TAHUN AJARAN
  app.get('/api/admin/academic-years', requireAdmin, (_req, res) => {
    const db = loadDatabase();
    const yearSet = new Set<string>();
    yearSet.add(db.school_settings.academic_year);
    for (const q of db.school_quotas) yearSet.add(q.academic_year);
    for (const f of db.registration_fees) yearSet.add(f.academic_year);
    for (const r of db.registrations) yearSet.add(r.academic_year);

    const summaries: AcademicYearSummary[] = Array.from(yearSet)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a))
      .map((year) => {
        const regs = db.registrations.filter((r) => r.academic_year === year);
        const regIds = new Set(regs.map((r) => r.id));
        const pays = db.payments.filter((p) => regIds.has(p.registration_id));
        const verifiedCount = regs.filter((r) => {
          const p = pays.find((item) => item.registration_id === r.id);
          return (
            p?.payment_status === 'verified' ||
            r.registration_status === 'verified' ||
            r.registration_status === 'accepted'
          );
        }).length;

        return {
          academic_year: year,
          is_current: year === db.school_settings.academic_year,
          registrations_count: regs.length,
          verified_count: verifiedCount,
          payments_count: pays.length,
          quotas_count: db.school_quotas.filter((q) => q.academic_year === year).length,
          fees_count: db.registration_fees.filter((f) => f.academic_year === year).length,
        };
      });

    res.json({
      academicYears: summaries,
      backupLogs: db.backup_logs || [],
    });
  });

  app.get('/api/admin/backup', requireAdmin, (req: AuthenticatedRequest, res) => {
    const academicYear = String(req.query.academicYear || '').trim();
    const format = String(req.query.format || 'json').toLowerCase();
    if (!academicYear) {
      res.status(400).json({ error: 'Parameter tahun ajaran wajib dipilih.' });
      return;
    }
    if (format !== 'json' && format !== 'sql' && format !== 'csv') {
      res.status(400).json({ error: 'Format backup harus json, sql, atau csv.' });
      return;
    }

    const db = loadDatabase();
    const dataset = filterBackupDatasetByAcademicYear(
      academicYear,
      {
        settings: db.school_settings,
        quotas: db.school_quotas,
        fees: db.registration_fees,
        announcements: db.announcements,
        parentProfiles: db.parent_profiles,
        registrations: db.registrations,
        payments: db.payments,
        paymentHistory: db.payment_history,
        users: db.users.map(sanitizeUser),
      },
      req.authUser!.username
    );

    const safeYearSlug = academicYear === 'ALL' ? 'semua-tahun' : academicYear.replace(/[^a-zA-Z0-9_-]+/g, '-');
    const dateSlug = new Date().toISOString().slice(0, 10);
    const filename = `backup-psb-aljannah-${safeYearSlug}-${dateSlug}.${format}`;

    let content = '';
    let mimeType = 'application/json;charset=utf-8';
    if (format === 'json') {
      content = buildAcademicYearJsonBackup(dataset);
    } else if (format === 'sql') {
      content = generateAcademicYearSqlBackup(dataset);
      mimeType = 'application/sql;charset=utf-8';
    } else {
      const enriched = dataset.registrations.map((r) => enrichRegistration(db, r));
      content = '\uFEFF' + exportRegistrationsToCSV(enriched);
      mimeType = 'text/csv;charset=utf-8';
    }

    if (!Array.isArray(db.backup_logs)) db.backup_logs = [];
    const logEntry = {
      id: `bkp-${crypto.randomUUID()}`,
      academic_year: academicYear,
      format: format as 'json' | 'sql' | 'csv',
      filename,
      record_count: dataset.registrations.length,
      created_at: new Date().toISOString(),
      created_by: req.authUser!.username,
    };
    db.backup_logs.unshift(logEntry);
    db.backup_logs = db.backup_logs.slice(0, 20);
    saveDatabase(db);

    res.json({
      filename,
      mimeType,
      content,
      logEntry,
      backupLogs: db.backup_logs,
    });
  });

  // Vite / Static serving
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PSB Online Sekolah IAS Al-Jannah server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
