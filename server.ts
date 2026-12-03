import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import type {
  AdminCompanySummary,
  AdminPlatformStats,
  AdminUserSummary,
  AppSettings,
  AuthUser,
  BillingCycle,
  Client,
  Company,
  CompanyDatabaseState,
  CompanyIndustry,
  Courier,
  ExpenseRecord,
  Order,
  PlanId,
  PlatformRole,
  Product,
  SubscriptionStatus,
  SyncLogEntry,
} from './src/types.ts';
import { getPlanDefinition, getPlanMonthlyFee } from './src/data/plans.ts';
import {
  computeOrderMetrics,
  normalizeOrderForUi,
  normalizePhone,
  resolveCompanyDictionaries,
} from './src/utils/calculations.ts';

dotenv.config();

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' || arg === '-p') {
      const next = Number(args[i + 1]);
      if (Number.isFinite(next) && next > 0) return next;
    } else if (arg.startsWith('--port=')) {
      const val = Number(arg.slice('--port='.length));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  const envPort = Number(process.env.PORT);
  if (process.env.NODE_ENV === 'production') {
    return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
  }
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
    return envPort;
  }
  return 3000;
}

function resolveServerHost(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--host') {
      const next = args[i + 1];
      if (next && !next.startsWith('-')) return next;
    } else if (arg.startsWith('--host=')) {
      const val = arg.slice('--host='.length).trim();
      if (val) return val;
    }
  }
  return '0.0.0.0';
}

const PORT = resolveServerPort();
const HOST = resolveServerHost();
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'bisflow-db.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface StoredUser extends AuthUser {
  passwordSalt: string;
  passwordHash: string;
}

interface PasswordResetRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  used: boolean;
  createdAt: string;
}

interface PlatformDatabase {
  users: StoredUser[];
  companies: Company[];
  companyData: Record<string, CompanyDatabaseState>;
  passwordResets?: PasswordResetRecord[];
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  telegram: {
    enabled: false,
    botToken: '',
    chatId: '',
    notifyOnNewOrder: true,
    notifyOnPaymentChange: true,
    notifyDailyDigest: false,
  },
  crms: [
    {
      id: 'amocrm',
      name: 'amoCRM',
      enabled: false,
      domainOrWebhookUrl: '',
      apiKey: '',
      syncPayments: true,
      syncOrders: true,
      statusMap: {
        new: 'Новый лид',
        confirmed: 'Подтверждён',
        in_progress: 'В работе',
        shipped: 'В доставке',
        completed: 'Успешно реализовано',
        cancelled: 'Отменён',
      },
    },
    {
      id: 'bitrix24',
      name: 'Битрикс24',
      enabled: false,
      domainOrWebhookUrl: '',
      apiKey: '',
      syncPayments: true,
      syncOrders: true,
      statusMap: {
        new: 'NEW',
        confirmed: 'PREPAYMENT_INVOICE',
        in_progress: 'EXECUTING',
        shipped: 'FINAL_INVOICE',
        completed: 'WON',
        cancelled: 'LOSE',
      },
    },
    {
      id: 'retailcrm',
      name: 'RetailCRM',
      enabled: false,
      domainOrWebhookUrl: '',
      apiKey: '',
      syncPayments: true,
      syncOrders: true,
      statusMap: {
        new: 'new',
        confirmed: 'confirmed',
        in_progress: 'assembling',
        shipped: 'delivering',
        completed: 'complete',
        cancelled: 'cancel-other',
      },
    },
  ],
  paymentSyncProvider: 'yookassa',
  paymentSyncAuto: true,
  managers: [],
};

const VALID_INDUSTRIES: CompanyIndustry[] = [
  'retail',
  'ecommerce',
  'production',
  'services',
  'wholesale',
  'other',
];
const VALID_PLANS: PlanId[] = ['start', 'business', 'pro'];
const VALID_BILLING: BillingCycle[] = ['monthly', 'yearly'];
const VALID_SUB_STATUSES: SubscriptionStatus[] = ['active', 'trial', 'past_due', 'suspended'];

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(buf: Buffer | string): string {
  const raw = typeof buf === 'string' ? Buffer.from(buf, 'utf-8') : buf;
  return raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function createSessionToken(user: StoredUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      login: user.login,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    })
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(sig)}`;
}

function verifySessionToken(token: string): { sub: string; role: PlatformRole } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`${header}.${payload}`)
      .digest();
    const providedSig = base64UrlDecode(signature);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(base64UrlDecode(payload).toString('utf-8')) as {
      sub?: string;
      role?: PlatformRole;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== 'number') return null;
    if (decoded.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      sub: decoded.sub,
      role: decoded.role === 'platform_admin' ? 'platform_admin' : 'user',
    };
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function resolveAppBaseUrl(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendPasswordResetEmail(
  toEmail: string,
  userName: string,
  resetUrl: string
): Promise<{ delivered: boolean; mode: 'resend' | 'smtp' | 'preview'; error?: string }> {
  const mailFrom = (process.env.MAIL_FROM || '').trim() || 'BisFlow <no-reply@bisflow.ru>';
  const subject = 'Восстановление пароля в BisFlow';
  const textBody = [
    `Здравствуйте, ${userName}!`,
    '',
    'Вы запросили восстановление пароля для вашего аккаунта в BisFlow.',
    'Перейдите по ссылке ниже, чтобы задать новый пароль (ссылка действует 30 минут):',
    resetUrl,
    '',
    'Если вы не запрашивали смену пароля, просто проигнорируйте это письмо.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; max-width: 520px; line-height: 1.55;">
      <h2 style="margin: 0 0 12px; font-size: 18px;">Восстановление пароля в BisFlow</h2>
      <p style="margin: 0 0 12px; font-size: 14px;">Здравствуйте, ${escapeHtml(userName)}!</p>
      <p style="margin: 0 0 18px; font-size: 14px;">Нажмите кнопку ниже, чтобы задать новый пароль для вашей учётной записи. Ссылка действует 30 минут и используется один раз.</p>
      <p style="margin: 0 0 18px;">
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; padding: 10px 18px; background: #0f172a; color: #ffffff; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 600;">Сменить пароль</a>
      </p>
      <p style="margin: 0 0 8px; font-size: 12px; color: #64748b;">Если кнопка не открывается, скопируйте ссылку в браузер:</p>
      <p style="margin: 0 0 18px; font-size: 12px; word-break: break-all; color: #334155;">${escapeHtml(resetUrl)}</p>
      <p style="margin: 0; font-size: 12px; color: #94a3b8;">Если вы не запрашивали восстановление пароля, просто проигнорируйте это письмо.</p>
    </div>
  `.trim();

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: mailFrom,
          to: [toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (!resp.ok) {
        const bodyText = await resp.text().catch(() => '');
        console.error('Resend email error:', resp.status, bodyText);
        return { delivered: false, mode: 'resend', error: 'Ошибка почтового сервиса Resend' };
      }
      return { delivered: true, mode: 'resend' };
    } catch (err) {
      console.error('Resend fetch failed:', err);
      return { delivered: false, mode: 'resend', error: 'Не удалось связаться с сервисом отправки писем' };
    }
  }

  const smtpHost = (process.env.SMTP_HOST || '').trim();
  if (smtpHost) {
    try {
      const smtpPort = Number(process.env.SMTP_PORT) || 587;
      const smtpUser = (process.env.SMTP_USER || '').trim();
      const smtpPass = (process.env.SMTP_PASS || '').trim();
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: smtpUser ? { user: smtpUser, pass: smtpPass } : undefined,
      });
      await transporter.sendMail({
        from: mailFrom,
        to: toEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      return { delivered: true, mode: 'smtp' };
    } catch (err) {
      console.error('SMTP email send failed:', err);
      return { delivered: false, mode: 'smtp', error: 'Не удалось отправить письмо через SMTP' };
    }
  }

  console.info(`[BisFlow Password Reset Preview] ${toEmail} -> ${resetUrl}`);
  return { delivered: false, mode: 'preview' };
}

function offsetDateIso(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getStarterProductsForIndustry(industry: CompanyIndustry): Product[] {
  const now = new Date().toISOString();
  const base = (
    idx: number,
    sku: string,
    name: string,
    category: string,
    unit: string,
    price: number,
    costPrice: number,
    trackStock: boolean,
    stock: number,
    description: string
  ): Product => ({
    id: `prd-${Date.now()}-${idx}`,
    sku,
    name,
    category,
    unit,
    price,
    costPrice,
    trackStock,
    stock,
    description,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  switch (industry) {
    case 'production':
      return [
        base(
          1,
          'PRD-001',
          'Изделие по индивидуальным размерам',
          'Основное производство',
          'шт',
          8900,
          4100,
          false,
          0,
          'Изготовление под заказ за 5–7 рабочих дней'
        ),
        base(
          2,
          'PRD-002',
          'Защитное покрытие и полировка',
          'Дополнительные опции',
          'усл',
          1900,
          500,
          false,
          0,
          'Финишная обработка и защитное масло'
        ),
        base(
          3,
          'PRD-003',
          'Доставка и монтаж на объекте',
          'Логистика и монтаж',
          'усл',
          2500,
          1200,
          false,
          0,
          'Доставка по городу и установка'
        ),
      ];
    case 'services':
      return [
        base(
          1,
          'SRV-001',
          'Базовый пакет работ с выездом',
          'Основные услуги',
          'усл',
          4900,
          1700,
          false,
          0,
          'Диагностика, выполнение работ и отчёт'
        ),
        base(
          2,
          'SRV-002',
          'Дополнительный час специалиста',
          'Основные услуги',
          'час',
          2200,
          900,
          false,
          0,
          'Почасовая тарификация'
        ),
        base(
          3,
          'SRV-003',
          'Комплект расходных материалов',
          'Материалы',
          'компл',
          1450,
          650,
          true,
          24,
          'Стандартный набор расходников'
        ),
      ];
    case 'wholesale':
      return [
        base(
          1,
          'OPT-101',
          'Короб мелкий опт (10 ед.)',
          'Оптовые партии',
          'уп',
          12500,
          8200,
          true,
          42,
          'Транспортная упаковка 10 единиц'
        ),
        base(
          2,
          'OPT-102',
          'Паллетная отгрузка (средний опт)',
          'Оптовые партии',
          'компл',
          68000,
          49000,
          true,
          10,
          'Сопроводительные документы и отгрузка со склада'
        ),
        base(
          3,
          'OPT-103',
          'Маркировка и предпродажная подготовка',
          'Складские услуги',
          'усл',
          3200,
          1100,
          false,
          0,
          'Стикеровка и упаковка по ТЗ клиента'
        ),
      ];
    default:
      return [
        base(
          1,
          'SKU-101',
          'Подарочный набор «Классика»',
          'Готовые наборы',
          'шт',
          3490,
          1650,
          true,
          18,
          'Флагманская позиция в фирменной коробке'
        ),
        base(
          2,
          'SKU-102',
          'Керамическая кружка ручной работы',
          'Товары для дома',
          'шт',
          1690,
          720,
          true,
          32,
          'Объём 320 мл, матовая глазурь'
        ),
        base(
          3,
          'SKU-103',
          'Курьерская доставка до двери',
          'Доставка',
          'усл',
          490,
          300,
          false,
          0,
          'Доставка в выбранный интервал'
        ),
      ];
  }
}

function createInitialSeedDatabase(): PlatformDatabase {
  const nowIso = new Date().toISOString();
  const adminPassword = (process.env.ADMIN_PASSWORD || '').trim() || '111111';
  const adminCreds = hashPassword(adminPassword);
  const demoCreds = hashPassword('demo123');
  const floraCreds = hashPassword('flora123');
  const veloCreds = hashPassword('velo123');

  const adminUser: StoredUser = {
    id: 'usr-admin',
    login: 'ADMIN',
    name: 'Владелец платформы',
    email: 'admin@bisflow.ru',
    role: 'platform_admin',
    active: true,
    createdAt: offsetDateIso(-90) + 'T09:00:00.000Z',
    passwordSalt: adminCreds.salt,
    passwordHash: adminCreds.hash,
  };

  const demoUser: StoredUser = {
    id: 'usr-demo',
    login: 'demo',
    name: 'Алексей Морозов',
    email: 'demo@nordcraft.ru',
    role: 'user',
    active: true,
    createdAt: offsetDateIso(-45) + 'T10:30:00.000Z',
    passwordSalt: demoCreds.salt,
    passwordHash: demoCreds.hash,
  };

  const floraUser: StoredUser = {
    id: 'usr-flora',
    login: 'studio_flora',
    name: 'Елена Соколова',
    email: 'elena@flora-decor.ru',
    role: 'user',
    active: true,
    createdAt: offsetDateIso(-30) + 'T12:15:00.000Z',
    passwordSalt: floraCreds.salt,
    passwordHash: floraCreds.hash,
  };

  const veloUser: StoredUser = {
    id: 'usr-velo',
    login: 'velosklad',
    name: 'Дмитрий Волков',
    email: 'dmitry@velosklad.ru',
    role: 'user',
    active: true,
    createdAt: offsetDateIso(-10) + 'T14:00:00.000Z',
    passwordSalt: veloCreds.salt,
    passwordHash: veloCreds.hash,
  };

  const demoCompany: Company = {
    id: 'comp-nordcraft',
    ownerId: demoUser.id,
    ownerLogin: demoUser.login,
    ownerName: demoUser.name,
    ownerEmail: demoUser.email,
    name: 'НордКрафт — Мастерская и шоурум',
    industry: 'production',
    plan: 'business',
    billingCycle: 'monthly',
    subscriptionStatus: 'active',
    subscriptionEndsAt: offsetDateIso(26),
    phone: '+7 (495) 842-19-30',
    email: 'orders@nordcraft.ru',
    address: 'г. Москва, ул. Складочная, д. 1, стр. 18',
    taxId: 'ИНН 7724918234',
    orderPrefix: 'NC',
    createdAt: offsetDateIso(-45) + 'T10:35:00.000Z',
    updatedAt: nowIso,
  };

  const floraCompany: Company = {
    id: 'comp-flora',
    ownerId: floraUser.id,
    ownerLogin: floraUser.login,
    ownerName: floraUser.name,
    ownerEmail: floraUser.email,
    name: 'ФлораДекор Опт',
    industry: 'wholesale',
    plan: 'pro',
    billingCycle: 'yearly',
    subscriptionStatus: 'active',
    subscriptionEndsAt: offsetDateIso(310),
    phone: '+7 (812) 604-88-11',
    email: 'b2b@flora-decor.ru',
    address: 'г. Санкт-Петербург, наб. Обводного канала, д. 134',
    taxId: 'ИНН 7810345612',
    orderPrefix: 'FD',
    createdAt: offsetDateIso(-30) + 'T12:20:00.000Z',
    updatedAt: nowIso,
  };

  const veloCompany: Company = {
    id: 'comp-velo',
    ownerId: veloUser.id,
    ownerLogin: veloUser.login,
    ownerName: veloUser.name,
    ownerEmail: veloUser.email,
    name: 'ВелоСклад Сервис',
    industry: 'services',
    plan: 'start',
    billingCycle: 'monthly',
    subscriptionStatus: 'trial',
    subscriptionEndsAt: offsetDateIso(11),
    phone: '+7 (343) 290-45-12',
    email: 'service@velosklad.ru',
    address: 'г. Екатеринбург, ул. Малышева, д. 71',
    taxId: 'ИНН 6671098123',
    orderPrefix: 'VS',
    createdAt: offsetDateIso(-10) + 'T14:05:00.000Z',
    updatedAt: nowIso,
  };

  const demoProducts: Product[] = [
    {
      id: 'prd-nc-1',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-OAK-120',
      name: 'Настенная полка из массива дуба 120 см',
      category: 'Мебель из дерева',
      unit: 'шт',
      price: 9400,
      costPrice: 4200,
      stock: 9,
      trackStock: true,
      description: 'Скрытый крепёж, покрытие натуральным маслом Osmo',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-2',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-TBL-01',
      name: 'Журнальный столик «Фьорд» (дуб / металл)',
      category: 'Мебель из дерева',
      unit: 'шт',
      price: 24500,
      costPrice: 11800,
      stock: 3,
      trackStock: true,
      description: 'Диаметр 70 см, порошковая окраска подстолья',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-3',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-CER-04',
      name: 'Набор керамических кружек (4 шт., графит)',
      category: 'Керамика и декор',
      unit: 'компл',
      price: 4800,
      costPrice: 2100,
      stock: 16,
      trackStock: true,
      description: 'Ручная формовка, подходит для посудомоечной машины',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-4',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-GIFT-01',
      name: 'Подарочный бокс «Сканди Дом»',
      category: 'Подарочные наборы',
      unit: 'шт',
      price: 6200,
      costPrice: 2850,
      stock: 12,
      trackStock: true,
      description: 'Дубовый поднос, 2 кружки, ароматическая свеча 200 мл',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-5',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-TRAY-40',
      name: 'Сервировочный поднос из ясеня 40×25 см',
      category: 'Керамика и декор',
      unit: 'шт',
      price: 2900,
      costPrice: 1150,
      stock: 22,
      trackStock: true,
      description: 'Влагостойкая пропитка, ручная шлифовка',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-6',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-SRV-ENG',
      name: 'Индивидуальная лазерная гравировка логотипа',
      category: 'Услуги мастерской',
      unit: 'усл',
      price: 1500,
      costPrice: 350,
      stock: 0,
      trackStock: false,
      description: 'Нанесение логотипа или именной надписи',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-7',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-DEL-MSK',
      name: 'Курьерская доставка и подъём',
      category: 'Доставка и монтаж',
      unit: 'усл',
      price: 1200,
      costPrice: 700,
      stock: 0,
      trackStock: false,
      description: 'Доставка в пределах МКАД в 3-часовой интервал',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prd-nc-8',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      sku: 'NC-MNT-01',
      name: 'Монтаж настенных полок на объекте',
      category: 'Доставка и монтаж',
      unit: 'усл',
      price: 2800,
      costPrice: 1400,
      stock: 0,
      trackStock: false,
      description: 'Выезд мастера с инструментом и крепежом',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const demoClients: Client[] = [
    {
      id: 'cl-nc-1',
      companyId: demoCompany.id,
      name: 'Марина Кузнецова',
      type: 'company',
      company: 'Студия интерьеров «Линия»',
      phone: '+7 (916) 442-18-90',
      address: 'г. Москва, Пресненская наб., д. 8, офис 412',
      email: 'marina@linia-design.ru',
      telegram: '@marina_linia',
      notes: 'Постоянный дизайнер, заказывает мебель для проектов',
      createdAt: offsetDateIso(-35) + 'T11:00:00.000Z',
    },
    {
      id: 'cl-nc-2',
      companyId: demoCompany.id,
      name: 'Сергей Белов',
      type: 'individual',
      company: '',
      phone: '+7 (926) 711-04-55',
      address: 'г. Москва, ул. Профсоюзная, д. 45, кв. 88',
      email: 's.belov@mail.ru',
      notes: 'Предпочитает доставку после 18:00',
      createdAt: offsetDateIso(-22) + 'T15:20:00.000Z',
    },
    {
      id: 'cl-nc-3',
      companyId: demoCompany.id,
      name: 'Ольга Тимофеева',
      type: 'wholesale',
      company: 'ООО «АртПодарок»',
      phone: '+7 (903) 519-77-21',
      address: 'г. Москва, 2-й Кожуховский проезд, д. 29',
      email: 'zakupki@artpodarok.ru',
      notes: 'Корпоративные наборы с гравировкой, оплата по безналу',
      createdAt: offsetDateIso(-18) + 'T09:40:00.000Z',
    },
    {
      id: 'cl-nc-4',
      companyId: demoCompany.id,
      name: 'Анна Громова',
      type: 'individual',
      company: '',
      phone: '+7 (985) 204-66-19',
      address: 'г. Химки, ул. Молодёжная, д. 14, кв. 51',
      email: 'gromova.anna@yandex.ru',
      createdAt: offsetDateIso(-8) + 'T17:10:00.000Z',
    },
  ];

  const demoCouriers: Courier[] = [
    {
      id: 'cour-nc-1',
      companyId: demoCompany.id,
      name: 'Игорь Савин',
      phone: '+7 (915) 301-22-14',
      vehicle: 'Citroen Berlingo · А412КМ799',
      active: true,
    },
    {
      id: 'cour-nc-2',
      companyId: demoCompany.id,
      name: 'Максим Орлов (монтаж)',
      phone: '+7 (925) 644-89-02',
      vehicle: 'Lada Largus · В891ОР797',
      active: true,
    },
  ];

  const demoOrders: Order[] = [
    normalizeOrderForUi({
      id: 'ord-nc-1001',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      orderNumber: 'NC-1001',
      clientId: 'cl-nc-1',
      clientName: 'Студия интерьеров «Линия»',
      contactName: 'Марина Кузнецова',
      contactPhone: '+7 (916) 442-18-90',
      address: 'г. Москва, Пресненская наб., д. 8, офис 412',
      dueDate: offsetDateIso(-4),
      dueTime: '14:00',
      source: 'b2b',
      deliveryFee: 1200,
      discountPercent: 5,
      courierId: 'cour-nc-2',
      courierName: 'Максим Орлов (монтаж)',
      courierPhone: '+7 (925) 644-89-02',
      managerId: 'mgr-nc-1',
      managerName: 'Алексей Морозов',
      status: 'completed',
      paymentStatus: 'paid',
      paidAmount: 45415,
      paymentHistory: [
        {
          id: 'pay-1',
          amount: 45415,
          method: 'bank_transfer',
          date: offsetDateIso(-6),
          note: 'Оплата по счёту №104',
        },
      ],
      items: [
        {
          productId: 'prd-nc-2',
          sku: 'NC-TBL-01',
          name: 'Журнальный столик «Фьорд» (дуб / металл)',
          category: 'Мебель из дерева',
          unit: 'шт',
          price: 24500,
          costPrice: 11800,
          quantity: 1,
        },
        {
          productId: 'prd-nc-1',
          sku: 'NC-OAK-120',
          name: 'Настенная полка из массива дуба 120 см',
          category: 'Мебель из дерева',
          unit: 'шт',
          price: 9400,
          costPrice: 4200,
          quantity: 2,
        },
        {
          productId: 'prd-nc-8',
          sku: 'NC-MNT-01',
          name: 'Монтаж настенных полок на объекте',
          category: 'Доставка и монтаж',
          unit: 'усл',
          price: 2800,
          costPrice: 1400,
          quantity: 1,
        },
      ],
      notes: 'Доставить к 14:00, пропуск на машину заказан.',
      internalNotes: 'Проверить оттенок масла — натуральный дуб.',
      createdAt: offsetDateIso(-9) + 'T11:20:00.000Z',
      updatedAt: offsetDateIso(-4) + 'T16:10:00.000Z',
    }),
    normalizeOrderForUi({
      id: 'ord-nc-1002',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      orderNumber: 'NC-1002',
      clientId: 'cl-nc-3',
      clientName: 'ООО «АртПодарок»',
      contactName: 'Ольга Тимофеева',
      contactPhone: '+7 (903) 519-77-21',
      address: 'г. Москва, 2-й Кожуховский проезд, д. 29',
      dueDate: offsetDateIso(0),
      dueTime: '12:00',
      source: 'b2b',
      deliveryFee: 0,
      discountPercent: 10,
      courierId: 'cour-nc-1',
      courierName: 'Игорь Савин',
      courierPhone: '+7 (915) 301-22-14',
      managerId: 'mgr-nc-1',
      managerName: 'Алексей Морозов',
      status: 'in_progress',
      paymentStatus: 'prepaid_50',
      paidAmount: 35000,
      paymentHistory: [
        {
          id: 'pay-2',
          amount: 35000,
          method: 'bank_transfer',
          date: offsetDateIso(-3),
          note: 'Аванс 50% по договору',
        },
      ],
      items: [
        {
          productId: 'prd-nc-4',
          sku: 'NC-GIFT-01',
          name: 'Подарочный бокс «Сканди Дом»',
          category: 'Подарочные наборы',
          unit: 'шт',
          price: 6200,
          costPrice: 2850,
          quantity: 10,
        },
        {
          productId: 'prd-nc-6',
          sku: 'NC-SRV-ENG',
          name: 'Индивидуальная лазерная гравировка логотипа',
          category: 'Услуги мастерской',
          unit: 'усл',
          price: 1500,
          costPrice: 350,
          quantity: 10,
        },
      ],
      notes: 'Гравировка логотипа заказчика на крышке каждого подноса.',
      internalNotes: 'Макет логотипа утверждён 28 числа, упаковать в крафт-короб.',
      createdAt: offsetDateIso(-5) + 'T09:15:00.000Z',
      updatedAt: nowIso,
    }),
    normalizeOrderForUi({
      id: 'ord-nc-1003',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      orderNumber: 'NC-1003',
      clientId: 'cl-nc-2',
      clientName: 'Сергей Белов',
      contactName: 'Сергей Белов',
      contactPhone: '+7 (926) 711-04-55',
      address: 'г. Москва, ул. Профсоюзная, д. 45, кв. 88',
      dueDate: offsetDateIso(1),
      dueTime: '19:00',
      source: 'website',
      externalOrderId: 'SITE-884',
      deliveryFee: 1200,
      courierId: 'cour-nc-1',
      courierName: 'Игорь Савин',
      courierPhone: '+7 (915) 301-22-14',
      managerId: 'mgr-nc-2',
      managerName: 'Ксения Ларина',
      status: 'confirmed',
      paymentStatus: 'paid',
      paidAmount: 15400,
      paymentHistory: [
        {
          id: 'pay-3',
          amount: 15400,
          method: 'online',
          date: offsetDateIso(-1),
          note: 'Онлайн-оплата на сайте',
        },
      ],
      items: [
        {
          productId: 'prd-nc-1',
          sku: 'NC-OAK-120',
          name: 'Настенная полка из массива дуба 120 см',
          category: 'Мебель из дерева',
          unit: 'шт',
          price: 9400,
          costPrice: 4200,
          quantity: 1,
        },
        {
          productId: 'prd-nc-3',
          sku: 'NC-CER-04',
          name: 'Набор керамических кружек (4 шт., графит)',
          category: 'Керамика и декор',
          unit: 'компл',
          price: 4800,
          costPrice: 2100,
          quantity: 1,
        },
      ],
      notes: 'Позвонить за 30 минут до доставки.',
      createdAt: offsetDateIso(-1) + 'T13:45:00.000Z',
      updatedAt: nowIso,
    }),
    normalizeOrderForUi({
      id: 'ord-nc-1004',
      companyId: demoCompany.id,
      ownerId: demoUser.id,
      orderNumber: 'NC-1004',
      clientId: 'cl-nc-4',
      clientName: 'Анна Громова',
      contactName: 'Анна Громова',
      contactPhone: '+7 (985) 204-66-19',
      address: 'г. Химки, ул. Молодёжная, д. 14, кв. 51',
      dueDate: offsetDateIso(2),
      dueTime: '15:30',
      source: 'instagram_tg',
      deliveryFee: 1200,
      managerId: 'mgr-nc-2',
      managerName: 'Ксения Ларина',
      status: 'new',
      paymentStatus: 'unpaid',
      paidAmount: 0,
      paymentHistory: [],
      items: [
        {
          productId: 'prd-nc-4',
          sku: 'NC-GIFT-01',
          name: 'Подарочный бокс «Сканди Дом»',
          category: 'Подарочные наборы',
          unit: 'шт',
          price: 6200,
          costPrice: 2850,
          quantity: 1,
        },
        {
          productId: 'prd-nc-5',
          sku: 'NC-TRAY-40',
          name: 'Сервировочный поднос из ясеня 40×25 см',
          category: 'Керамика и декор',
          unit: 'шт',
          price: 2900,
          costPrice: 1150,
          quantity: 2,
        },
      ],
      notes: 'Добавить поздравительную открытку.',
      createdAt: nowIso,
      updatedAt: nowIso,
    }),
  ];

  const demoExpenses: ExpenseRecord[] = [
    {
      id: 'exp-nc-1',
      companyId: demoCompany.id,
      orderId: 'ord-nc-1001',
      category: 'logistics',
      description: 'Выезд и монтаж полок (заказ NC-1001)',
      amount: 2100,
      date: offsetDateIso(-4),
    },
    {
      id: 'exp-nc-2',
      companyId: demoCompany.id,
      orderId: 'ord-nc-1002',
      category: 'packaging',
      description: 'Подарочные коробки и наполнитель (10 шт.)',
      amount: 3400,
      date: offsetDateIso(-1),
    },
    {
      id: 'exp-nc-3',
      companyId: demoCompany.id,
      category: 'rent',
      description: 'Аренда мастерской и шоурума',
      amount: 28000,
      date: offsetDateIso(-7),
    },
    {
      id: 'exp-nc-4',
      companyId: demoCompany.id,
      category: 'marketing',
      description: 'Таргетированная реклама и Telegram-посевы',
      amount: 12500,
      date: offsetDateIso(-3),
    },
  ];

  const floraOrders: Order[] = [
    normalizeOrderForUi({
      id: 'ord-fd-201',
      companyId: floraCompany.id,
      ownerId: floraUser.id,
      orderNumber: 'FD-201',
      clientId: 'cl-fd-1',
      clientName: 'Сеть кофеен «Зерно»',
      contactName: 'Павел Игнатов',
      contactPhone: '+7 (921) 500-12-90',
      address: 'г. Санкт-Петербург, Невский пр., д. 54',
      dueDate: offsetDateIso(-2),
      dueTime: '10:00',
      source: 'b2b',
      status: 'completed',
      paymentStatus: 'paid',
      paidAmount: 136000,
      paymentHistory: [
        { id: 'pay-fd-1', amount: 136000, method: 'bank_transfer', date: offsetDateIso(-3) },
      ],
      items: [
        {
          productId: 'prd-fd-1',
          sku: 'FD-PAL-01',
          name: 'Паллетная поставка кашпо и декора',
          category: 'Оптовые партии',
          unit: 'компл',
          price: 68000,
          costPrice: 44000,
          quantity: 2,
        },
      ],
      createdAt: offsetDateIso(-6) + 'T10:00:00.000Z',
      updatedAt: offsetDateIso(-2) + 'T12:00:00.000Z',
    }),
    normalizeOrderForUi({
      id: 'ord-fd-202',
      companyId: floraCompany.id,
      ownerId: floraUser.id,
      orderNumber: 'FD-202',
      clientId: 'cl-fd-2',
      clientName: 'Бутик «Ботаника»',
      contactName: 'Виктория Мельник',
      contactPhone: '+7 (911) 809-33-41',
      address: 'г. Санкт-Петербург, ул. Рубинштейна, д. 22',
      dueDate: offsetDateIso(1),
      dueTime: '11:30',
      source: 'b2b',
      status: 'confirmed',
      paymentStatus: 'invoiced',
      paidAmount: 0,
      paymentHistory: [],
      items: [
        {
          productId: 'prd-fd-2',
          sku: 'FD-BOX-10',
          name: 'Короб сухоцветов премиум (10 ед.)',
          category: 'Оптовые партии',
          unit: 'уп',
          price: 18500,
          costPrice: 11200,
          quantity: 4,
        },
      ],
      createdAt: offsetDateIso(-1) + 'T09:00:00.000Z',
      updatedAt: nowIso,
    }),
  ];

  const veloOrders: Order[] = [
    normalizeOrderForUi({
      id: 'ord-vs-101',
      companyId: veloCompany.id,
      ownerId: veloUser.id,
      orderNumber: 'VS-101',
      clientId: 'cl-vs-1',
      clientName: 'Андрей Карпов',
      contactName: 'Андрей Карпов',
      contactPhone: '+7 (912) 345-67-89',
      address: 'Самовывоз из мастерской',
      dueDate: offsetDateIso(0),
      dueTime: '17:00',
      source: 'direct',
      status: 'in_progress',
      paymentStatus: 'paid',
      paidAmount: 6350,
      paymentHistory: [{ id: 'pay-vs-1', amount: 6350, method: 'card', date: offsetDateIso(0) }],
      items: [
        {
          productId: 'prd-vs-1',
          sku: 'SRV-001',
          name: 'Полное сезонное ТО велосипеда',
          category: 'Основные услуги',
          unit: 'усл',
          price: 4900,
          costPrice: 1600,
          quantity: 1,
        },
        {
          productId: 'prd-vs-2',
          sku: 'SRV-003',
          name: 'Комплект расходников (тросы, колодки)',
          category: 'Материалы',
          unit: 'компл',
          price: 1450,
          costPrice: 650,
          quantity: 1,
        },
      ],
      createdAt: offsetDateIso(-1) + 'T11:00:00.000Z',
      updatedAt: nowIso,
    }),
  ];

  return {
    users: [adminUser, demoUser, floraUser, veloUser],
    companies: [demoCompany, floraCompany, veloCompany],
    companyData: {
      [demoCompany.id]: {
        products: demoProducts,
        orders: demoOrders,
        clients: demoClients,
        couriers: demoCouriers,
        expenses: demoExpenses,
        settings: {
          ...DEFAULT_APP_SETTINGS,
          managers: [
            {
              id: 'mgr-nc-1',
              name: 'Алексей Морозов',
              phone: '+7 (495) 842-19-30',
              email: 'demo@nordcraft.ru',
              active: true,
            },
            {
              id: 'mgr-nc-2',
              name: 'Ксения Ларина',
              phone: '+7 (916) 220-44-18',
              email: 'ksenia@nordcraft.ru',
              active: true,
            },
          ],
        },
        syncLogs: [
          {
            id: 'log-nc-1',
            timestamp: offsetDateIso(-1) + 'T13:46:00.000Z',
            channel: 'payment_sync',
            direction: 'inbound',
            status: 'success',
            message: 'Подтверждена онлайн-оплата 15 400 ₽ по заказу NC-1003',
            orderId: 'ord-nc-1003',
          },
        ],
      },
      [floraCompany.id]: {
        products: getStarterProductsForIndustry('wholesale').map((p, i) => ({
          ...p,
          id: `prd-fd-${i + 1}`,
          companyId: floraCompany.id,
          ownerId: floraUser.id,
        })),
        orders: floraOrders,
        clients: [
          {
            id: 'cl-fd-1',
            companyId: floraCompany.id,
            name: 'Павел Игнатов',
            type: 'wholesale',
            company: 'Сеть кофеен «Зерно»',
            phone: '+7 (921) 500-12-90',
            createdAt: offsetDateIso(-20) + 'T10:00:00.000Z',
          },
          {
            id: 'cl-fd-2',
            companyId: floraCompany.id,
            name: 'Виктория Мельник',
            type: 'company',
            company: 'Бутик «Ботаника»',
            phone: '+7 (911) 809-33-41',
            createdAt: offsetDateIso(-12) + 'T10:00:00.000Z',
          },
        ],
        couriers: [],
        expenses: [
          {
            id: 'exp-fd-1',
            companyId: floraCompany.id,
            category: 'logistics',
            description: 'Доставка паллет по СПб',
            amount: 8500,
            date: offsetDateIso(-2),
          },
        ],
        settings: {
          ...DEFAULT_APP_SETTINGS,
          managers: [
            { id: 'mgr-fd-1', name: 'Елена Соколова', email: floraUser.email, active: true },
          ],
        },
        syncLogs: [],
      },
      [veloCompany.id]: {
        products: getStarterProductsForIndustry('services').map((p, i) => ({
          ...p,
          id: `prd-vs-${i + 1}`,
          companyId: veloCompany.id,
          ownerId: veloUser.id,
        })),
        orders: veloOrders,
        clients: [
          {
            id: 'cl-vs-1',
            companyId: veloCompany.id,
            name: 'Андрей Карпов',
            type: 'individual',
            phone: '+7 (912) 345-67-89',
            createdAt: offsetDateIso(-5) + 'T10:00:00.000Z',
          },
        ],
        couriers: [],
        expenses: [],
        settings: {
          ...DEFAULT_APP_SETTINGS,
          managers: [
            { id: 'mgr-vs-1', name: 'Дмитрий Волков', email: veloUser.email, active: true },
          ],
        },
        syncLogs: [],
      },
    },
  };
}

let dbState: PlatformDatabase = loadDatabase();

function loadDatabase(): PlatformDatabase {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PlatformDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.companies)) {
        // If ADMIN_PASSWORD env var is explicitly configured, keep ADMIN synchronized
        const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
        if (envAdminPass) {
          const admin = parsed.users.find((u) => u.login.toLowerCase() === 'admin');
          if (admin && !verifyPassword(envAdminPass, admin.passwordSalt, admin.passwordHash)) {
            const next = hashPassword(envAdminPass);
            admin.passwordSalt = next.salt;
            admin.passwordHash = next.hash;
          }
        }
        if (!Array.isArray(parsed.passwordResets)) {
          parsed.passwordResets = [];
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read bisflow-db.json, re-seeding:', err);
  }
  const seeded = createInitialSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

function saveDatabase(nextDb: PlatformDatabase = dbState): void {
  const tmpFile = `${DB_FILE}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(nextDb, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

function getOrCreateCompanyState(companyId: string): CompanyDatabaseState {
  if (!dbState.companyData[companyId]) {
    dbState.companyData[companyId] = {
      products: [],
      orders: [],
      clients: [],
      couriers: [],
      expenses: [],
      settings: structuredClone(DEFAULT_APP_SETTINGS),
      syncLogs: [],
    };
  }
  return dbState.companyData[companyId];
}

function enrichCompanyOwner(company: Company): Company {
  const owner = dbState.users.find((u) => u.id === company.ownerId);
  return {
    ...company,
    ownerLogin: owner?.login || company.ownerLogin || '',
    ownerName: owner?.name || company.ownerName || '',
    ownerEmail: owner?.email || company.ownerEmail || '',
  };
}

function buildAdminSnapshot(): {
  stats: AdminPlatformStats;
  companies: AdminCompanySummary[];
  users: AdminUserSummary[];
} {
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

  const companies: AdminCompanySummary[] = dbState.companies.map((rawComp) => {
    const comp = enrichCompanyOwner(rawComp);
    const data = getOrCreateCompanyState(comp.id);
    const validOrders = data.orders.filter((o) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce(
      (sum, o) => sum + computeOrderMetrics(o, data.expenses).revenue,
      0
    );
    const paidRevenue = validOrders.reduce((sum, o) => sum + (Number(o.paidAmount) || 0), 0);
    const monthlyFee =
      comp.subscriptionStatus === 'active'
        ? getPlanMonthlyFee(comp.plan, comp.billingCycle)
        : 0;

    planDistribution[comp.plan] = (planDistribution[comp.plan] || 0) + 1;
    statusDistribution[comp.subscriptionStatus] =
      (statusDistribution[comp.subscriptionStatus] || 0) + 1;
    mrr += monthlyFee;
    totalOrdersCount += data.orders.length;
    totalGmv += totalRevenue;

    return {
      ...comp,
      productsCount: data.products.length,
      ordersCount: data.orders.length,
      clientsCount: data.clients.length,
      totalRevenue,
      paidRevenue,
      monthlyFee,
    };
  });

  const users: AdminUserSummary[] = dbState.users.map((u) => {
    const owned = dbState.companies.filter((c) => c.ownerId === u.id);
    return {
      ...toPublicUser(u),
      companiesCount: owned.length,
      plans: owned.map((c) => c.plan),
    };
  });

  const stats: AdminPlatformStats = {
    totalCompanies: companies.length,
    activeCompanies: companies.filter((c) => c.subscriptionStatus === 'active').length,
    trialCompanies: companies.filter((c) => c.subscriptionStatus === 'trial').length,
    suspendedCompanies: companies.filter(
      (c) => c.subscriptionStatus === 'suspended' || c.subscriptionStatus === 'past_due'
    ).length,
    totalUsers: users.length,
    activeUsers: users.filter((u) => u.active).length,
    mrr,
    totalOrdersCount,
    totalGmv,
    planDistribution,
    statusDistribution,
  };

  return { stats, companies, users };
}

// Simple in-memory rate limit for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(req: express.Request, res: express.Response): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 40) {
    res.status(429).json({ error: 'Слишком много попыток входа. Попробуйте через пару минут.' });
    return false;
  }
  entry.count += 1;
  return true;
}

type AuthedRequest = express.Request & { authUser?: StoredUser };

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Требуется авторизация' });
    return;
  }
  const verified = verifySessionToken(match[1].trim());
  if (!verified) {
    res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
    return;
  }
  const user = dbState.users.find((u) => u.id === verified.sub);
  if (!user || !user.active) {
    res.status(403).json({ error: 'Учётная запись отключена или не найдена' });
    return;
  }
  (req as AuthedRequest).authUser = user;
  next();
}

function requirePlatformAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const user = (req as AuthedRequest).authUser;
  if (!user || user.role !== 'platform_admin') {
    res.status(403).json({ error: 'Доступ разрешён только владельцу платформы (ADMIN)' });
    return;
  }
  next();
}

function resolveAccessibleCompany(
  req: express.Request,
  res: express.Response
): Company | null {
  const user = (req as AuthedRequest).authUser;
  const companyId = String(req.params.companyId || '').trim();
  const company = dbState.companies.find((c) => c.id === companyId);
  if (!company) {
    res.status(404).json({ error: 'Компания не найдена' });
    return null;
  }
  if (!user || (company.ownerId !== user.id && user.role !== 'platform_admin')) {
    res.status(403).json({ error: 'Нет доступа к данным этой компании' });
    return null;
  }
  return company;
}

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'bisflow', timestamp: new Date().toISOString() });
  });

  // --- Auth Routes ---
  app.post('/api/auth/login', (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const body = (req.body || {}) as { login?: unknown; password?: unknown };
    const rawLogin = clampStr(body.login, 120);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!rawLogin || !password) {
      res.status(400).json({ error: 'Введите логин и пароль' });
      return;
    }

    const lowered = rawLogin.toLowerCase();
    const user = dbState.users.find(
      (u) => u.login.toLowerCase() === lowered || (u.email && u.email.toLowerCase() === lowered)
    );
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Неверный логин или пароль' });
      return;
    }
    if (!user.active) {
      res.status(403).json({ error: 'Учётная запись заблокирована администратором платформы' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    saveDatabase();

    const token = createSessionToken(user);
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/register', (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const body = (req.body || {}) as {
      login?: unknown;
      password?: unknown;
      name?: unknown;
      email?: unknown;
    };
    const login = clampStr(body.login, 48);
    const password = typeof body.password === 'string' ? body.password : '';
    const name = clampStr(body.name, 120) || login;
    const email = clampStr(body.email, 160).toLowerCase();

    if (!/^[a-zA-Z0-9._-]{3,48}$/.test(login)) {
      res.status(400).json({
        error: 'Логин должен содержать 3–48 символов (латинские буквы, цифры, точка, дефис или _)',
      });
      return;
    }
    if (!email || !isValidEmail(email)) {
      res.status(400).json({
        error: 'Укажите корректный e-mail — он обязателен для регистрации и восстановления пароля',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Пароль должен содержать минимум 6 символов' });
      return;
    }

    const exists = dbState.users.some(
      (u) =>
        u.login.toLowerCase() === login.toLowerCase() ||
        (u.email && u.email.toLowerCase() === email)
    );
    if (exists) {
      res.status(409).json({ error: 'Пользователь с таким логином или email уже зарегистрирован' });
      return;
    }

    const creds = hashPassword(password);
    const nowIso = new Date().toISOString();
    const newUser: StoredUser = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      login,
      name,
      email,
      role: 'user',
      active: true,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      passwordSalt: creds.salt,
      passwordHash: creds.hash,
    };

    dbState.users.push(newUser);
    saveDatabase();

    const token = createSessionToken(newUser);
    res.status(201).json({ token, user: toPublicUser(newUser) });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const body = (req.body || {}) as { email?: unknown };
    const email = clampStr(body.email, 160).toLowerCase();

    if (!email || !isValidEmail(email)) {
      res.status(400).json({ error: 'Введите корректный e-mail, указанный при регистрации' });
      return;
    }

    const genericMessage =
      'Если аккаунт с таким e-mail зарегистрирован, на него отправлена ссылка для смены пароля (действует 30 минут).';

    const user = dbState.users.find((u) => u.active && u.email && u.email.toLowerCase() === email);
    if (!user) {
      res.json({ ok: true, deliveryMode: 'mail', message: genericMessage });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 30 * 60 * 1000).toISOString();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);

    if (!Array.isArray(dbState.passwordResets)) {
      dbState.passwordResets = [];
    }
    // Invalidate previous active tokens for this user & purge expired records
    dbState.passwordResets = dbState.passwordResets.filter(
      (r) => !r.used && r.userId !== user.id && Date.parse(r.expiresAt) > nowMs
    );
    dbState.passwordResets.push({
      id: `rst-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
      userId: user.id,
      tokenHash,
      expiresAt,
      used: false,
      createdAt: nowIso,
    });
    saveDatabase();

    const baseUrl = resolveAppBaseUrl(req);
    const resetUrl = `${baseUrl}/?reset_token=${encodeURIComponent(rawToken)}`;
    const delivery = await sendPasswordResetEmail(user.email, user.name || user.login, resetUrl);

    if (delivery.delivered) {
      res.json({ ok: true, deliveryMode: delivery.mode, message: genericMessage });
      return;
    }

    if (delivery.mode === 'preview' && process.env.NODE_ENV !== 'production') {
      res.json({
        ok: true,
        deliveryMode: 'preview',
        message:
          'Почтовый сервер (SMTP / Resend) ещё не настроен. В режиме предпросмотра вы можете перейти по ссылке смены пароля ниже:',
        previewResetUrl: resetUrl,
      });
      return;
    }

    res.status(502).json({
      error: delivery.error || 'Не удалось отправить письмо со ссылкой для восстановления пароля',
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;
    const body = (req.body || {}) as { token?: unknown; newPassword?: unknown };
    const rawToken = clampStr(body.token, 200);
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!rawToken || !/^[a-f0-9]{32,128}$/i.test(rawToken)) {
      res.status(400).json({ error: 'Некорректная или повреждённая ссылка восстановления пароля' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Новый пароль должен содержать минимум 6 символов' });
      return;
    }

    const nowMs = Date.now();
    const tokenHash = hashResetToken(rawToken);
    const resets = Array.isArray(dbState.passwordResets) ? dbState.passwordResets : [];
    const record = resets.find(
      (r) => !r.used && r.tokenHash === tokenHash && Date.parse(r.expiresAt) > nowMs
    );

    if (!record) {
      res.status(400).json({
        error: 'Ссылка для смены пароля устарела или уже использована. Запросите новую.',
      });
      return;
    }

    const user = dbState.users.find((u) => u.id === record.userId && u.active);
    if (!user) {
      res.status(404).json({ error: 'Пользователь не найден или заблокирован' });
      return;
    }

    const next = hashPassword(newPassword);
    user.passwordSalt = next.salt;
    user.passwordHash = next.hash;
    record.used = true;
    dbState.passwordResets = resets.filter(
      (r) => !r.used && Date.parse(r.expiresAt) > nowMs
    );
    saveDatabase();

    res.json({ ok: true, login: user.login });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body || {}) as { currentPassword?: unknown; newPassword?: unknown };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      res.status(400).json({ error: 'Текущий пароль указан неверно' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Новый пароль должен содержать минимум 6 символов' });
      return;
    }
    const next = hashPassword(newPassword);
    user.passwordSalt = next.salt;
    user.passwordHash = next.hash;
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Platform Admin Routes (ADMIN only) ---
  app.get('/api/admin/overview', requireAuth, requirePlatformAdmin, (_req, res) => {
    res.json(buildAdminSnapshot());
  });

  app.patch(
    '/api/admin/companies/:companyId/subscription',
    requireAuth,
    requirePlatformAdmin,
    (req, res) => {
      const company = dbState.companies.find((c) => c.id === req.params.companyId);
      if (!company) {
        res.status(404).json({ error: 'Компания не найдена' });
        return;
      }
      const body = (req.body || {}) as {
        plan?: unknown;
        billingCycle?: unknown;
        subscriptionStatus?: unknown;
        subscriptionEndsAt?: unknown;
      };
      if (typeof body.plan === 'string' && VALID_PLANS.includes(body.plan as PlanId)) {
        company.plan = body.plan as PlanId;
      }
      if (
        typeof body.billingCycle === 'string' &&
        VALID_BILLING.includes(body.billingCycle as BillingCycle)
      ) {
        company.billingCycle = body.billingCycle as BillingCycle;
      }
      if (
        typeof body.subscriptionStatus === 'string' &&
        VALID_SUB_STATUSES.includes(body.subscriptionStatus as SubscriptionStatus)
      ) {
        company.subscriptionStatus = body.subscriptionStatus as SubscriptionStatus;
      }
      if (typeof body.subscriptionEndsAt === 'string' && body.subscriptionEndsAt.trim()) {
        company.subscriptionEndsAt = clampStr(body.subscriptionEndsAt, 20);
      }
      company.updatedAt = new Date().toISOString();
      saveDatabase();
      res.json({ company: enrichCompanyOwner(company) });
    }
  );

  app.post('/api/admin/users', requireAuth, requirePlatformAdmin, (req, res) => {
    const body = (req.body || {}) as {
      login?: unknown;
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
    };
    const login = clampStr(body.login, 48);
    const password = typeof body.password === 'string' ? body.password : '';
    const name = clampStr(body.name, 120) || login;
    const email = clampStr(body.email, 160).toLowerCase();
    const role: PlatformRole = body.role === 'platform_admin' ? 'platform_admin' : 'user';

    if (!/^[a-zA-Z0-9._-]{3,48}$/.test(login)) {
      res.status(400).json({ error: 'Некорректный логин (3–48 латинских символов/цифр)' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Пароль должен содержать минимум 6 символов' });
      return;
    }
    if (dbState.users.some((u) => u.login.toLowerCase() === login.toLowerCase())) {
      res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
      return;
    }

    const creds = hashPassword(password);
    const newUser: StoredUser = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      login,
      name,
      email: email || `${login.toLowerCase()}@bisflow.local`,
      role,
      active: true,
      createdAt: new Date().toISOString(),
      passwordSalt: creds.salt,
      passwordHash: creds.hash,
    };
    dbState.users.push(newUser);
    saveDatabase();
    res.status(201).json({ user: toPublicUser(newUser) });
  });

  app.patch('/api/admin/users/:userId', requireAuth, requirePlatformAdmin, (req, res) => {
    const currentAdmin = (req as AuthedRequest).authUser!;
    const target = dbState.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    const body = (req.body || {}) as {
      active?: unknown;
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
    };

    if (typeof body.active === 'boolean') {
      if (target.id === currentAdmin.id && !body.active) {
        res.status(400).json({ error: 'Нельзя заблокировать собственную учётную запись' });
        return;
      }
      target.active = body.active;
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      target.name = clampStr(body.name, 120);
    }
    if (typeof body.email === 'string') {
      target.email = clampStr(body.email, 160).toLowerCase();
    }
    if (body.role === 'platform_admin' || body.role === 'user') {
      if (target.id === currentAdmin.id && body.role !== 'platform_admin') {
        res.status(400).json({ error: 'Нельзя снять права администратора с самого себя' });
        return;
      }
      target.role = body.role;
    }
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6 || body.password.length > 128) {
        res.status(400).json({ error: 'Пароль должен содержать минимум 6 символов' });
        return;
      }
      const next = hashPassword(body.password);
      target.passwordSalt = next.salt;
      target.passwordHash = next.hash;
    }
    saveDatabase();
    res.json({ user: toPublicUser(target) });
  });

  app.delete('/api/admin/users/:userId', requireAuth, requirePlatformAdmin, (req, res) => {
    const currentAdmin = (req as AuthedRequest).authUser!;
    if (req.params.userId === currentAdmin.id) {
      res.status(400).json({ error: 'Нельзя удалить текущую учётную запись администратора' });
      return;
    }
    const idx = dbState.users.findIndex((u) => u.id === req.params.userId);
    if (idx === -1) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    const [removed] = dbState.users.splice(idx, 1);
    const ownedCompanyIds = dbState.companies
      .filter((c) => c.ownerId === removed.id)
      .map((c) => c.id);
    dbState.companies = dbState.companies.filter((c) => c.ownerId !== removed.id);
    ownedCompanyIds.forEach((cid) => delete dbState.companyData[cid]);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Companies Routes ---
  app.get('/api/companies', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const list =
      user.role === 'platform_admin'
        ? dbState.companies
        : dbState.companies.filter((c) => c.ownerId === user.id);
    res.json({ companies: list.map(enrichCompanyOwner) });
  });

  app.post('/api/companies', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    if (
      user.role !== 'platform_admin' &&
      dbState.companies.some((c) => c.ownerId === user.id)
    ) {
      res.status(403).json({ error: 'В одном аккаунте может быть только одна компания' });
      return;
    }
    const body = (req.body || {}) as {
      name?: unknown;
      industry?: unknown;
      plan?: unknown;
      billingCycle?: unknown;
      phone?: unknown;
      email?: unknown;
      address?: unknown;
      taxId?: unknown;
      orderPrefix?: unknown;
      includeStarterProducts?: unknown;
    };

    const name = clampStr(body.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Введите название компании' });
      return;
    }
    const industry: CompanyIndustry = VALID_INDUSTRIES.includes(body.industry as CompanyIndustry)
      ? (body.industry as CompanyIndustry)
      : 'other';
    const plan: PlanId = VALID_PLANS.includes(body.plan as PlanId) ? (body.plan as PlanId) : 'start';
    const billingCycle: BillingCycle = VALID_BILLING.includes(body.billingCycle as BillingCycle)
      ? (body.billingCycle as BillingCycle)
      : 'monthly';

    const nowIso = new Date().toISOString();
    const companyId = `comp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const company: Company = {
      id: companyId,
      ownerId: user.id,
      ownerLogin: user.login,
      ownerName: user.name,
      ownerEmail: user.email,
      name,
      industry,
      plan,
      billingCycle,
      subscriptionStatus: plan === 'start' ? 'active' : 'trial',
      subscriptionEndsAt: plan === 'start' ? undefined : offsetDateIso(14),
      phone: clampStr(body.phone, 60),
      email: clampStr(body.email, 160) || user.email,
      address: clampStr(body.address, 400),
      taxId: clampStr(body.taxId, 64),
      orderPrefix: (clampStr(body.orderPrefix, 16) || 'BF').toUpperCase(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    dbState.companies.push(company);
    const starterProducts =
      body.includeStarterProducts !== false
        ? getStarterProductsForIndustry(industry).map((p) => ({
            ...p,
            companyId,
            ownerId: user.id,
          }))
        : [];
    dbState.companyData[companyId] = {
      products: starterProducts,
      orders: [],
      clients: [],
      couriers: [],
      expenses: [],
      settings: {
        ...structuredClone(DEFAULT_APP_SETTINGS),
        managers: [
          {
            id: 'mgr-owner',
            name: user.name || 'Руководитель',
            email: user.email,
            phone: company.phone || '',
            active: true,
          },
        ],
      },
      syncLogs: [],
    };
    saveDatabase();
    res.status(201).json({ company: enrichCompanyOwner(company) });
  });

  app.patch('/api/companies/:companyId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const body = (req.body || {}) as Partial<Company>;
    if (typeof body.name === 'string' && body.name.trim()) {
      company.name = clampStr(body.name, 120);
    }
    if (typeof body.industry === 'string' && VALID_INDUSTRIES.includes(body.industry as CompanyIndustry)) {
      company.industry = body.industry as CompanyIndustry;
    }
    if (typeof body.phone === 'string') company.phone = clampStr(body.phone, 60);
    if (typeof body.email === 'string') company.email = clampStr(body.email, 160);
    if (typeof body.address === 'string') company.address = clampStr(body.address, 400);
    if (typeof body.taxId === 'string') company.taxId = clampStr(body.taxId, 64);
    if (typeof body.orderPrefix === 'string' && body.orderPrefix.trim()) {
      company.orderPrefix = clampStr(body.orderPrefix, 16).toUpperCase();
    }
    if (typeof body.plan === 'string' && VALID_PLANS.includes(body.plan as PlanId)) {
      company.plan = body.plan as PlanId;
      if (company.plan === 'start') {
        company.subscriptionStatus = 'active';
      }
    }
    if (typeof body.billingCycle === 'string' && VALID_BILLING.includes(body.billingCycle as BillingCycle)) {
      company.billingCycle = body.billingCycle as BillingCycle;
    }
    company.updatedAt = new Date().toISOString();
    saveDatabase();
    res.json({ company: enrichCompanyOwner(company) });
  });

  app.delete('/api/companies/:companyId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    dbState.companies = dbState.companies.filter((c) => c.id !== company.id);
    delete dbState.companyData[company.id];
    saveDatabase();
    res.json({ ok: true });
  });

  app.get('/api/companies/:companyId/data', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    res.json({ data: state });
  });

  // --- Products CRUD ---
  app.put('/api/companies/:companyId/products/:productId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<Product>;
    const id = clampStr(req.params.productId, 120) || `prd-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const existing = state.products.find((p) => p.id === id);

    if (!existing) {
      const planDef = getPlanDefinition(company.plan);
      if (planDef.maxProducts !== null && state.products.length >= planDef.maxProducts) {
        res.status(403).json({
          error: `Лимит тарифа «${planDef.name}»: не более ${planDef.maxProducts} позиций в каталоге. Перейдите на более высокий тариф в разделе «Компания и тариф».`,
        });
        return;
      }
    }

    const nextProduct: Product = {
      id,
      companyId: company.id,
      ownerId: company.ownerId,
      sku: clampStr(body.sku, 64),
      name: clampStr(body.name, 200) || 'Новый товар',
      category: clampStr(body.category, 100) || 'Основная категория',
      unit: clampStr(body.unit, 24) || 'шт',
      price: clampNum(body.price, 0, 100000000, 0),
      costPrice: clampNum(body.costPrice, 0, 100000000, 0),
      stock: Math.round(clampNum(body.stock, -1000000, 100000000, 0)),
      trackStock: Boolean(body.trackStock),
      description: clampStr(body.description, 1000),
      active: body.active !== false,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const idx = state.products.findIndex((p) => p.id === id);
    if (idx >= 0) {
      state.products[idx] = nextProduct;
    } else {
      state.products.push(nextProduct);
    }
    state.products.sort(
      (a, b) => a.category.localeCompare(b.category, 'ru') || a.name.localeCompare(b.name, 'ru')
    );
    saveDatabase();
    res.json({ product: nextProduct });
  });

  app.post('/api/companies/:companyId/products/batch', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as { items?: Partial<Product>[] };
    const items = Array.isArray(body.items) ? body.items.slice(0, 2000) : [];
    const nowIso = new Date().toISOString();

    const normalizeKey = (val: unknown) =>
      String(val ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');

    const planDef = getPlanDefinition(company.plan);
    const maxProducts = planDef.maxProducts;

    let added = 0;
    let updated = 0;
    let unchanged = 0;
    let skippedByLimit = 0;

    items.forEach((raw, idx) => {
      const name = clampStr(raw?.name, 200);
      if (!name) return;

      const incomingSku = clampStr(raw?.sku, 64);
      const skuKey = normalizeKey(incomingSku);
      const nameKey = normalizeKey(name);

      // 1) Match by SKU if non-empty
      let existingIdx = -1;
      if (skuKey) {
        existingIdx = state.products.findIndex((p) => normalizeKey(p.sku) === skuKey);
      }

      // 2) Fallback: match by normalized name (unless both sides have different non-empty SKUs)
      if (existingIdx < 0) {
        existingIdx = state.products.findIndex((p) => {
          if (normalizeKey(p.name) !== nameKey) return false;
          const existingSkuKey = normalizeKey(p.sku);
          if (skuKey && existingSkuKey && skuKey !== existingSkuKey) return false;
          return true;
        });
      }

      const incomingCategory = raw?.category !== undefined ? clampStr(raw.category, 100) : undefined;
      const incomingUnit = raw?.unit !== undefined ? clampStr(raw.unit, 24) : undefined;
      const nextPrice = clampNum(raw?.price, 0, 100000000, 0);
      const incomingCostPrice =
        raw?.costPrice !== undefined ? clampNum(raw.costPrice, 0, 100000000, 0) : undefined;
      const incomingStock =
        raw?.stock !== undefined ? Math.round(clampNum(raw.stock, -1000000, 100000000, 0)) : undefined;
      const incomingTrackStock =
        raw?.trackStock !== undefined ? Boolean(raw.trackStock) : undefined;
      const incomingDescription =
        raw?.description !== undefined ? clampStr(raw.description, 1000) : undefined;

      if (existingIdx >= 0) {
        const existing = state.products[existingIdx];
        const mergedSku = incomingSku || existing.sku || '';
        const mergedCategory = incomingCategory || existing.category || 'Основная категория';
        const mergedUnit = incomingUnit || existing.unit || 'шт';
        const mergedCostPrice =
          incomingCostPrice === undefined ? existing.costPrice || 0 : incomingCostPrice;
        const mergedTrackStock =
          incomingTrackStock === undefined ? Boolean(existing.trackStock) : incomingTrackStock;
        const mergedStock = incomingStock === undefined ? existing.stock ?? 0 : incomingStock;
        const mergedDescription =
          incomingDescription === undefined ? existing.description || '' : incomingDescription;
        const mergedActive =
          raw?.active === undefined ? existing.active !== false : raw.active !== false;

        const hasChanges =
          (existing.sku || '') !== mergedSku ||
          existing.name !== name ||
          existing.category !== mergedCategory ||
          (existing.unit || 'шт') !== mergedUnit ||
          existing.price !== nextPrice ||
          (existing.costPrice || 0) !== mergedCostPrice ||
          (existing.stock ?? 0) !== mergedStock ||
          Boolean(existing.trackStock) !== mergedTrackStock ||
          (existing.description || '') !== mergedDescription ||
          (existing.active !== false) !== mergedActive;

        if (!hasChanges) {
          unchanged += 1;
          return;
        }

        state.products[existingIdx] = {
          ...existing,
          sku: mergedSku,
          name,
          category: mergedCategory,
          unit: mergedUnit,
          price: nextPrice,
          costPrice: mergedCostPrice,
          stock: mergedStock,
          trackStock: mergedTrackStock,
          description: mergedDescription,
          active: mergedActive,
          updatedAt: nowIso,
        };
        updated += 1;
      } else {
        if (maxProducts !== null && state.products.length >= maxProducts) {
          skippedByLimit += 1;
          return;
        }
        state.products.push({
          id: `prd-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
          companyId: company.id,
          ownerId: company.ownerId,
          sku: incomingSku,
          name,
          category: incomingCategory || 'Основная категория',
          unit: incomingUnit || 'шт',
          price: nextPrice,
          costPrice: incomingCostPrice ?? 0,
          stock: incomingStock ?? 0,
          trackStock: incomingTrackStock ?? false,
          description: incomingDescription ?? '',
          active: raw?.active !== false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        added += 1;
      }
    });

    if (added > 0 || updated > 0) {
      state.products.sort(
        (a, b) => a.category.localeCompare(b.category, 'ru') || a.name.localeCompare(b.name, 'ru')
      );
      saveDatabase();
    }

    res.json({
      imported: added + updated,
      added,
      updated,
      unchanged,
      skippedByLimit,
    });
  });

  app.delete('/api/companies/:companyId/products/:productId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    state.products = state.products.filter((p) => p.id !== req.params.productId);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Orders CRUD ---
  app.put('/api/companies/:companyId/orders/:orderId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<Order>;
    const id = clampStr(req.params.orderId, 120) || `ord-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const existing = state.orders.find((o) => o.id === id);

    const nextOrder = normalizeOrderForUi({
      ...body,
      id,
      companyId: company.id,
      ownerId: company.ownerId,
      createdAt: existing?.createdAt || body.createdAt || nowIso,
      updatedAt: nowIso,
    });

    const planDef = getPlanDefinition(company.plan);
    const isCountingAsNewOrder =
      (!existing || existing.status === 'cancelled') && nextOrder.status !== 'cancelled';
    if (isCountingAsNewOrder && planDef.maxOrdersPerMonth !== null) {
      const orderMonthKey = String(nextOrder.dueDate || nextOrder.createdAt || nowIso).slice(0, 7);
      const monthOrdersCount = state.orders.filter(
        (o) =>
          o.id !== id &&
          o.status !== 'cancelled' &&
          String(o.dueDate || o.createdAt || '').slice(0, 7) === orderMonthKey
      ).length;
      if (monthOrdersCount >= planDef.maxOrdersPerMonth) {
        res.status(403).json({
          error: `Лимит тарифа «${planDef.name}»: не более ${planDef.maxOrdersPerMonth} заказов в месяц. Перейдите на более высокий тариф в разделе «Компания и тариф».`,
        });
        return;
      }
    }

    // Auto-link or create client
    const phoneDigits = normalizePhone(nextOrder.contactPhone || '');
    const trimmedName = (nextOrder.contactName || nextOrder.clientName || '').trim();
    const matched =
      (nextOrder.clientId && state.clients.find((c) => c.id === nextOrder.clientId)) ||
      (phoneDigits.length >= 6 &&
        state.clients.find((c) => normalizePhone(c.phone || '') === phoneDigits));

    if (matched) {
      nextOrder.clientId = matched.id;
      if (nextOrder.address && nextOrder.address.trim() && !matched.address) {
        matched.address = nextOrder.address.trim();
      }
    } else if (phoneDigits.length >= 6 || trimmedName) {
      const newClient: Client = {
        id: `cl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        companyId: company.id,
        name: trimmedName || nextOrder.clientName || 'Новый клиент',
        type: nextOrder.source === 'b2b' ? 'company' : 'individual',
        company:
          nextOrder.clientName && nextOrder.clientName !== trimmedName ? nextOrder.clientName : '',
        phone: nextOrder.contactPhone?.trim() || 'Не указан',
        address: nextOrder.address || '',
        notes: `Автоматически создан из заказа №${nextOrder.orderNumber}`,
        createdAt: nowIso,
      };
      state.clients.unshift(newClient);
      nextOrder.clientId = newClient.id;
    }

    const idx = state.orders.findIndex((o) => o.id === id);
    if (idx >= 0) {
      state.orders[idx] = nextOrder;
    } else {
      state.orders.unshift(nextOrder);
    }
    state.orders.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    saveDatabase();
    res.json({ order: nextOrder });
  });

  app.delete('/api/companies/:companyId/orders/:orderId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const orderId = req.params.orderId;
    state.orders = state.orders.filter((o) => o.id !== orderId);
    state.expenses = state.expenses.filter((e) => e.orderId !== orderId);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Clients CRUD ---
  app.put('/api/companies/:companyId/clients/:clientId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<Client>;
    const id = clampStr(req.params.clientId, 120) || `cl-${Date.now()}`;
    const existing = state.clients.find((c) => c.id === id);

    const nextClient: Client = {
      id,
      companyId: company.id,
      name: clampStr(body.name, 160) || 'Клиент',
      type: ['individual', 'company', 'partner', 'wholesale'].includes(String(body.type))
        ? (body.type as Client['type'])
        : 'individual',
      company: clampStr(body.company, 160),
      phone: clampStr(body.phone, 40) || '—',
      address: clampStr(body.address, 400),
      email: clampStr(body.email, 160),
      telegram: clampStr(body.telegram, 100),
      notes: clampStr(body.notes, 1000),
      createdAt: existing?.createdAt || body.createdAt || new Date().toISOString(),
    };

    const idx = state.clients.findIndex((c) => c.id === id);
    if (idx >= 0) {
      state.clients[idx] = nextClient;
    } else {
      state.clients.unshift(nextClient);
    }
    saveDatabase();
    res.json({ client: nextClient });
  });

  app.delete('/api/companies/:companyId/clients/:clientId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    state.clients = state.clients.filter((c) => c.id !== req.params.clientId);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Couriers CRUD ---
  app.post('/api/companies/:companyId/couriers', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const planDef = getPlanDefinition(company.plan);
    const currentEmployees = (state.settings.managers || []).length + state.couriers.length;
    if (currentEmployees >= planDef.maxEmployees) {
      const empWord = planDef.maxEmployees === 1 ? 'сотрудника' : 'сотрудников';
      res.status(403).json({
        error: `Лимит тарифа «${planDef.name}»: не более ${planDef.maxEmployees} ${empWord} (менеджеры и исполнители). Перейдите на более высокий тариф в разделе «Компания и тариф».`,
      });
      return;
    }
    const body = (req.body || {}) as Partial<Courier>;
    const nextCourier: Courier = {
      id: `cour-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      companyId: company.id,
      name: clampStr(body.name, 120) || 'Исполнитель',
      phone: clampStr(body.phone, 40) || '—',
      vehicle: clampStr(body.vehicle, 120),
      active: body.active !== false,
    };
    state.couriers.push(nextCourier);
    saveDatabase();
    res.status(201).json({ courier: nextCourier });
  });

  app.delete('/api/companies/:companyId/couriers/:courierId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    state.couriers = state.couriers.filter((c) => c.id !== req.params.courierId);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Expenses CRUD ---
  app.post('/api/companies/:companyId/expenses', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<ExpenseRecord>;
    const rawCategory = clampStr(body.category, 64) || 'other';
    const nextExp: ExpenseRecord = {
      id: `exp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      companyId: company.id,
      orderId: body.orderId ? clampStr(body.orderId, 128) : undefined,
      category: rawCategory,
      description: clampStr(body.description, 300) || 'Расход',
      amount: clampNum(body.amount, 0, 100000000, 0),
      date: clampStr(body.date, 20) || new Date().toISOString().slice(0, 10),
      paidBy: clampStr(body.paidBy, 120),
    };
    state.expenses.unshift(nextExp);
    state.expenses.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    saveDatabase();
    res.status(201).json({ expense: nextExp });
  });

  app.delete('/api/companies/:companyId/expenses/:expenseId', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    state.expenses = state.expenses.filter((e) => e.id !== req.params.expenseId);
    saveDatabase();
    res.json({ ok: true });
  });

  // --- Settings & Sync Logs ---
  app.put('/api/companies/:companyId/settings', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<AppSettings>;
    const planDef = getPlanDefinition(company.plan);

    const prevManagersCount = (state.settings.managers || []).length;
    const nextManagers = Array.isArray(body.managers)
      ? body.managers.slice(0, 100)
      : state.settings.managers || [];
    if (
      nextManagers.length > prevManagersCount &&
      nextManagers.length + state.couriers.length > planDef.maxEmployees
    ) {
      const empWord = planDef.maxEmployees === 1 ? 'сотрудника' : 'сотрудников';
      res.status(403).json({
        error: `Лимит тарифа «${planDef.name}»: не более ${planDef.maxEmployees} ${empWord} (менеджеры и исполнители). Перейдите на более высокий тариф в разделе «Компания и тариф».`,
      });
      return;
    }

    const prevTg = state.settings.telegram || DEFAULT_APP_SETTINGS.telegram;
    const incomingTg = body.telegram;
    const telegramModified = Boolean(
      incomingTg &&
        (Boolean(incomingTg.enabled) !== Boolean(prevTg.enabled) ||
          (incomingTg.botToken || '') !== (prevTg.botToken || '') ||
          (incomingTg.chatId || '') !== (prevTg.chatId || ''))
    );
    if (!planDef.allowTelegramAndIntegrations && telegramModified) {
      res.status(403).json({
        error: `Telegram-уведомления и интеграции недоступны на тарифе «${planDef.name}». Перейдите на тариф «Бизнес» или «Профи».`,
      });
      return;
    }

    const nextDictionaries = body.dictionaries
      ? resolveCompanyDictionaries(body.dictionaries)
      : state.settings.dictionaries
        ? resolveCompanyDictionaries(state.settings.dictionaries)
        : undefined;
    state.settings = {
      ...DEFAULT_APP_SETTINGS,
      ...state.settings,
      ...body,
      telegram: planDef.allowTelegramAndIntegrations
        ? {
            ...DEFAULT_APP_SETTINGS.telegram,
            ...(body.telegram || {}),
          }
        : {
            ...DEFAULT_APP_SETTINGS.telegram,
            ...prevTg,
            enabled: false,
          },
      managers: nextManagers,
      ...(nextDictionaries ? { dictionaries: nextDictionaries } : {}),
    };
    saveDatabase();
    res.json({ settings: state.settings });
  });

  app.post('/api/companies/:companyId/sync-logs', requireAuth, (req, res) => {
    const company = resolveAccessibleCompany(req, res);
    if (!company) return;
    const state = getOrCreateCompanyState(company.id);
    const body = (req.body || {}) as Partial<SyncLogEntry>;
    const entry: SyncLogEntry = {
      id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      timestamp: new Date().toISOString(),
      channel: body.channel || 'custom_webhook',
      direction: body.direction === 'inbound' ? 'inbound' : 'outbound',
      status: body.status || 'success',
      message: clampStr(body.message, 1000) || 'Событие',
      orderId: body.orderId ? clampStr(body.orderId, 128) : undefined,
    };
    state.syncLogs.unshift(entry);
    state.syncLogs = state.syncLogs.slice(0, 100);
    saveDatabase();
    res.status(201).json({ log: entry });
  });

  // --- Telegram Proxy ---
  app.post('/api/telegram/send', requireAuth, async (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body || {}) as {
      botToken?: unknown;
      chatId?: unknown;
      message?: unknown;
      companyId?: unknown;
    };

    const companyId = typeof body.companyId === 'string' ? body.companyId.trim() : '';
    const targetCompany = companyId
      ? dbState.companies.find(
          (c) => c.id === companyId && (user.role === 'platform_admin' || c.ownerId === user.id)
        )
      : user.role === 'platform_admin'
        ? null
        : dbState.companies.find((c) => c.ownerId === user.id) || null;

    if (targetCompany) {
      const planDef = getPlanDefinition(targetCompany.plan);
      if (!planDef.allowTelegramAndIntegrations) {
        res.status(403).json({
          ok: false,
          error: `Telegram-уведомления и интеграции недоступны на тарифе «${planDef.name}». Перейдите на тариф «Бизнес» или «Профи».`,
        });
        return;
      }
    }

    const botToken = typeof body.botToken === 'string' ? body.botToken.trim() : '';
    const chatId = typeof body.chatId === 'string' ? body.chatId.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4096) : '';

    if (!message) {
      res.status(400).json({ ok: false, error: 'Текст сообщения не может быть пустым' });
      return;
    }

    if (!botToken || !chatId) {
      res.json({
        ok: false,
        simulated: true,
        message: 'Укажите Bot Token и Chat ID в настройках интеграций',
      });
      return;
    }

    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      res.status(400).json({ ok: false, error: 'Некорректный формат Telegram Bot Token' });
      return;
    }

    try {
      const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      const tgJson = (await tgResp.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
      };
      if (!tgResp.ok || !tgJson.ok) {
        res.status(502).json({
          ok: false,
          error: tgJson.description || 'Telegram API вернул ошибку',
        });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Telegram send failed:', err);
      res.status(502).json({ ok: false, error: 'Не удалось соединиться с Telegram API' });
    }
  });

  const httpServer = http.createServer(app);
  let viteServer: {
    middlewares: express.RequestHandler;
    transformRequest: (url: string) => Promise<{ code: string } | null>;
    close: () => Promise<void>;
  } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    let patchedViteClientCode: string | null = null;
    let viteReadyPromise: Promise<{
      middlewares: express.RequestHandler;
      transformRequest: (url: string) => Promise<{ code: string } | null>;
      close: () => Promise<void>;
    }> | null = null;

    const getViteServer = () => {
      if (!viteReadyPromise) {
        viteReadyPromise = import('vite')
          .then(({ createServer: createViteServer }) =>
            createViteServer({
              server: {
                middlewareMode: true,
                hmr: hmrDisabled ? false : { server: httpServer },
              },
              appType: 'spa',
            })
          )
          .then((vite) => {
            viteServer = vite;
            return vite;
          })
          .catch((err) => {
            viteReadyPromise = null;
            console.error('Failed to initialize Vite dev middleware:', err);
            throw err;
          });
      }
      return viteReadyPromise;
    };

    void getViteServer().catch(() => undefined);

    app.use((req, res, next) => {
      const handleWithVite = (vite: {
        middlewares: express.RequestHandler;
        transformRequest: (url: string) => Promise<{ code: string } | null>;
      }) => {
        if (hmrDisabled && req.method === 'GET' && req.url?.split('?')[0] === '/@vite/client') {
          if (patchedViteClientCode !== null) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(patchedViteClientCode);
            return;
          }
          vite
            .transformRequest('/@vite/client')
            .then((result) => {
              if (!result?.code) {
                vite.middlewares(req, res, next);
                return;
              }
              patchedViteClientCode = result.code.replace(
                /^transport\.connect\(.*\);$/gm,
                '/* HMR disabled */'
              );
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
              res.end(patchedViteClientCode);
            })
            .catch(() => vite.middlewares(req, res, next));
          return;
        }
        vite.middlewares(req, res, next);
      };

      if (viteServer) {
        handleWithVite(viteServer);
        return;
      }
      getViteServer().then(handleWithVite).catch(next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), { maxAge: '1y', immutable: true })
    );
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error('Express request error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Внутренняя ошибка сервера' });
      }
    }
  );

  let bindAttempts = 0;
  const maxBindAttempts = 12;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const tryListen = () => {
    httpServer.listen(PORT, HOST);
  };

  httpServer.on('listening', () => {
    console.log(`BisFlow server running on http://localhost:${PORT}`);
  });

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err?.code === 'EADDRINUSE' && bindAttempts < maxBindAttempts) {
      bindAttempts += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        tryListen();
      }, 300);
      return;
    }
    console.error(`Server failed to bind on ${HOST}:${PORT}:`, err);
    process.exit(1);
  });

  tryListen();

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    const forceTimer = setTimeout(() => process.exit(0), 400);
    forceTimer.unref?.();
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      Promise.resolve(viteServer?.close())
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(forceTimer);
          process.exit(0);
        });
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in server:', reason);
});

startServer().catch((err) => {
  console.error('Fatal error starting BisFlow server:', err);
  process.exit(1);
});
