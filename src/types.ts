export type CompanyIndustry =
  | 'retail'
  | 'ecommerce'
  | 'production'
  | 'services'
  | 'wholesale'
  | 'other';

export type PlanId = 'start' | 'business' | 'pro';
export type BillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'trial' | 'past_due' | 'suspended';
export type PlatformRole = 'platform_admin' | 'user';

export interface AuthUser {
  id: string;
  login: string;
  name: string;
  email: string;
  role: PlatformRole;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPrice: number;
  yearlyMonthlyPrice: number;
  maxCompanies: number;
  maxProducts: number | null; // null = unlimited
  maxOrdersPerMonth: number | null;
  maxEmployees: number;
  allowTelegramAndIntegrations: boolean;
  features: string[];
  highlighted?: boolean;
}

export interface Company {
  id: string;
  ownerId: string;
  ownerLogin?: string;
  ownerName?: string;
  ownerEmail: string;
  name: string;
  industry: CompanyIndustry;
  plan: PlanId;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  subscriptionEndsAt?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  orderPrefix?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCompanySummary extends Company {
  productsCount: number;
  ordersCount: number;
  clientsCount: number;
  totalRevenue: number;
  paidRevenue: number;
  monthlyFee: number;
}

export interface AdminUserSummary extends AuthUser {
  companiesCount: number;
  plans: PlanId[];
}

export interface AdminPlatformStats {
  totalCompanies: number;
  activeCompanies: number;
  trialCompanies: number;
  suspendedCompanies: number;
  totalUsers: number;
  activeUsers: number;
  mrr: number;
  totalOrdersCount: number;
  totalGmv: number;
  planDistribution: Record<PlanId, number>;
  statusDistribution: Record<SubscriptionStatus, number>;
}

export type ProductUnit = 'шт' | 'усл' | 'кг' | 'л' | 'м' | 'уп' | 'час' | 'компл';

export interface Product {
  id: string;
  companyId?: string;
  ownerId?: string;
  sku?: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  costPrice?: number;
  stock?: number;
  trackStock?: boolean;
  description?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderLineItem {
  productId: string;
  sku?: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  costPrice?: number;
  quantity: number;
  isCustom?: boolean;
  note?: string;
}

export type OrderSource = string;

export type OrderStatus = string;

export type PaymentStatus = string;

export type PaymentMethod = string;

export interface PaymentRecord {
  id: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  note?: string;
}

export type ExpenseCategory = string;

export interface ExpenseRecord {
  id: string;
  companyId?: string;
  orderId?: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: string;
  paidBy?: string;
}

export type DictionaryColor = 'slate' | 'sky' | 'teal' | 'amber' | 'indigo' | 'emerald' | 'rose';

export interface DictionaryItem {
  id: string;
  label: string;
  color?: DictionaryColor;
}

export interface CompanyDictionaries {
  orderSources: DictionaryItem[];
  orderStatuses: DictionaryItem[];
  paymentStatuses: DictionaryItem[];
  paymentMethods: DictionaryItem[];
  expenseCategories: DictionaryItem[];
}

export interface Courier {
  id: string;
  companyId?: string;
  name: string;
  phone: string;
  vehicle: string;
  active: boolean;
}

export interface Manager {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  active: boolean;
}

export interface Order {
  id: string;
  ownerId?: string;
  companyId?: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  contactName: string;
  contactPhone: string;
  address: string;
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:MM
  source: OrderSource;
  externalOrderId?: string;
  channelCommissionPercent?: number;
  deliveryFee?: number;
  courierId?: string;
  courierName?: string;
  courierPhone?: string;
  managerId?: string;
  managerName?: string;
  managerPhone?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paidAmount: number;
  paymentHistory: PaymentRecord[];
  lastPaymentSyncAt?: string;
  items: OrderLineItem[];
  discountPercent?: number;
  notes?: string;
  internalNotes?: string;
  externalCrmId?: string;
  externalCrmName?: string;
  lastCrmSyncAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ClientType = 'individual' | 'company' | 'partner' | 'wholesale';

export interface Client {
  id: string;
  companyId?: string;
  name: string;
  type: ClientType;
  company?: string;
  phone: string;
  address?: string;
  email?: string;
  telegram?: string;
  notes?: string;
  createdAt: string;
}

export interface TelegramSettings {
  enabled: boolean;
  botToken: string;
  chatId: string;
  notifyOnNewOrder: boolean;
  notifyOnPaymentChange: boolean;
  notifyDailyDigest: boolean;
}

export type CrmProviderId = 'amocrm' | 'bitrix24' | 'retailcrm' | 'custom_webhook';

export interface CrmIntegrationConfig {
  id: CrmProviderId;
  name: string;
  enabled: boolean;
  domainOrWebhookUrl: string;
  apiKey: string;
  syncPayments: boolean;
  syncOrders: boolean;
  lastSyncAt?: string;
  statusMap: Record<OrderStatus, string>;
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  channel:
    | 'telegram'
    | 'amocrm'
    | 'bitrix24'
    | 'retailcrm'
    | 'custom_webhook'
    | 'payment_sync'
    | 'incoming_webhook';
  direction: 'outbound' | 'inbound';
  status: 'success' | 'error' | 'simulated';
  message: string;
  orderId?: string;
}

export interface AppSettings {
  telegram: TelegramSettings;
  crms: CrmIntegrationConfig[];
  paymentSyncProvider: 'yookassa' | 'tinkoff' | 'sber' | 'manual_crm';
  paymentSyncAuto: boolean;
  lastGlobalPaymentSyncAt?: string;
  managers?: Manager[];
  dictionaries?: CompanyDictionaries;
}

export interface CompanyDatabaseState {
  products: Product[];
  orders: Order[];
  clients: Client[];
  couriers: Courier[];
  expenses: ExpenseRecord[];
  settings: AppSettings;
  syncLogs: SyncLogEntry[];
}
