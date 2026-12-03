import {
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
} from '../types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const resp = await fetch(url, { ...options, headers });
  const json = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(json.error || `Ошибка сервера (${resp.status})`);
  }
  return json;
}

// --- Auth ---
export async function loginWithPassword(
  login: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login, password }),
  });
  setAuthToken(res.token);
  return res;
}

export async function registerAccount(input: {
  login: string;
  password: string;
  name: string;
  email: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setAuthToken(res.token);
  return res;
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function requestPasswordReset(email: string): Promise<{
  ok: boolean;
  deliveryMode: 'resend' | 'smtp' | 'mail' | 'preview';
  message: string;
  previewResetUrl?: string;
}> {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string
): Promise<{ ok: boolean; login: string }> {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

// --- Platform Admin ---
export async function fetchAdminOverview(): Promise<{
  stats: AdminPlatformStats;
  companies: AdminCompanySummary[];
  users: AdminUserSummary[];
}> {
  return apiFetch('/api/admin/overview');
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
  const res = await apiFetch<{ company: Company }>(
    `/api/admin/companies/${encodeURIComponent(companyId)}/subscription`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return res.company;
}

export async function adminCreateUser(input: {
  login: string;
  name: string;
  email: string;
  password: string;
  role: PlatformRole;
}): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.user;
}

export async function adminUpdateUser(
  userId: string,
  patch: {
    active?: boolean;
    name?: string;
    email?: string;
    password?: string;
    role?: PlatformRole;
  }
): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return res.user;
}

export async function adminDeleteUser(userId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

// --- Companies ---
export async function fetchMyCompanies(): Promise<Company[]> {
  const res = await apiFetch<{ companies: Company[] }>('/api/companies');
  return res.companies;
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
  const res = await apiFetch<{ company: Company }>('/api/companies', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.company;
}

export async function updateCompanyApi(
  companyId: string,
  patch: Partial<
    Pick<
      Company,
      'name' | 'industry' | 'phone' | 'email' | 'address' | 'taxId' | 'orderPrefix' | 'plan' | 'billingCycle'
    >
  >
): Promise<Company> {
  const res = await apiFetch<{ company: Company }>(
    `/api/companies/${encodeURIComponent(companyId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return res.company;
}

export async function deleteCompanyApi(companyId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/companies/${encodeURIComponent(companyId)}`, {
    method: 'DELETE',
  });
}

export async function fetchCompanyDataApi(companyId: string): Promise<CompanyDatabaseState> {
  const res = await apiFetch<{ data: CompanyDatabaseState }>(
    `/api/companies/${encodeURIComponent(companyId)}/data`
  );
  return res.data;
}

// --- Products ---
export async function saveProductApi(companyId: string, product: Product): Promise<Product> {
  const res = await apiFetch<{ product: Product }>(
    `/api/companies/${encodeURIComponent(companyId)}/products/${encodeURIComponent(product.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(product),
    }
  );
  return res.product;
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
  const res = await apiFetch<Partial<BatchImportProductsResult>>(
    `/api/companies/${encodeURIComponent(companyId)}/products/batch`,
    {
      method: 'POST',
      body: JSON.stringify({ items }),
    }
  );
  const added = Number(res.added) || 0;
  const updated = Number(res.updated) || 0;
  const unchanged = Number(res.unchanged) || 0;
  const skippedByLimit = Number(res.skippedByLimit) || 0;
  const imported = Number(res.imported) || added + updated;
  return { imported, added, updated, unchanged, skippedByLimit };
}

export async function deleteProductApi(companyId: string, productId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/companies/${encodeURIComponent(companyId)}/products/${encodeURIComponent(productId)}`,
    { method: 'DELETE' }
  );
}

// --- Orders ---
export async function saveOrderApi(companyId: string, order: Order): Promise<Order> {
  const res = await apiFetch<{ order: Order }>(
    `/api/companies/${encodeURIComponent(companyId)}/orders/${encodeURIComponent(order.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(order),
    }
  );
  return res.order;
}

export async function deleteOrderApi(companyId: string, orderId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/companies/${encodeURIComponent(companyId)}/orders/${encodeURIComponent(orderId)}`,
    { method: 'DELETE' }
  );
}

// --- Clients ---
export async function saveClientApi(companyId: string, client: Client): Promise<Client> {
  const res = await apiFetch<{ client: Client }>(
    `/api/companies/${encodeURIComponent(companyId)}/clients/${encodeURIComponent(client.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(client),
    }
  );
  return res.client;
}

export async function deleteClientApi(companyId: string, clientId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/companies/${encodeURIComponent(companyId)}/clients/${encodeURIComponent(clientId)}`,
    { method: 'DELETE' }
  );
}

// --- Couriers ---
export async function createCourierApi(
  companyId: string,
  data: Omit<Courier, 'id'>
): Promise<Courier> {
  const res = await apiFetch<{ courier: Courier }>(
    `/api/companies/${encodeURIComponent(companyId)}/couriers`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    }
  );
  return res.courier;
}

export async function deleteCourierApi(companyId: string, courierId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/companies/${encodeURIComponent(companyId)}/couriers/${encodeURIComponent(courierId)}`,
    { method: 'DELETE' }
  );
}

// --- Expenses ---
export async function addExpenseApi(
  companyId: string,
  exp: Omit<ExpenseRecord, 'id'>
): Promise<ExpenseRecord> {
  const res = await apiFetch<{ expense: ExpenseRecord }>(
    `/api/companies/${encodeURIComponent(companyId)}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify(exp),
    }
  );
  return res.expense;
}

export async function deleteExpenseApi(companyId: string, expenseId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/companies/${encodeURIComponent(companyId)}/expenses/${encodeURIComponent(expenseId)}`,
    { method: 'DELETE' }
  );
}

// --- Settings & Logs ---
export async function saveSettingsApi(
  companyId: string,
  settings: AppSettings
): Promise<AppSettings> {
  const res = await apiFetch<{ settings: AppSettings }>(
    `/api/companies/${encodeURIComponent(companyId)}/settings`,
    {
      method: 'PUT',
      body: JSON.stringify(settings),
    }
  );
  return res.settings;
}

export async function addSyncLogApi(
  companyId: string,
  entry: Omit<SyncLogEntry, 'id' | 'timestamp'>
): Promise<SyncLogEntry> {
  const res = await apiFetch<{ log: SyncLogEntry }>(
    `/api/companies/${encodeURIComponent(companyId)}/sync-logs`,
    {
      method: 'POST',
      body: JSON.stringify(entry),
    }
  );
  return res.log;
}

// --- Telegram ---
export async function sendTelegramApi(
  botToken: string,
  chatId: string,
  message: string,
  companyId?: string
): Promise<{ ok?: boolean; error?: string; simulated?: boolean; message?: string }> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const resp = await fetch('/api/telegram/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ botToken, chatId, message, companyId }),
  });
  return (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    simulated?: boolean;
    message?: string;
  };
}
