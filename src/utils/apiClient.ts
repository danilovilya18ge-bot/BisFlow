import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  applyPlatformPlans,
  applySinglePlatformPlan,
  DEFAULT_PLATFORM_PLANS,
  getPlanDefinition,
  getPlanMonthlyFee,
  PLAN_IDS,
} from '../data/plans';
import { getStarterProductsForIndustry } from '../data/starterProducts';
import { computeOrderMetrics } from './calculations';
import type {
  AdminCompanySummary,
  AdminPlatformStats,
  AdminUserSummary,
  AppSettings,
  AuthUser,
  BillingCycle,
  Client,
  ClientType,
  Company,
  CompanyDatabaseState,
  CompanyIndustry,
  Courier,
  ExpenseRecord,
  Order,
  OrderLineItem,
  PaymentRecord,
  PlanDefinition,
  PlanId,
  PlatformRole,
  Product,
  SubscriptionStatus,
  SyncLogEntry,
} from '../types';

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'danilovilya18ge@gmail.com',
  'admin@bis-flow.ru',
]);
const BOOTSTRAP_ADMIN_UIDS = new Set(['jQ1WiYDjBAQJmJjTi7moapUQJLJ3']);
const SYNTHETIC_LOGIN_DOMAIN = 'login.bisflow.local';
const LOGIN_RE = /^[a-z0-9._-]{3,60}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let pendingRegistrationProfile: {
  login: string;
  name: string;
  email: string;
} | null = null;

function resolveLoginToAuthEmail(loginOrEmail: string): string {
  const cleaned = (loginOrEmail || '').trim().toLowerCase();
  if (!cleaned) {
    throw new Error('Введите логин или e-mail.');
  }
  if (cleaned.includes('@')) {
    if (!EMAIL_RE.test(cleaned)) {
      throw new Error('Укажите корректный e-mail.');
    }
    return cleaned;
  }
  if (!LOGIN_RE.test(cleaned)) {
    throw new Error(
      'Логин должен содержать 3–60 символов: латинские буквы, цифры, точку, дефис или подчёркивание.'
    );
  }
  return `${cleaned}@${SYNTHETIC_LOGIN_DOMAIN}`;
}

function extractDisplayLogin(authEmail: string): string {
  const lower = (authEmail || '').trim().toLowerCase();
  const suffix = `@${SYNTHETIC_LOGIN_DOMAIN}`;
  if (lower.endsWith(suffix)) {
    return lower.slice(0, -suffix.length);
  }
  return lower.split('@')[0] || 'user';
}

function formatFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return new Error(
        'Вход по логину и паролю ещё не включён в Firebase Console. Откройте Authentication → Sign-in method и включите провайдер «Email/Password».'
      );
    case 'auth/email-already-in-use':
      return new Error(
        'Этот логин или e-mail уже зарегистрирован. Войдите в существующий аккаунт или выберите другой логин.'
      );
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new Error('Неверный логин или пароль.');
    case 'auth/weak-password':
      return new Error('Пароль должен содержать минимум 6 символов.');
    case 'auth/invalid-email':
      return new Error('Некорректный формат логина или e-mail.');
    case 'auth/too-many-requests':
      return new Error('Слишком много попыток входа. Подождите немного и попробуйте снова.');
    case 'auth/user-disabled':
      return new Error('Учётная запись отключена администратором.');
    case 'auth/requires-recent-login':
      return new Error('Для смены пароля выйдите и войдите заново.');
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return new Error(
        'Домен сайта не добавлен в список разрешённых в Firebase Console (Authentication → Settings → Authorized domains).'
      );
    default:
      return err instanceof Error ? err : new Error('Не удалось выполнить авторизацию.');
  }
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  telegram: {
    botToken: '',
    chatId: '',
    enabled: false,
    notifyOnNewOrder: true,
    notifyOnPaymentChange: true,
    notifyDailyDigest: false,
  },
  crms: [],
  paymentSyncProvider: 'manual_crm',
  paymentSyncAuto: false,
  managers: [],
};

// --- Helpers ---

function tsToIso(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback || new Date().toISOString();
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeId(raw: string | undefined, prefix: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function deepStripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => deepStripUndefined(v)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = deepStripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizePhoneDigits(phone: string): string {
  return (phone || '').replace(/\D+/g, '');
}

function normalizeText(value: string): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function requireFirebaseUser(): FirebaseUser {
  const u = auth.currentUser;
  if (!u) {
    throw new Error('Необходимо войти в аккаунт.');
  }
  return u;
}

function isBootstrapAdminUser(fbUser: FirebaseUser | null | undefined): boolean {
  if (!fbUser) return false;
  if (BOOTSTRAP_ADMIN_UIDS.has(fbUser.uid)) return true;
  return (
    Boolean(fbUser.emailVerified) &&
    BOOTSTRAP_ADMIN_EMAILS.has((fbUser.email || '').trim().toLowerCase())
  );
}

async function hasTrustedAdminDoc(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function mapUserDoc(id: string, data: DocumentData): AuthUser {
  return {
    id,
    login: String(data.login || ''),
    name: String(data.name || data.login || ''),
    email: String(data.email || ''),
    role: data.role === 'platform_admin' ? 'platform_admin' : 'user',
    active: data.active !== false,
    createdAt: tsToIso(data.createdAt),
    lastLoginAt: data.lastLoginAt ? tsToIso(data.lastLoginAt) : undefined,
  };
}

function mapCompanyDoc(id: string, data: DocumentData): Company {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    ownerLogin: typeof data.ownerLogin === 'string' ? data.ownerLogin : undefined,
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : undefined,
    ownerEmail: String(data.ownerEmail || ''),
    name: String(data.name || ''),
    industry: (data.industry || 'other') as CompanyIndustry,
    plan: (data.plan || 'start') as PlanId,
    billingCycle: (data.billingCycle || 'monthly') as BillingCycle,
    subscriptionStatus: (data.subscriptionStatus || 'active') as SubscriptionStatus,
    subscriptionEndsAt:
      typeof data.subscriptionEndsAt === 'string' ? data.subscriptionEndsAt : undefined,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    email: typeof data.email === 'string' ? data.email : undefined,
    address: typeof data.address === 'string' ? data.address : undefined,
    taxId: typeof data.taxId === 'string' ? data.taxId : undefined,
    orderPrefix: typeof data.orderPrefix === 'string' ? data.orderPrefix : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapProductDoc(id: string, data: DocumentData): Product {
  return {
    id,
    companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    sku: typeof data.sku === 'string' ? data.sku : undefined,
    name: String(data.name || ''),
    category: String(data.category || 'Общее'),
    unit: String(data.unit || 'шт'),
    price: Number(data.price) || 0,
    costPrice: typeof data.costPrice === 'number' ? data.costPrice : undefined,
    stock: typeof data.stock === 'number' ? data.stock : undefined,
    trackStock: typeof data.trackStock === 'boolean' ? data.trackStock : undefined,
    description: typeof data.description === 'string' ? data.description : undefined,
    active: data.active !== false,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapClientDoc(id: string, data: DocumentData): Client {
  return {
    id,
    companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
    name: String(data.name || ''),
    type: (data.type || 'individual') as ClientType,
    company: typeof data.company === 'string' ? data.company : undefined,
    phone: String(data.phone || ''),
    address: typeof data.address === 'string' ? data.address : undefined,
    email: typeof data.email === 'string' ? data.email : undefined,
    telegram: typeof data.telegram === 'string' ? data.telegram : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt:
      typeof data.clientCreatedAt === 'string' && data.clientCreatedAt
        ? data.clientCreatedAt
        : tsToIso(data.createdAt),
  };
}

function mapCourierDoc(id: string, data: DocumentData): Courier {
  return {
    id,
    companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
    name: String(data.name || ''),
    phone: String(data.phone || ''),
    vehicle: typeof data.vehicle === 'string' ? data.vehicle : '',
    active: data.active !== false,
  };
}

function mapOrderDoc(id: string, data: DocumentData): Order {
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
    orderNumber: String(data.orderNumber || ''),
    clientId: String(data.clientId || ''),
    clientName: String(data.clientName || ''),
    contactName: String(data.contactName || ''),
    contactPhone: String(data.contactPhone || ''),
    address: String(data.address || ''),
    dueDate: String(data.dueDate || getTodayIso()),
    dueTime: String(data.dueTime || ''),
    source: String(data.source || 'direct'),
    externalOrderId: typeof data.externalOrderId === 'string' ? data.externalOrderId : undefined,
    channelCommissionPercent:
      typeof data.channelCommissionPercent === 'number' ? data.channelCommissionPercent : undefined,
    deliveryFee: typeof data.deliveryFee === 'number' ? data.deliveryFee : undefined,
    courierId: typeof data.courierId === 'string' ? data.courierId : undefined,
    courierName: typeof data.courierName === 'string' ? data.courierName : undefined,
    courierPhone: typeof data.courierPhone === 'string' ? data.courierPhone : undefined,
    managerId: typeof data.managerId === 'string' ? data.managerId : undefined,
    managerName: typeof data.managerName === 'string' ? data.managerName : undefined,
    managerPhone: typeof data.managerPhone === 'string' ? data.managerPhone : undefined,
    status: String(data.status || 'new'),
    paymentStatus: String(data.paymentStatus || 'unpaid'),
    paidAmount: Number(data.paidAmount) || 0,
    paymentHistory: Array.isArray(data.paymentHistory)
      ? (data.paymentHistory as PaymentRecord[])
      : [],
    lastPaymentSyncAt:
      typeof data.lastPaymentSyncAt === 'string' ? data.lastPaymentSyncAt : undefined,
    items: Array.isArray(data.items) ? (data.items as OrderLineItem[]) : [],
    discountPercent: typeof data.discountPercent === 'number' ? data.discountPercent : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    internalNotes: typeof data.internalNotes === 'string' ? data.internalNotes : undefined,
    externalCrmId: typeof data.externalCrmId === 'string' ? data.externalCrmId : undefined,
    externalCrmName: typeof data.externalCrmName === 'string' ? data.externalCrmName : undefined,
    lastCrmSyncAt: typeof data.lastCrmSyncAt === 'string' ? data.lastCrmSyncAt : undefined,
    createdAt:
      typeof data.orderCreatedAt === 'string' && data.orderCreatedAt
        ? data.orderCreatedAt
        : tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapExpenseDoc(id: string, data: DocumentData): ExpenseRecord {
  return {
    id,
    companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
    orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
    category: String(data.category || 'other'),
    description: String(data.description || ''),
    amount: Number(data.amount) || 0,
    date: String(data.date || getTodayIso()),
    paidBy: typeof data.paidBy === 'string' ? data.paidBy : undefined,
  };
}

function mapSettingsDoc(data: DocumentData | undefined): AppSettings {
  if (!data) {
    return {
      ...DEFAULT_APP_SETTINGS,
      telegram: { ...DEFAULT_APP_SETTINGS.telegram },
      crms: [],
      managers: [],
    };
  }
  const tg = (data.telegram || {}) as Partial<AppSettings['telegram']>;
  return {
    telegram: {
      botToken: String(tg.botToken || ''),
      chatId: String(tg.chatId || ''),
      enabled: Boolean(tg.enabled),
      notifyOnNewOrder: tg.notifyOnNewOrder !== false,
      notifyOnPaymentChange: tg.notifyOnPaymentChange !== false,
      notifyDailyDigest: Boolean(tg.notifyDailyDigest),
    },
    crms: Array.isArray(data.crms) ? data.crms : [],
    paymentSyncProvider:
      data.paymentSyncProvider === 'yookassa' ||
      data.paymentSyncProvider === 'tinkoff' ||
      data.paymentSyncProvider === 'sber' ||
      data.paymentSyncProvider === 'manual_crm'
        ? data.paymentSyncProvider
        : 'manual_crm',
    paymentSyncAuto: Boolean(data.paymentSyncAuto),
    lastGlobalPaymentSyncAt:
      typeof data.lastGlobalPaymentSyncAt === 'string' ? data.lastGlobalPaymentSyncAt : undefined,
    managers: Array.isArray(data.managers) ? data.managers : [],
    dictionaries:
      data.dictionaries && typeof data.dictionaries === 'object' ? data.dictionaries : undefined,
  };
}

function mapSyncLogDoc(id: string, data: DocumentData): SyncLogEntry {
  return {
    id,
    timestamp: String(data.timestamp || tsToIso(data.createdAt)),
    channel: (data.channel || 'telegram') as SyncLogEntry['channel'],
    direction: data.direction === 'inbound' ? 'inbound' : 'outbound',
    status:
      data.status === 'success' || data.status === 'simulated' || data.status === 'error'
        ? data.status
        : 'success',
    message: String(data.message || ''),
    orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
  };
}

let cachedUserRole: { uid: string; role: PlatformRole } | null = null;

async function isCurrentUserAdmin(): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser) return false;
  if (isBootstrapAdminUser(fbUser)) return true;
  if (cachedUserRole && cachedUserRole.uid === fbUser.uid) {
    return cachedUserRole.role === 'platform_admin';
  }
  if (await hasTrustedAdminDoc(fbUser.uid)) {
    cachedUserRole = { uid: fbUser.uid, role: 'platform_admin' };
    return true;
  }
  const path = `users/${fbUser.uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', fbUser.uid));
    const role: PlatformRole =
      snap.exists() && snap.data().role === 'platform_admin' ? 'platform_admin' : 'user';
    cachedUserRole = { uid: fbUser.uid, role };
    return role === 'platform_admin';
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function getCompanyOrThrow(companyId: string): Promise<Company> {
  const path = `companies/${companyId}`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId));
    if (!snap.exists()) {
      throw new Error('Компания не найдена.');
    }
    return mapCompanyDoc(snap.id, snap.data());
  } catch (err) {
    if (err instanceof Error && err.message === 'Компания не найдена.') {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function listSubcollectionDocs(companyId: string, subcollection: string) {
  const fbUser = requireFirebaseUser();
  const isAdmin = await isCurrentUserAdmin();
  const path = `companies/${companyId}/${subcollection}`;
  try {
    const colRef = collection(db, 'companies', companyId, subcollection);
    const q = isAdmin ? colRef : query(colRef, where('ownerId', '==', fbUser.uid));
    const snap = await getDocs(q);
    return snap.docs;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Auth (Firebase Auth Email/Password + Persistent /users/{uid}) ---

export async function syncSignedInUserProfile(fbUser: FirebaseUser): Promise<AuthUser> {
  const authEmail = (fbUser.email || '').trim().toLowerCase();
  const userRef = doc(db, 'users', fbUser.uid);
  const path = `users/${fbUser.uid}`;

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const bootstrapAdmin = isBootstrapAdminUser(fbUser);
  const trustedAdmin = bootstrapAdmin || (await hasTrustedAdminDoc(fbUser.uid));

  if (!snap.exists()) {
    const pending = pendingRegistrationProfile;
    const isSynthetic = authEmail.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`);
    const login = clampStr(
      pending?.login || extractDisplayLogin(authEmail),
      80,
      'user'
    );
    const name = clampStr(
      pending?.name || fbUser.displayName || login,
      120,
      login
    );
    const contactEmail = clampStr(
      pending?.email || (isSynthetic ? '' : authEmail),
      200,
      ''
    );
    const role: PlatformRole = trustedAdmin ? 'platform_admin' : 'user';
    const payload = {
      id: fbUser.uid,
      login,
      name,
      email: contactEmail,
      role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    cachedUserRole = { uid: fbUser.uid, role };
    const nowIso = new Date().toISOString();
    return {
      id: fbUser.uid,
      login,
      name,
      email: contactEmail,
      role,
      active: true,
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
  }

  const existing = mapUserDoc(snap.id, snap.data());
  if (!existing.active && !trustedAdmin) {
    await signOut(auth).catch(() => undefined);
    cachedUserRole = null;
    throw new Error('Учётная запись заблокирована администратором платформы.');
  }

  const nextRole: PlatformRole = trustedAdmin ? 'platform_admin' : existing.role;
  const updatePayload: Record<string, unknown> = {
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (trustedAdmin && existing.role !== 'platform_admin') {
    updatePayload.role = 'platform_admin';
    updatePayload.active = true;
  }

  try {
    await updateDoc(userRef, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  cachedUserRole = { uid: fbUser.uid, role: nextRole };
  return {
    ...existing,
    role: nextRole,
    active: trustedAdmin ? true : existing.active,
    lastLoginAt: new Date().toISOString(),
  };
}

export async function loginWithPassword(login: string, password: string): Promise<AuthUser> {
  const authEmail = resolveLoginToAuthEmail(login);
  if (!password) {
    throw new Error('Введите пароль.');
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, authEmail, password);
    return await syncSignedInUserProfile(cred.user);
  } catch (err) {
    throw formatFirebaseAuthError(err);
  }
}

export async function registerAccount(input: {
  login: string;
  password: string;
  name: string;
  email?: string;
}): Promise<AuthUser> {
  const cleanLogin = (input.login || '').trim();
  const authEmail = resolveLoginToAuthEmail(cleanLogin);
  if (!input.password || input.password.length < 6) {
    throw new Error('Пароль должен содержать минимум 6 символов.');
  }
  const cleanName = clampStr(input.name || cleanLogin, 120, cleanLogin);
  const cleanEmail = (input.email || '').trim().toLowerCase();
  if (cleanEmail && !EMAIL_RE.test(cleanEmail)) {
    throw new Error('Укажите корректный e-mail.');
  }

  pendingRegistrationProfile = {
    login: clampStr(cleanLogin.toLowerCase(), 80, 'user'),
    name: cleanName,
    email: cleanEmail || (authEmail.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`) ? '' : authEmail),
  };

  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, input.password);
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
    if (!authEmail.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`)) {
      await sendEmailVerification(cred.user).catch(() => undefined);
    }
    return await syncSignedInUserProfile(cred.user);
  } catch (err) {
    throw formatFirebaseAuthError(err);
  } finally {
    pendingRegistrationProfile = null;
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const fbUser = requireFirebaseUser();
  if (!fbUser.email) {
    throw new Error('Смена пароля недоступна для этой учётной записи.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error('Новый пароль должен содержать минимум 6 символов.');
  }
  try {
    const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    await updatePassword(fbUser, newPassword);
  } catch (err) {
    throw formatFirebaseAuthError(err);
  }
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
    throw new Error('Укажите корректный e-mail, на который был зарегистрирован аккаунт.');
  }
  auth.languageCode = 'ru';
  const continueUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;

  try {
    if (continueUrl) {
      try {
        await sendPasswordResetEmail(auth, cleanEmail, {
          url: continueUrl,
          handleCodeInApp: false,
        });
      } catch (innerErr) {
        const code = (innerErr as { code?: string })?.code || '';
        if (
          code === 'auth/unauthorized-continue-uri' ||
          code === 'auth/invalid-continue-uri' ||
          code === 'auth/missing-continue-uri'
        ) {
          await sendPasswordResetEmail(auth, cleanEmail);
        } else {
          throw innerErr;
        }
      }
    } else {
      await sendPasswordResetEmail(auth, cleanEmail);
    }

    return {
      message: `Если аккаунт ${cleanEmail} зарегистрирован, письмо со ссылкой для смены пароля отправлено. Если письма нет 1–2 минуты, проверьте папку «Спам».`,
    };
  } catch (err) {
    throw formatFirebaseAuthError(err);
  }
}

export async function signOutCurrentUser(): Promise<void> {
  cachedUserRole = null;
  await signOut(auth);
}

// --- Platform Plans (Firestore /plans/{planId}) ---

function mapPlanDoc(planId: PlanId, data: DocumentData): PlanDefinition {
  const fallback =
    DEFAULT_PLATFORM_PLANS.find((p) => p.id === planId) || DEFAULT_PLATFORM_PLANS[0];
  const rawFeatures = Array.isArray(data.features)
    ? data.features
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => f.trim().slice(0, 200))
        .slice(0, 20)
    : fallback.features;

  return {
    id: planId,
    name: clampStr(data.name, 60, fallback.name) || fallback.name,
    audience: clampStr(data.audience, 240, fallback.audience) || fallback.audience,
    monthlyPrice: Math.round(clampNum(data.monthlyPrice, 0, 10000000, fallback.monthlyPrice)),
    yearlyMonthlyPrice: Math.round(
      clampNum(data.yearlyMonthlyPrice, 0, 10000000, fallback.yearlyMonthlyPrice)
    ),
    maxCompanies: Math.round(clampNum(data.maxCompanies, 1, 100, fallback.maxCompanies)),
    maxProducts:
      data.maxProducts === null
        ? null
        : typeof data.maxProducts === 'number' && Number.isFinite(data.maxProducts)
        ? Math.round(clampNum(data.maxProducts, 1, 1000000, fallback.maxProducts ?? 50))
        : fallback.maxProducts,
    maxOrdersPerMonth:
      data.maxOrdersPerMonth === null
        ? null
        : typeof data.maxOrdersPerMonth === 'number' && Number.isFinite(data.maxOrdersPerMonth)
        ? Math.round(
            clampNum(data.maxOrdersPerMonth, 1, 1000000, fallback.maxOrdersPerMonth ?? 10)
          )
        : fallback.maxOrdersPerMonth,
    maxEmployees: Math.round(clampNum(data.maxEmployees, 1, 10000, fallback.maxEmployees)),
    allowTelegramAndIntegrations:
      typeof data.allowTelegramAndIntegrations === 'boolean'
        ? data.allowTelegramAndIntegrations
        : fallback.allowTelegramAndIntegrations,
    highlighted:
      typeof data.highlighted === 'boolean' ? data.highlighted : Boolean(fallback.highlighted),
    features: rawFeatures,
  };
}

export async function fetchPlatformPlans(): Promise<PlanDefinition[]> {
  const results = await Promise.all(
    PLAN_IDS.map(async (planId) => {
      try {
        const snap = await getDoc(doc(db, 'plans', planId));
        if (snap.exists()) {
          return mapPlanDoc(planId, snap.data());
        }
      } catch {
        // Fallback to default plan definition when document does not exist or offline
      }
      return DEFAULT_PLATFORM_PLANS.find((p) => p.id === planId) || DEFAULT_PLATFORM_PLANS[0];
    })
  );
  applyPlatformPlans(results);
  return results;
}

export function subscribePlatformPlans(): () => void {
  const currentMap = new Map<PlanId, PlanDefinition>(
    DEFAULT_PLATFORM_PLANS.map((p) => [p.id, { ...p, features: [...p.features] }])
  );
  const unsubs = PLAN_IDS.map((planId) =>
    onSnapshot(
      doc(db, 'plans', planId),
      (snap) => {
        if (snap.exists()) {
          currentMap.set(planId, mapPlanDoc(planId, snap.data()));
        } else {
          const def = DEFAULT_PLATFORM_PLANS.find((p) => p.id === planId)!;
          currentMap.set(planId, { ...def, features: [...def.features] });
        }
        applyPlatformPlans(PLAN_IDS.map((id) => currentMap.get(id)!));
      },
      () => {
        // Keep defaults/cached plans if listener cannot attach
      }
    )
  );
  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function adminSavePlan(input: PlanDefinition): Promise<PlanDefinition> {
  requireFirebaseUser();
  if (!PLAN_IDS.includes(input.id)) {
    throw new Error('Некорректный идентификатор тарифа.');
  }

  const name = clampStr(input.name, 60);
  if (!name) {
    throw new Error('Укажите название тарифа.');
  }
  const audience = clampStr(input.audience, 240);
  if (!audience) {
    throw new Error('Укажите краткое описание тарифа.');
  }

  const monthlyPrice = Math.round(clampNum(input.monthlyPrice, 0, 10000000, 0));
  const yearlyMonthlyPrice = Math.round(clampNum(input.yearlyMonthlyPrice, 0, 10000000, 0));
  const maxCompanies = Math.round(clampNum(input.maxCompanies, 1, 100, 1));
  const maxProducts =
    input.maxProducts === null
      ? null
      : Math.round(clampNum(input.maxProducts, 1, 1000000, 50));
  const maxOrdersPerMonth =
    input.maxOrdersPerMonth === null
      ? null
      : Math.round(clampNum(input.maxOrdersPerMonth, 1, 1000000, 10));
  const maxEmployees = Math.round(clampNum(input.maxEmployees, 1, 10000, 1));
  const allowTelegramAndIntegrations = Boolean(input.allowTelegramAndIntegrations);
  const highlighted = Boolean(input.highlighted);
  const features = (Array.isArray(input.features) ? input.features : [])
    .map((f) => clampStr(f, 200))
    .filter((f) => f.length > 0)
    .slice(0, 20);

  const planRef = doc(db, 'plans', input.id);
  const path = `plans/${input.id}`;

  const editableFields = {
    name,
    audience,
    monthlyPrice,
    yearlyMonthlyPrice,
    maxCompanies,
    maxProducts,
    maxOrdersPerMonth,
    maxEmployees,
    allowTelegramAndIntegrations,
    highlighted,
    features,
  };

  let exists = false;
  try {
    const existingSnap = await getDoc(planRef);
    exists = existingSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (exists) {
    try {
      await updateDoc(planRef, {
        ...editableFields,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(planRef, {
        id: input.id,
        ...editableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const saved: PlanDefinition = {
    id: input.id,
    ...editableFields,
  };
  applySinglePlatformPlan(saved);
  return saved;
}

// --- Platform Admin ---

export async function fetchAdminOverview(): Promise<{
  stats: AdminPlatformStats;
  companies: AdminCompanySummary[];
  users: AdminUserSummary[];
}> {
  requireFirebaseUser();
  await fetchPlatformPlans().catch(() => undefined);

  let usersSnap;
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  let companiesSnap;
  try {
    companiesSnap = await getDocs(collection(db, 'companies'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companies');
  }

  const allUsers = usersSnap.docs.map((d) => mapUserDoc(d.id, d.data()));
  const allCompanies = companiesSnap.docs.map((d) => mapCompanyDoc(d.id, d.data()));

  const companySummaries: AdminCompanySummary[] = await Promise.all(
    allCompanies.map(async (comp) => {
      const [productsDocs, ordersDocs, clientsDocs] = await Promise.all([
        listSubcollectionDocs(comp.id, 'products'),
        listSubcollectionDocs(comp.id, 'orders'),
        listSubcollectionDocs(comp.id, 'clients'),
      ]);
      const orders = ordersDocs.map((d) => mapOrderDoc(d.id, d.data()));
      let totalRevenue = 0;
      let paidRevenue = 0;
      for (const ord of orders) {
        if (ord.status === 'cancelled') continue;
        const fin = computeOrderMetrics(ord, []);
        totalRevenue += fin.revenue;
        paidRevenue += Math.min(fin.revenue, Number(ord.paidAmount) || 0);
      }
      const monthlyFee =
        comp.subscriptionStatus === 'active'
          ? getPlanMonthlyFee(comp.plan, comp.billingCycle)
          : 0;

      const ownerUser = allUsers.find((u) => u.id === comp.ownerId);

      return {
        ...comp,
        ownerLogin: comp.ownerLogin || ownerUser?.login,
        ownerName: comp.ownerName || ownerUser?.name,
        productsCount: productsDocs.length,
        ordersCount: orders.length,
        clientsCount: clientsDocs.length,
        totalRevenue,
        paidRevenue,
        monthlyFee,
      };
    })
  );

  companySummaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const userSummaries: AdminUserSummary[] = allUsers
    .map((u) => {
      const owned = companySummaries.filter((c) => c.ownerId === u.id);
      return {
        ...u,
        companiesCount: owned.length,
        plans: owned.map((c) => c.plan),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const planDistribution: Record<PlanId, number> = { start: 0, business: 0, pro: 0 };
  const statusDistribution: Record<SubscriptionStatus, number> = {
    active: 0,
    trial: 0,
    past_due: 0,
    suspended: 0,
  };

  let mrr = 0;
  let totalOrdersCount = 0;
  let totalGmv = 0;
  for (const c of companySummaries) {
    planDistribution[c.plan] = (planDistribution[c.plan] || 0) + 1;
    statusDistribution[c.subscriptionStatus] =
      (statusDistribution[c.subscriptionStatus] || 0) + 1;
    mrr += c.monthlyFee;
    totalOrdersCount += c.ordersCount;
    totalGmv += c.totalRevenue;
  }

  const stats: AdminPlatformStats = {
    totalCompanies: companySummaries.length,
    activeCompanies: statusDistribution.active,
    trialCompanies: statusDistribution.trial,
    suspendedCompanies: statusDistribution.suspended,
    totalUsers: userSummaries.length,
    activeUsers: userSummaries.filter((u) => u.active).length,
    mrr,
    totalOrdersCount,
    totalGmv,
    planDistribution,
    statusDistribution,
  };

  return { stats, companies: companySummaries, users: userSummaries };
}

export async function adminUpdateCompanySubscription(
  companyId: string,
  patch: {
    plan?: PlanId;
    billingCycle?: BillingCycle;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionEndsAt?: string;
  }
): Promise<Company> {
  requireFirebaseUser();
  const path = `companies/${companyId}`;
  const updatePayload = stripUndefined({
    plan: patch.plan,
    billingCycle: patch.billingCycle,
    subscriptionStatus: patch.subscriptionStatus,
    subscriptionEndsAt:
      patch.subscriptionEndsAt !== undefined
        ? clampStr(patch.subscriptionEndsAt, 64)
        : undefined,
    updatedAt: serverTimestamp(),
  });
  try {
    await updateDoc(doc(db, 'companies', companyId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return getCompanyOrThrow(companyId);
}

export async function adminUpdateUser(
  userId: string,
  patch: {
    active?: boolean;
    name?: string;
    email?: string;
    role?: PlatformRole;
  }
): Promise<AuthUser> {
  requireFirebaseUser();
  const path = `users/${userId}`;
  const userRef = doc(db, 'users', userId);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
  if (!snap.exists()) {
    throw new Error('Пользователь не найден.');
  }
  const existing = mapUserDoc(snap.id, snap.data());

  const updatePayload = stripUndefined({
    active: patch.active,
    name: patch.name !== undefined ? clampStr(patch.name, 120, existing.name) : undefined,
    email: patch.email !== undefined ? clampStr(patch.email, 200, existing.email) : undefined,
    role: patch.role,
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(userRef, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (patch.role === 'platform_admin') {
    const adminPath = `admins/${userId}`;
    try {
      await setDoc(doc(db, 'admins', userId), {
        email: patch.email || existing.email,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, adminPath);
    }
  } else if (patch.role === 'user') {
    const adminPath = `admins/${userId}`;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', userId));
      if (adminSnap.exists()) {
        await deleteDoc(doc(db, 'admins', userId));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, adminPath);
    }
  }

  const updatedSnap = await getDoc(userRef);
  return mapUserDoc(updatedSnap.id, updatedSnap.data() || snap.data());
}

export async function adminDeleteUser(userId: string): Promise<void> {
  const fbUser = requireFirebaseUser();
  if (userId === fbUser.uid) {
    throw new Error('Нельзя удалить собственный аккаунт администратора.');
  }

  // Cascade-delete user's companies first
  let companiesSnap;
  try {
    companiesSnap = await getDocs(
      query(collection(db, 'companies'), where('ownerId', '==', userId))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companies');
  }

  for (const compDoc of companiesSnap.docs) {
    await deleteCompanyApi(compDoc.id);
  }

  // Delete /admins/{userId} marker if present
  try {
    const adminSnap = await getDoc(doc(db, 'admins', userId));
    if (adminSnap.exists()) {
      await deleteDoc(doc(db, 'admins', userId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${userId}`);
  }

  // Delete /users/{userId}
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}`);
  }
}

// --- Companies ---

export async function fetchMyCompanies(): Promise<Company[]> {
  const fbUser = requireFirebaseUser();
  const isAdmin = await isCurrentUserAdmin();
  const path = 'companies';
  try {
    const colRef = collection(db, 'companies');
    const q = isAdmin ? colRef : query(colRef, where('ownerId', '==', fbUser.uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCompanyDoc(d.id, d.data()))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCompanyApi(input: {
  name: string;
  industry: CompanyIndustry;
  plan?: PlanId;
  billingCycle?: BillingCycle;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  orderPrefix?: string;
  includeStarterProducts?: boolean;
}): Promise<Company> {
  const fbUser = requireFirebaseUser();
  const isAdmin = await isCurrentUserAdmin();

  if (!isAdmin) {
    const existing = await fetchMyCompanies();
    if (existing.length >= 1) {
      throw new Error('На один аккаунт можно создать только одну компанию.');
    }
  }

  const name = clampStr(input.name, 120);
  if (!name) {
    throw new Error('Укажите название компании.');
  }

  const companyId = sanitizeId(`cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'cmp');
  const plan: PlanId = input.plan || 'start';
  const billingCycle: BillingCycle = input.billingCycle || 'monthly';
  const subscriptionStatus: SubscriptionStatus = plan === 'start' ? 'active' : 'trial';
  const authEmail = (fbUser.email || '').trim().toLowerCase();
  const isSyntheticAuthEmail = authEmail.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`);
  let profileLogin = extractDisplayLogin(authEmail);
  let profileName = clampStr(fbUser.displayName || profileLogin, 120, profileLogin);
  let profileEmail = isSyntheticAuthEmail ? '' : authEmail;
  try {
    const userSnap = await getDoc(doc(db, 'users', fbUser.uid));
    if (userSnap.exists()) {
      const u = mapUserDoc(userSnap.id, userSnap.data());
      profileLogin = u.login || profileLogin;
      profileName = u.name || profileName;
      profileEmail = u.email || profileEmail;
    }
  } catch {
    // fallback to auth user metadata
  }
  const ownerEmail = clampStr(profileEmail, 200, '');
  const ownerLogin = clampStr(profileLogin, 80, 'user');
  const ownerName = clampStr(profileName, 120, ownerLogin);

  const companyPayload = stripUndefined({
    id: companyId,
    ownerId: fbUser.uid,
    ownerLogin,
    ownerName,
    ownerEmail,
    name,
    industry: input.industry || 'other',
    plan,
    billingCycle,
    subscriptionStatus,
    subscriptionEndsAt: plan === 'start' ? undefined : addDaysIso(14),
    phone: input.phone ? clampStr(input.phone, 60) : undefined,
    email: input.email ? clampStr(input.email, 160) : undefined,
    address: input.address ? clampStr(input.address, 400) : undefined,
    taxId: input.taxId ? clampStr(input.taxId, 64) : undefined,
    orderPrefix: clampStr((input.orderPrefix || 'BF').toUpperCase(), 16, 'BF'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const companyPath = `companies/${companyId}`;
  try {
    await setDoc(doc(db, 'companies', companyId), companyPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, companyPath);
  }

  // Initialize default settings doc
  const settingsPath = `companies/${companyId}/settings/main`;
  try {
    await setDoc(doc(db, 'companies', companyId, 'settings', 'main'), {
      ownerId: fbUser.uid,
      companyId,
      telegram: { ...DEFAULT_APP_SETTINGS.telegram },
      crms: [],
      paymentSyncProvider: 'manual_crm',
      paymentSyncAuto: false,
      managers: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, settingsPath);
  }

  // Optional starter products
  if (input.includeStarterProducts !== false) {
    const starter = getStarterProductsForIndustry(input.industry || 'other');
    const batch = writeBatch(db);
    for (const p of starter) {
      const pid = sanitizeId(p.id, 'prd');
      batch.set(
        doc(db, 'companies', companyId, 'products', pid),
        stripUndefined({
          id: pid,
          ownerId: fbUser.uid,
          companyId,
          sku: p.sku ? clampStr(p.sku, 64) : undefined,
          name: clampStr(p.name, 200),
          category: clampStr(p.category, 100, 'Общее'),
          unit: clampStr(p.unit, 24, 'шт'),
          price: clampNum(p.price, 0, 100000000, 0),
          costPrice:
            p.costPrice !== undefined ? clampNum(p.costPrice, 0, 100000000, 0) : undefined,
          stock: p.stock !== undefined ? clampNum(p.stock, -1000000, 100000000, 0) : undefined,
          trackStock: Boolean(p.trackStock),
          description: p.description ? clampStr(p.description, 1000) : undefined,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}/products`);
    }
  }

  return getCompanyOrThrow(companyId);
}

export async function updateCompanyApi(
  companyId: string,
  patch: Partial<
    Pick<
      Company,
      | 'name'
      | 'industry'
      | 'phone'
      | 'email'
      | 'address'
      | 'taxId'
      | 'orderPrefix'
      | 'plan'
      | 'billingCycle'
    >
  >
): Promise<Company> {
  requireFirebaseUser();
  const existing = await getCompanyOrThrow(companyId);

  const nextPlan = patch.plan ?? existing.plan;
  const planChanged = patch.plan !== undefined && patch.plan !== existing.plan;
  let nextStatus: SubscriptionStatus | undefined;
  let nextEndsAt: string | undefined;
  if (planChanged) {
    nextStatus = nextPlan === 'start' ? 'active' : 'trial';
    nextEndsAt = nextPlan === 'start' ? '' : addDaysIso(14);
  }

  const updatePayload = stripUndefined({
    name: patch.name !== undefined ? clampStr(patch.name, 120, existing.name) : undefined,
    industry: patch.industry,
    phone: patch.phone !== undefined ? clampStr(patch.phone, 60) : undefined,
    email: patch.email !== undefined ? clampStr(patch.email, 160) : undefined,
    address: patch.address !== undefined ? clampStr(patch.address, 400) : undefined,
    taxId: patch.taxId !== undefined ? clampStr(patch.taxId, 64) : undefined,
    orderPrefix:
      patch.orderPrefix !== undefined
        ? clampStr(patch.orderPrefix.toUpperCase(), 16, 'BF')
        : undefined,
    plan: patch.plan,
    billingCycle: patch.billingCycle,
    subscriptionStatus: nextStatus,
    subscriptionEndsAt: nextEndsAt,
    updatedAt: serverTimestamp(),
  });

  const path = `companies/${companyId}`;
  try {
    await updateDoc(doc(db, 'companies', companyId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return getCompanyOrThrow(companyId);
}

export async function deleteCompanyApi(companyId: string): Promise<void> {
  requireFirebaseUser();
  const subcollections = [
    'products',
    'orders',
    'clients',
    'couriers',
    'expenses',
    'settings',
    'syncLogs',
  ];

  for (const sub of subcollections) {
    const docs = await listSubcollectionDocs(companyId, sub);
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `companies/${companyId}/${sub}`);
      }
    }
  }

  const path = `companies/${companyId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCompanyDataApi(companyId: string): Promise<CompanyDatabaseState> {
  requireFirebaseUser();
  const [
    productsDocs,
    ordersDocs,
    clientsDocs,
    couriersDocs,
    expensesDocs,
    syncLogsDocs,
    settingsSnap,
  ] = await Promise.all([
    listSubcollectionDocs(companyId, 'products'),
    listSubcollectionDocs(companyId, 'orders'),
    listSubcollectionDocs(companyId, 'clients'),
    listSubcollectionDocs(companyId, 'couriers'),
    listSubcollectionDocs(companyId, 'expenses'),
    listSubcollectionDocs(companyId, 'syncLogs'),
    (async () => {
      const settingsPath = `companies/${companyId}/settings/main`;
      try {
        return await getDoc(doc(db, 'companies', companyId, 'settings', 'main'));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, settingsPath);
      }
    })(),
  ]);

  return {
    products: productsDocs
      .map((d) => mapProductDoc(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    orders: ordersDocs
      .map((d) => mapOrderDoc(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    clients: clientsDocs
      .map((d) => mapClientDoc(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    couriers: couriersDocs
      .map((d) => mapCourierDoc(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    expenses: expensesDocs
      .map((d) => mapExpenseDoc(d.id, d.data()))
      .sort((a, b) => b.date.localeCompare(a.date)),
    settings: mapSettingsDoc(settingsSnap.exists() ? settingsSnap.data() : undefined),
    syncLogs: syncLogsDocs
      .map((d) => mapSyncLogDoc(d.id, d.data()))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
  };
}

// --- Products ---

function buildProductMutableFields(product: Partial<Product>) {
  return stripUndefined({
    sku: product.sku !== undefined ? clampStr(product.sku, 64) : undefined,
    name: clampStr(product.name, 200, 'Без названия'),
    category: clampStr(product.category, 100, 'Общее'),
    unit: clampStr(product.unit, 24, 'шт'),
    price: clampNum(product.price, 0, 100000000, 0),
    costPrice:
      product.costPrice !== undefined ? clampNum(product.costPrice, 0, 100000000, 0) : undefined,
    stock:
      product.stock !== undefined ? clampNum(product.stock, -1000000, 100000000, 0) : undefined,
    trackStock: product.trackStock !== undefined ? Boolean(product.trackStock) : undefined,
    description:
      product.description !== undefined ? clampStr(product.description, 1000) : undefined,
    active: product.active !== false,
  });
}

export async function saveProductApi(companyId: string, product: Product): Promise<Product> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const planDef = getPlanDefinition(company.plan);
  const productId = sanitizeId(product.id, 'prd');
  const ref = doc(db, 'companies', companyId, 'products', productId);
  const path = `companies/${companyId}/products/${productId}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const mutable = buildProductMutableFields(product);

  if (existingSnap.exists()) {
    try {
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    if (planDef.maxProducts !== null) {
      const existingProducts = await listSubcollectionDocs(companyId, 'products');
      if (existingProducts.length >= planDef.maxProducts) {
        throw new Error(
          `На тарифе «${planDef.name}» можно добавить до ${planDef.maxProducts} позиций в каталог. Перейдите на более высокий тариф в разделе «Компания и тариф».`
        );
      }
    }
    try {
      await setDoc(ref, {
        id: productId,
        ownerId: company.ownerId,
        companyId,
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const savedSnap = await getDoc(ref);
  return mapProductDoc(savedSnap.id, savedSnap.data() || {});
}

export interface BatchImportProductsResult {
  imported: number;
  added: number;
  updated: number;
  unchanged: number;
  skippedByLimit: number;
}

export async function batchImportProductsApi(
  companyId: string,
  items: Partial<Omit<Product, 'id'>>[]
): Promise<BatchImportProductsResult> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const planDef = getPlanDefinition(company.plan);

  const existingDocs = await listSubcollectionDocs(companyId, 'products');
  const existingProducts = existingDocs.map((d) => mapProductDoc(d.id, d.data()));

  const bySku = new Map<string, Product>();
  const byName = new Map<string, Product>();
  for (const p of existingProducts) {
    if (p.sku && p.sku.trim()) {
      bySku.set(normalizeText(p.sku), p);
    }
    if (p.name && p.name.trim()) {
      byName.set(normalizeText(p.name), p);
    }
  }

  let currentCount = existingProducts.length;
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let skippedByLimit = 0;

  type PendingOp =
    | { kind: 'set'; id: string; data: Record<string, unknown> }
    | { kind: 'update'; id: string; data: Record<string, unknown> };

  const ops: PendingOp[] = [];
  const baseTime = Date.now();

  items.forEach((raw, idx) => {
    const cleanName = clampStr(raw.name, 200);
    if (!cleanName) return;

    const cleanSku = clampStr(raw.sku, 64);
    const cleanCategory = clampStr(raw.category, 100, 'Общее');
    const cleanUnit = clampStr(raw.unit, 24, 'шт');
    const cleanPrice = clampNum(raw.price, 0, 100000000, 0);
    const cleanCostPrice =
      raw.costPrice !== undefined ? clampNum(raw.costPrice, 0, 100000000, 0) : undefined;
    const cleanStock =
      raw.stock !== undefined ? clampNum(raw.stock, -1000000, 100000000, 0) : undefined;
    const cleanTrackStock = raw.trackStock !== undefined ? Boolean(raw.trackStock) : false;
    const cleanDesc = raw.description !== undefined ? clampStr(raw.description, 1000) : '';
    const cleanActive = raw.active !== false;

    const matched =
      (cleanSku ? bySku.get(normalizeText(cleanSku)) : undefined) ||
      byName.get(normalizeText(cleanName));

    if (matched) {
      const same =
        (matched.sku || '') === cleanSku &&
        matched.name === cleanName &&
        matched.category === cleanCategory &&
        matched.unit === cleanUnit &&
        matched.price === cleanPrice &&
        (matched.costPrice ?? undefined) === cleanCostPrice &&
        (matched.stock ?? undefined) === cleanStock &&
        Boolean(matched.trackStock) === cleanTrackStock &&
        (matched.description || '') === cleanDesc &&
        matched.active === cleanActive;

      if (same) {
        unchanged++;
        return;
      }

      const patch = stripUndefined({
        sku: cleanSku,
        name: cleanName,
        category: cleanCategory,
        unit: cleanUnit,
        price: cleanPrice,
        costPrice: cleanCostPrice,
        stock: cleanStock,
        trackStock: cleanTrackStock,
        description: cleanDesc,
        active: cleanActive,
        updatedAt: serverTimestamp(),
      });
      ops.push({ kind: 'update', id: matched.id, data: patch });
      Object.assign(matched, {
        sku: cleanSku,
        name: cleanName,
        category: cleanCategory,
        unit: cleanUnit,
        price: cleanPrice,
        costPrice: cleanCostPrice,
        stock: cleanStock,
        trackStock: cleanTrackStock,
        description: cleanDesc,
        active: cleanActive,
      });
      if (cleanSku) bySku.set(normalizeText(cleanSku), matched);
      byName.set(normalizeText(cleanName), matched);
      updated++;
      return;
    }

    if (planDef.maxProducts !== null && currentCount >= planDef.maxProducts) {
      skippedByLimit++;
      return;
    }

    const newId = sanitizeId(`prd-${baseTime}-${idx}`, 'prd');
    const payload = stripUndefined({
      id: newId,
      ownerId: company.ownerId,
      companyId,
      sku: cleanSku || undefined,
      name: cleanName,
      category: cleanCategory,
      unit: cleanUnit,
      price: cleanPrice,
      costPrice: cleanCostPrice,
      stock: cleanStock,
      trackStock: cleanTrackStock,
      description: cleanDesc || undefined,
      active: cleanActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops.push({ kind: 'set', id: newId, data: payload });

    const virtualProduct: Product = {
      id: newId,
      sku: cleanSku || undefined,
      name: cleanName,
      category: cleanCategory,
      unit: cleanUnit,
      price: cleanPrice,
      costPrice: cleanCostPrice,
      stock: cleanStock,
      trackStock: cleanTrackStock,
      description: cleanDesc || undefined,
      active: cleanActive,
    };
    if (cleanSku) bySku.set(normalizeText(cleanSku), virtualProduct);
    byName.set(normalizeText(cleanName), virtualProduct);
    currentCount++;
    added++;
  });

  for (let i = 0; i < ops.length; i += 400) {
    const chunk = ops.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'companies', companyId, 'products', op.id);
      if (op.kind === 'set') {
        batch.set(ref, op.data);
      } else {
        batch.update(ref, op.data);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}/products`);
    }
  }

  return {
    imported: added + updated,
    added,
    updated,
    unchanged,
    skippedByLimit,
  };
}

export async function deleteProductApi(companyId: string, productId: string): Promise<void> {
  requireFirebaseUser();
  const path = `companies/${companyId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Orders ---

export async function saveOrderApi(companyId: string, order: Order): Promise<Order> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const planDef = getPlanDefinition(company.plan);
  const orderId = sanitizeId(order.id, 'ord');
  const ref = doc(db, 'companies', companyId, 'orders', orderId);
  const path = `companies/${companyId}/orders/${orderId}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!existingSnap.exists() && planDef.maxOrdersPerMonth !== null) {
    const existingOrdersDocs = await listSubcollectionDocs(companyId, 'orders');
    const targetMonth = (order.dueDate || getTodayIso()).slice(0, 7);
    const monthCount = existingOrdersDocs.filter((d) => {
      const data = d.data();
      if (data.status === 'cancelled') return false;
      const m = String(data.dueDate || tsToIso(data.createdAt)).slice(0, 7);
      return m === targetMonth;
    }).length;
    if (monthCount >= planDef.maxOrdersPerMonth) {
      throw new Error(
        `На тарифе «${planDef.name}» можно создать до ${planDef.maxOrdersPerMonth} заказов в месяц. Перейдите на более высокий тариф в разделе «Компания и тариф».`
      );
    }
  }

  // Auto-link or auto-create client when clientId is empty
  let resolvedClientId = clampStr(order.clientId, 128);
  const cleanClientName = clampStr(order.clientName, 200);
  const cleanContactName = clampStr(order.contactName, 160);
  const cleanContactPhone = clampStr(order.contactPhone, 40);

  if (!resolvedClientId && (cleanContactPhone || cleanClientName || cleanContactName)) {
    const clientsDocs = await listSubcollectionDocs(companyId, 'clients');
    const clients = clientsDocs.map((d) => mapClientDoc(d.id, d.data()));
    const phoneDigits = normalizePhoneDigits(cleanContactPhone);
    const targetName = normalizeText(cleanContactName || cleanClientName);

    const matched = clients.find((c) => {
      if (phoneDigits.length >= 7 && normalizePhoneDigits(c.phone) === phoneDigits) {
        return true;
      }
      if (targetName && (normalizeText(c.name) === targetName || normalizeText(c.company || '') === targetName)) {
        return true;
      }
      return false;
    });

    if (matched) {
      resolvedClientId = matched.id;
    } else {
      const newClientId = sanitizeId(`cl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, 'cl');
      const clientPayload = stripUndefined({
        id: newClientId,
        ownerId: company.ownerId,
        companyId,
        name: clampStr(cleanContactName || cleanClientName || 'Клиент', 160, 'Клиент'),
        type: (cleanClientName && cleanContactName && cleanClientName !== cleanContactName
          ? 'company'
          : 'individual') as ClientType,
        company:
          cleanClientName && cleanClientName !== cleanContactName
            ? clampStr(cleanClientName, 160)
            : undefined,
        phone: clampStr(cleanContactPhone || '—', 40, '—'),
        address: order.address ? clampStr(order.address, 400) : undefined,
        clientCreatedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await setDoc(doc(db, 'companies', companyId, 'clients', newClientId), clientPayload);
        resolvedClientId = newClientId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `companies/${companyId}/clients/${newClientId}`);
      }
    }
  }

  const sanitizedItems = (Array.isArray(order.items) ? order.items : [])
    .slice(0, 150)
    .map((item) => deepStripUndefined(item));

  const sanitizedPayments = (Array.isArray(order.paymentHistory) ? order.paymentHistory : [])
    .slice(0, 50)
    .map((p) => deepStripUndefined(p));

  const mutableFields = stripUndefined({
    orderNumber: clampStr(order.orderNumber, 40, `BF-${Date.now().toString().slice(-4)}`),
    clientId: resolvedClientId,
    clientName: cleanClientName,
    contactName: cleanContactName,
    contactPhone: cleanContactPhone,
    address: clampStr(order.address, 400),
    dueDate: clampStr(order.dueDate, 20, getTodayIso()),
    dueTime: clampStr(order.dueTime, 20),
    source: clampStr(order.source, 64, 'direct'),
    externalOrderId:
      order.externalOrderId !== undefined ? clampStr(order.externalOrderId, 80) : undefined,
    channelCommissionPercent:
      order.channelCommissionPercent !== undefined
        ? clampNum(order.channelCommissionPercent, 0, 100, 0)
        : undefined,
    deliveryFee:
      order.deliveryFee !== undefined ? clampNum(order.deliveryFee, 0, 100000000, 0) : undefined,
    courierId: order.courierId !== undefined ? clampStr(order.courierId, 128) : undefined,
    courierName: order.courierName !== undefined ? clampStr(order.courierName, 120) : undefined,
    courierPhone: order.courierPhone !== undefined ? clampStr(order.courierPhone, 40) : undefined,
    managerId: order.managerId !== undefined ? clampStr(order.managerId, 128) : undefined,
    managerName: order.managerName !== undefined ? clampStr(order.managerName, 120) : undefined,
    managerPhone: order.managerPhone !== undefined ? clampStr(order.managerPhone, 40) : undefined,
    status: clampStr(order.status, 64, 'new'),
    paymentStatus: clampStr(order.paymentStatus, 64, 'unpaid'),
    paidAmount: clampNum(order.paidAmount, 0, 100000000, 0),
    paymentHistory: sanitizedPayments,
    lastPaymentSyncAt:
      order.lastPaymentSyncAt !== undefined ? clampStr(order.lastPaymentSyncAt, 64) : undefined,
    items: sanitizedItems,
    discountPercent:
      order.discountPercent !== undefined ? clampNum(order.discountPercent, 0, 100, 0) : undefined,
    notes: order.notes !== undefined ? clampStr(order.notes, 2000) : undefined,
    internalNotes:
      order.internalNotes !== undefined ? clampStr(order.internalNotes, 2000) : undefined,
    externalCrmId:
      order.externalCrmId !== undefined ? clampStr(order.externalCrmId, 128) : undefined,
    externalCrmName:
      order.externalCrmName !== undefined ? clampStr(order.externalCrmName, 80) : undefined,
    lastCrmSyncAt:
      order.lastCrmSyncAt !== undefined ? clampStr(order.lastCrmSyncAt, 64) : undefined,
  });

  if (existingSnap.exists()) {
    try {
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        id: orderId,
        ownerId: company.ownerId,
        companyId,
        ...mutableFields,
        orderCreatedAt: clampStr(order.createdAt, 64, new Date().toISOString()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const savedSnap = await getDoc(ref);
  return mapOrderDoc(savedSnap.id, savedSnap.data() || {});
}

export async function deleteOrderApi(companyId: string, orderId: string): Promise<void> {
  requireFirebaseUser();
  const path = `companies/${companyId}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Clients ---

export async function saveClientApi(companyId: string, client: Client): Promise<Client> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const clientId = sanitizeId(client.id, 'cl');
  const ref = doc(db, 'companies', companyId, 'clients', clientId);
  const path = `companies/${companyId}/clients/${clientId}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const mutable = stripUndefined({
    name: clampStr(client.name, 160, 'Клиент'),
    type: (client.type || 'individual') as ClientType,
    company: client.company !== undefined ? clampStr(client.company, 160) : undefined,
    phone: clampStr(client.phone || '—', 40, '—'),
    address: client.address !== undefined ? clampStr(client.address, 400) : undefined,
    email: client.email !== undefined ? clampStr(client.email, 160) : undefined,
    telegram: client.telegram !== undefined ? clampStr(client.telegram, 100) : undefined,
    notes: client.notes !== undefined ? clampStr(client.notes, 1000) : undefined,
  });

  if (existingSnap.exists()) {
    try {
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        id: clientId,
        ownerId: company.ownerId,
        companyId,
        ...mutable,
        clientCreatedAt: clampStr(client.createdAt, 64, new Date().toISOString()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const savedSnap = await getDoc(ref);
  return mapClientDoc(savedSnap.id, savedSnap.data() || {});
}

export async function deleteClientApi(companyId: string, clientId: string): Promise<void> {
  requireFirebaseUser();
  const path = `companies/${companyId}/clients/${clientId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'clients', clientId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Couriers ---

export async function createCourierApi(
  companyId: string,
  data: Omit<Courier, 'id'>
): Promise<Courier> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const planDef = getPlanDefinition(company.plan);

  const [existingCouriers, settingsSnap] = await Promise.all([
    listSubcollectionDocs(companyId, 'couriers'),
    (async () => {
      try {
        return await getDoc(doc(db, 'companies', companyId, 'settings', 'main'));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `companies/${companyId}/settings/main`);
      }
    })(),
  ]);

  const settings = mapSettingsDoc(settingsSnap.exists() ? settingsSnap.data() : undefined);
  const currentEmployees = (settings.managers?.length || 0) + existingCouriers.length;
  if (currentEmployees >= planDef.maxEmployees) {
    throw new Error(
      `На тарифе «${planDef.name}» можно добавить до ${planDef.maxEmployees} сотрудников (менеджеры и исполнители суммарно). Перейдите на более высокий тариф.`
    );
  }

  const courierId = sanitizeId(`cr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, 'cr');
  const path = `companies/${companyId}/couriers/${courierId}`;
  const payload = stripUndefined({
    id: courierId,
    ownerId: company.ownerId,
    companyId,
    name: clampStr(data.name, 120, 'Исполнитель'),
    phone: clampStr(data.phone || '—', 40, '—'),
    vehicle: data.vehicle !== undefined ? clampStr(data.vehicle, 120) : undefined,
    active: data.active !== false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'companies', companyId, 'couriers', courierId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: courierId,
    companyId,
    name: String(payload.name),
    phone: String(payload.phone),
    vehicle: typeof payload.vehicle === 'string' ? payload.vehicle : '',
    active: Boolean(payload.active),
  };
}

export async function deleteCourierApi(companyId: string, courierId: string): Promise<void> {
  requireFirebaseUser();
  const path = `companies/${companyId}/couriers/${courierId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'couriers', courierId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Expenses ---

export async function addExpenseApi(
  companyId: string,
  exp: Omit<ExpenseRecord, 'id'>
): Promise<ExpenseRecord> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const expId = sanitizeId(`exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, 'exp');
  const path = `companies/${companyId}/expenses/${expId}`;

  const payload = stripUndefined({
    id: expId,
    ownerId: company.ownerId,
    companyId,
    orderId: exp.orderId ? clampStr(exp.orderId, 128) : undefined,
    date: clampStr(exp.date, 20, getTodayIso()),
    category: clampStr(exp.category, 64, 'other'),
    description: clampStr(exp.description, 300, 'Расход'),
    amount: clampNum(exp.amount, 0, 100000000, 0),
    paidBy: exp.paidBy ? clampStr(exp.paidBy, 120) : undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'companies', companyId, 'expenses', expId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: expId,
    companyId,
    orderId: typeof payload.orderId === 'string' ? payload.orderId : undefined,
    date: String(payload.date),
    category: String(payload.category),
    description: String(payload.description),
    amount: Number(payload.amount),
    paidBy: typeof payload.paidBy === 'string' ? payload.paidBy : undefined,
  };
}

export async function deleteExpenseApi(companyId: string, expenseId: string): Promise<void> {
  requireFirebaseUser();
  const path = `companies/${companyId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Settings & Logs ---

export async function saveSettingsApi(
  companyId: string,
  settings: AppSettings
): Promise<AppSettings> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const planDef = getPlanDefinition(company.plan);

  const nextManagers = Array.isArray(settings.managers) ? settings.managers.slice(0, 100) : [];
  const existingCouriers = await listSubcollectionDocs(companyId, 'couriers');
  const totalEmployees = nextManagers.length + existingCouriers.length;
  if (totalEmployees > planDef.maxEmployees) {
    throw new Error(
      `На тарифе «${planDef.name}» можно добавить до ${planDef.maxEmployees} сотрудников (менеджеры и исполнители суммарно). Перейдите на более высокий тариф.`
    );
  }

  const sanitizedTelegram = {
    botToken: clampStr(settings.telegram?.botToken, 200),
    chatId: clampStr(settings.telegram?.chatId, 100),
    enabled: planDef.allowTelegramAndIntegrations ? Boolean(settings.telegram?.enabled) : false,
    notifyOnNewOrder: settings.telegram?.notifyOnNewOrder !== false,
    notifyOnPaymentChange: settings.telegram?.notifyOnPaymentChange !== false,
    notifyDailyDigest: Boolean(settings.telegram?.notifyDailyDigest),
  };

  const sanitizedCrms = (Array.isArray(settings.crms) ? settings.crms : [])
    .slice(0, 20)
    .map((crm) =>
      deepStripUndefined({
        ...crm,
        enabled: planDef.allowTelegramAndIntegrations ? Boolean(crm.enabled) : false,
      })
    );

  const mutable = stripUndefined({
    telegram: sanitizedTelegram,
    crms: sanitizedCrms,
    paymentSyncProvider:
      settings.paymentSyncProvider === 'yookassa' ||
      settings.paymentSyncProvider === 'tinkoff' ||
      settings.paymentSyncProvider === 'sber' ||
      settings.paymentSyncProvider === 'manual_crm'
        ? settings.paymentSyncProvider
        : 'manual_crm',
    paymentSyncAuto: planDef.allowTelegramAndIntegrations
      ? Boolean(settings.paymentSyncAuto)
      : false,
    lastGlobalPaymentSyncAt: settings.lastGlobalPaymentSyncAt
      ? clampStr(settings.lastGlobalPaymentSyncAt, 64)
      : undefined,
    managers: nextManagers.map((m) => deepStripUndefined(m)),
    dictionaries: settings.dictionaries ? deepStripUndefined(settings.dictionaries) : undefined,
  });

  const ref = doc(db, 'companies', companyId, 'settings', 'main');
  const path = `companies/${companyId}/settings/main`;

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    try {
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ownerId: company.ownerId,
        companyId,
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const savedSnap = await getDoc(ref);
  return mapSettingsDoc(savedSnap.exists() ? savedSnap.data() : undefined);
}

export async function addSyncLogApi(
  companyId: string,
  entry: Omit<SyncLogEntry, 'id' | 'timestamp'>
): Promise<SyncLogEntry> {
  requireFirebaseUser();
  const company = await getCompanyOrThrow(companyId);
  const logId = sanitizeId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, 'log');
  const timestamp = new Date().toISOString();
  const path = `companies/${companyId}/syncLogs/${logId}`;

  const payload = stripUndefined({
    id: logId,
    ownerId: company.ownerId,
    companyId,
    timestamp,
    channel: entry.channel,
    direction: entry.direction,
    status: entry.status,
    message: clampStr(entry.message, 1000, 'Событие'),
    orderId: entry.orderId ? clampStr(entry.orderId, 128) : undefined,
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'companies', companyId, 'syncLogs', logId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: logId,
    timestamp,
    channel: entry.channel,
    direction: entry.direction,
    status: entry.status,
    message: String(payload.message),
    orderId: typeof payload.orderId === 'string' ? payload.orderId : undefined,
  };
}

// --- Telegram (direct client request, gated by tariff) ---

export async function sendTelegramApi(
  botToken: string,
  chatId: string,
  message: string,
  companyId?: string
): Promise<{ ok?: boolean; error?: string; simulated?: boolean; message?: string }> {
  if (companyId) {
    const company = await getCompanyOrThrow(companyId);
    if (!getPlanDefinition(company.plan).allowTelegramAndIntegrations) {
      return {
        ok: false,
        error:
          'Telegram-уведомления и интеграции недоступны на тарифе «Старт». Перейдите на тариф «Бизнес» или «Профи».',
      };
    }
  }

  const cleanToken = (botToken || '').trim();
  const cleanChatId = (chatId || '').trim();
  if (!cleanToken || !cleanChatId) {
    return {
      ok: false,
      simulated: true,
      error: 'Укажите Bot Token и Chat ID для отправки сообщений в Telegram.',
    };
  }

  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cleanChatId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      }
    );
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
    };
    if (!resp.ok || !json.ok) {
      return {
        ok: false,
        error: json.description || `Ошибка Telegram API (${resp.status})`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Сетевая ошибка при обращении к Telegram API',
    };
  }
}
