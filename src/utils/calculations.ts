import type {
  Client,
  ClientType,
  Company,
  CompanyDictionaries,
  CompanyIndustry,
  DictionaryColor,
  DictionaryItem,
  ExpenseCategory,
  ExpenseRecord,
  Order,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductUnit,
} from '../types.ts';

export function normalizePhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function findClientByPhone(clients: Client[], phone: string): Client | undefined {
  const target = normalizePhone(phone);
  if (target.length < 7) return undefined;
  return clients.find((c) => {
    const cNorm = normalizePhone(c.phone);
    return cNorm.length >= 7 && cNorm === target;
  });
}

export function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
}

export function formatDateRu(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = String(isoDate).split('-');
  if (!y || !m || !d) return String(isoDate);
  return `${d}.${m}.${y}`;
}

export function normalizeTime24(raw?: string | null, fallback = '12:00'): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return fallback;

  const ampmMatch = clean.match(/^(\d{1,2})\s*[:.]\s*(\d{1,2})\s*(am|pm)$/i);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = Math.min(59, Math.max(0, Number(ampmMatch[2])));
    const meridiem = ampmMatch[3].toLowerCase();
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    h = Math.min(23, Math.max(0, h));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  const hhmmMatch = clean.match(/^(\d{1,2})\s*[:.]\s*(\d{1,2})/);
  if (hhmmMatch) {
    const h = Math.min(23, Math.max(0, Number(hhmmMatch[1])));
    const m = Math.min(59, Math.max(0, Number(hhmmMatch[2])));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  return fallback;
}

export function parseTime24Parts(
  raw?: string | null,
  fallback = '12:00'
): { hour: string; minute: string } {
  const normalized = normalizeTime24(raw, fallback);
  const [hour = '12', minute = '00'] = normalized.split(':');
  return { hour, minute };
}

export const INDUSTRY_LABELS: Record<CompanyIndustry, string> = {
  ecommerce: 'Интернет-магазин',
  retail: 'Розница и шоурум',
  production: 'Мастерская / производство',
  services: 'Услуги и сервис',
  wholesale: 'Опт и B2B-поставки',
  other: 'Другой малый бизнес',
};

export const PRODUCT_UNITS: ProductUnit[] = ['шт', 'усл', 'кг', 'л', 'м', 'уп', 'час', 'компл'];

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  individual: 'Физлицо',
  company: 'Компания (B2B)',
  wholesale: 'Оптовый клиент',
  partner: 'Партнёр',
};

function sanitizeDictKey(raw: unknown, fallback: string): string {
  const clean = String(raw ?? '').trim().slice(0, 64);
  return clean || fallback;
}

export function normalizeOrderForUi(raw: Partial<Order> | null | undefined): Order {
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);
  const src = raw || {};
  return {
    id: String(src.id || `ord-${Date.now()}`),
    ownerId: src.ownerId ? String(src.ownerId) : undefined,
    companyId: src.companyId ? String(src.companyId) : undefined,
    orderNumber: String(src.orderNumber ?? ''),
    clientId: String(src.clientId ?? ''),
    clientName: String(src.clientName ?? ''),
    contactName: String(src.contactName ?? ''),
    contactPhone: String(src.contactPhone ?? ''),
    address: String(src.address ?? ''),
    dueDate: String(src.dueDate || todayIso),
    dueTime: normalizeTime24(src.dueTime, '12:00'),
    source: sanitizeDictKey(src.source, 'direct'),
    externalOrderId: String(src.externalOrderId ?? ''),
    channelCommissionPercent:
      src.channelCommissionPercent !== undefined && Number.isFinite(Number(src.channelCommissionPercent))
        ? Number(src.channelCommissionPercent)
        : undefined,
    deliveryFee:
      src.deliveryFee !== undefined && Number.isFinite(Number(src.deliveryFee)) && Number(src.deliveryFee) > 0
        ? Number(src.deliveryFee)
        : undefined,
    courierId: String(src.courierId ?? ''),
    courierName: String(src.courierName ?? ''),
    courierPhone: String(src.courierPhone ?? ''),
    managerId: String(src.managerId ?? ''),
    managerName: String(src.managerName ?? ''),
    managerPhone: String(src.managerPhone ?? ''),
    status: sanitizeDictKey(src.status, 'new'),
    paymentStatus: sanitizeDictKey(src.paymentStatus, 'unpaid'),
    paidAmount: Math.max(0, Number(src.paidAmount) || 0),
    paymentHistory: Array.isArray(src.paymentHistory) ? src.paymentHistory : [],
    lastPaymentSyncAt: src.lastPaymentSyncAt ? String(src.lastPaymentSyncAt) : undefined,
    items: Array.isArray(src.items) ? src.items : [],
    discountPercent:
      src.discountPercent !== undefined && Number.isFinite(Number(src.discountPercent))
        ? Number(src.discountPercent)
        : undefined,
    notes: String(src.notes ?? ''),
    internalNotes: String(src.internalNotes ?? ''),
    externalCrmId: src.externalCrmId ? String(src.externalCrmId) : undefined,
    externalCrmName: src.externalCrmName ? String(src.externalCrmName) : undefined,
    lastCrmSyncAt: src.lastCrmSyncAt ? String(src.lastCrmSyncAt) : undefined,
    createdAt: String(src.createdAt || nowIso),
    updatedAt: String(src.updatedAt || nowIso),
  };
}

export function computeOrderMetrics(order: Order, allExpenses: ExpenseRecord[] = []) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + (Number(item?.price) || 0) * (Number(item?.quantity) || 0),
    0
  );

  const itemsCostTotal = items.reduce(
    (sum, item) => sum + (Number(item?.costPrice) || 0) * (Number(item?.quantity) || 0),
    0
  );

  const discountPct = Number(order?.discountPercent) || 0;
  const discountedSubtotal = Math.round(itemsSubtotal * (1 - discountPct / 100));
  const deliveryFee = Math.max(0, Number(order?.deliveryFee) || 0);
  const revenue = discountedSubtotal + deliveryFee;

  const orderExpenses = (allExpenses || []).filter((e) => e.orderId === order?.id);
  const loggedExpenses = orderExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const channelFee =
    order?.channelCommissionPercent && order.channelCommissionPercent > 0
      ? Math.round((revenue * order.channelCommissionPercent) / 100)
      : 0;

  const hasLoggedChannelFee = orderExpenses.some((e) => e.category === 'marketplace_fee');
  const hasLoggedCogs = orderExpenses.some((e) => e.category === 'cogs');

  const estimatedCogs = hasLoggedCogs ? 0 : Math.round(itemsCostTotal);
  const effectiveChannelFee = hasLoggedChannelFee ? 0 : channelFee;
  const totalExpenses = loggedExpenses + estimatedCogs + effectiveChannelFee;

  const netProfit = revenue - totalExpenses;
  const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0;

  const balanceDue = Math.max(0, revenue - (Number(order?.paidAmount) || 0));

  return {
    itemsSubtotal,
    discountedSubtotal,
    deliveryFee,
    revenue,
    itemsCostTotal: Math.round(itemsCostTotal),
    loggedExpenses,
    channelFee: effectiveChannelFee,
    totalExpenses,
    netProfit,
    marginPercent,
    balanceDue,
    selectedItemsCount: items.filter((i) => (Number(i?.quantity) || 0) > 0).length,
    totalUnitsCount: items.reduce((sum, i) => sum + (Number(i?.quantity) || 0), 0),
  };
}

export const DICTIONARY_COLOR_BADGE_CLASSES: Record<DictionaryColor, string> = {
  slate: 'text-slate-700 bg-slate-50 border-slate-200',
  sky: 'text-sky-700 bg-sky-50 border-sky-200',
  teal: 'text-teal-700 bg-teal-50 border-teal-200',
  amber: 'text-amber-700 bg-amber-50 border-amber-200',
  indigo: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  emerald: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  rose: 'text-rose-700 bg-rose-50 border-rose-200',
};

export const DICTIONARY_COLOR_TEXT_CLASSES: Record<DictionaryColor, string> = {
  slate: 'text-slate-600',
  sky: 'text-sky-700',
  teal: 'text-teal-700',
  amber: 'text-amber-700',
  indigo: 'text-indigo-700',
  emerald: 'text-emerald-700',
  rose: 'text-rose-700',
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'Новый',
  confirmed: 'Подтверждён',
  in_progress: 'В работе',
  shipped: 'В доставке',
  completed: 'Выполнен',
  cancelled: 'Отменён',
};

export const ORDER_STATUS_STYLES: Record<string, string> = {
  new: DICTIONARY_COLOR_BADGE_CLASSES.sky,
  confirmed: DICTIONARY_COLOR_BADGE_CLASSES.teal,
  in_progress: DICTIONARY_COLOR_BADGE_CLASSES.amber,
  shipped: DICTIONARY_COLOR_BADGE_CLASSES.indigo,
  completed: DICTIONARY_COLOR_BADGE_CLASSES.emerald,
  cancelled: DICTIONARY_COLOR_BADGE_CLASSES.rose,
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: 'Не оплачен',
  prepaid_50: 'Предоплата 50%',
  partial: 'Частично оплачен',
  paid: 'Оплачен 100%',
  invoiced: 'Выставлен счёт',
  refunded: 'Возврат',
};

export const PAYMENT_STATUS_TEXT_COLOR: Record<string, string> = {
  unpaid: DICTIONARY_COLOR_TEXT_CLASSES.rose,
  prepaid_50: DICTIONARY_COLOR_TEXT_CLASSES.amber,
  partial: DICTIONARY_COLOR_TEXT_CLASSES.amber,
  paid: DICTIONARY_COLOR_TEXT_CLASSES.emerald,
  invoiced: DICTIONARY_COLOR_TEXT_CLASSES.sky,
  refunded: DICTIONARY_COLOR_TEXT_CLASSES.slate,
};

export const ORDER_SOURCE_LABELS: Record<string, string> = {
  direct: 'Прямое обращение',
  website: 'Сайт',
  instagram_tg: 'Мессенджеры / Соцсети',
  marketplace: 'Маркетплейс',
  avito: 'Авито / Объявления',
  b2b: 'B2B / Партнёр',
  other: 'Другой канал',
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  cogs: 'Закупка товаров / материалы',
  staff: 'Персонал и подрядчики',
  logistics: 'Доставка и логистика',
  marketing: 'Реклама и маркетинг',
  marketplace_fee: 'Комиссия площадки / эквайринг',
  packaging: 'Упаковка и расходники',
  rent: 'Аренда и сервисы',
  other: 'Прочие расходы',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Наличные',
  card: 'Карта / перевод',
  bank_transfer: 'Безнал (Р/С)',
  marketplace: 'Через площадку',
  online: 'Онлайн-оплата',
};

export const DEFAULT_COMPANY_DICTIONARIES: CompanyDictionaries = {
  orderSources: [
    { id: 'direct', label: 'Прямое обращение' },
    { id: 'website', label: 'Сайт' },
    { id: 'instagram_tg', label: 'Мессенджеры / Соцсети' },
    { id: 'marketplace', label: 'Маркетплейс' },
    { id: 'avito', label: 'Авито / Объявления' },
    { id: 'b2b', label: 'B2B / Партнёр' },
    { id: 'other', label: 'Другой канал' },
  ],
  orderStatuses: [
    { id: 'new', label: 'Новый', color: 'sky' },
    { id: 'confirmed', label: 'Подтверждён', color: 'teal' },
    { id: 'in_progress', label: 'В работе', color: 'amber' },
    { id: 'shipped', label: 'В доставке', color: 'indigo' },
    { id: 'completed', label: 'Выполнен', color: 'emerald' },
    { id: 'cancelled', label: 'Отменён', color: 'rose' },
  ],
  paymentStatuses: [
    { id: 'unpaid', label: 'Не оплачен', color: 'rose' },
    { id: 'prepaid_50', label: 'Предоплата 50%', color: 'amber' },
    { id: 'partial', label: 'Частично оплачен', color: 'amber' },
    { id: 'paid', label: 'Оплачен 100%', color: 'emerald' },
    { id: 'invoiced', label: 'Выставлен счёт', color: 'sky' },
    { id: 'refunded', label: 'Возврат', color: 'slate' },
  ],
  paymentMethods: [
    { id: 'cash', label: 'Наличные' },
    { id: 'card', label: 'Карта / перевод' },
    { id: 'bank_transfer', label: 'Безнал (Р/С)' },
    { id: 'marketplace', label: 'Через площадку' },
    { id: 'online', label: 'Онлайн-оплата' },
  ],
  expenseCategories: [
    { id: 'cogs', label: 'Закупка товаров / материалы' },
    { id: 'staff', label: 'Персонал и подрядчики' },
    { id: 'logistics', label: 'Доставка и логистика' },
    { id: 'marketing', label: 'Реклама и маркетинг' },
    { id: 'marketplace_fee', label: 'Комиссия площадки / эквайринг' },
    { id: 'packaging', label: 'Упаковка и расходники' },
    { id: 'rent', label: 'Аренда и сервисы' },
    { id: 'other', label: 'Прочие расходы' },
  ],
};

function resolveDictList(
  raw: DictionaryItem[] | undefined,
  fallback: DictionaryItem[]
): DictionaryItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }
  const seen = new Set<string>();
  const cleaned: DictionaryItem[] = [];
  for (const item of raw) {
    const id = String(item?.id ?? '').trim().slice(0, 64);
    const label = String(item?.label ?? '').trim().slice(0, 80);
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    cleaned.push({ id, label, color: item?.color });
  }
  return cleaned.length > 0 ? cleaned : fallback.map((item) => ({ ...item }));
}

export function resolveCompanyDictionaries(
  raw?: Partial<CompanyDictionaries>
): CompanyDictionaries {
  return {
    orderSources: resolveDictList(raw?.orderSources, DEFAULT_COMPANY_DICTIONARIES.orderSources),
    orderStatuses: resolveDictList(raw?.orderStatuses, DEFAULT_COMPANY_DICTIONARIES.orderStatuses),
    paymentStatuses: resolveDictList(
      raw?.paymentStatuses,
      DEFAULT_COMPANY_DICTIONARIES.paymentStatuses
    ),
    paymentMethods: resolveDictList(
      raw?.paymentMethods,
      DEFAULT_COMPANY_DICTIONARIES.paymentMethods
    ),
    expenseCategories: resolveDictList(
      raw?.expenseCategories,
      DEFAULT_COMPANY_DICTIONARIES.expenseCategories
    ),
  };
}

export function getDictionaryLabel(
  items: DictionaryItem[],
  id: string,
  fallbackMap?: Record<string, string>
): string {
  const match = items.find((i) => i.id === id);
  if (match) return match.label;
  if (fallbackMap && fallbackMap[id]) return fallbackMap[id];
  return id || '—';
}

export function getOrderStatusBadgeClass(items: DictionaryItem[], statusId: string): string {
  const match = items.find((i) => i.id === statusId);
  if (match?.color && DICTIONARY_COLOR_BADGE_CLASSES[match.color]) {
    return DICTIONARY_COLOR_BADGE_CLASSES[match.color];
  }
  return ORDER_STATUS_STYLES[statusId] || DICTIONARY_COLOR_BADGE_CLASSES.slate;
}

export function getPaymentStatusTextClass(items: DictionaryItem[], statusId: string): string {
  const match = items.find((i) => i.id === statusId);
  if (match?.color && DICTIONARY_COLOR_TEXT_CLASSES[match.color]) {
    return DICTIONARY_COLOR_TEXT_CLASSES[match.color];
  }
  return PAYMENT_STATUS_TEXT_COLOR[statusId] || DICTIONARY_COLOR_TEXT_CLASSES.slate;
}

export function formatTelegramOrderMessage(
  order: Order,
  company?: Company | null,
  expenses: ExpenseRecord[] = [],
  dictionaries?: CompanyDictionaries
): string {
  const safeOrder = normalizeOrderForUi(order);
  const metrics = computeOrderMetrics(safeOrder, expenses);
  const dicts = resolveCompanyDictionaries(dictionaries);
  const activeItems = safeOrder.items.filter((i) => (Number(i.quantity) || 0) > 0);
  const topItems = activeItems
    .slice(0, 8)
    .map((i) => `• ${i.name} — ${i.quantity} ${i.unit || 'шт.'} (${formatRub(i.price * i.quantity)})`)
    .join('\n');
  const moreCount = Math.max(0, activeItems.length - 8);

  const sourceLabel = getDictionaryLabel(dicts.orderSources, safeOrder.source, ORDER_SOURCE_LABELS);
  const payLabel = getDictionaryLabel(
    dicts.paymentStatuses,
    safeOrder.paymentStatus,
    PAYMENT_STATUS_LABELS
  );
  const statusLabel = getDictionaryLabel(dicts.orderStatuses, safeOrder.status, ORDER_STATUS_LABELS);

  return [
    `<b>${company?.name || 'BisFlow'} · Заказ №${safeOrder.orderNumber}</b>`,
    `Срок: <b>${formatDateRu(safeOrder.dueDate)} в ${safeOrder.dueTime || '—'}</b>`,
    `Адрес: ${safeOrder.address || 'Не указан'}`,
    `Клиент: ${safeOrder.clientName || 'Не указан'} (${safeOrder.contactName || '—'}, ${safeOrder.contactPhone || '—'})`,
    safeOrder.managerName
      ? `Менеджер: <b>${safeOrder.managerName}</b>${safeOrder.managerPhone ? ` (${safeOrder.managerPhone})` : ''}`
      : '',
    safeOrder.courierName
      ? `Исполнитель / курьер: <b>${safeOrder.courierName}</b>${safeOrder.courierPhone ? ` (${safeOrder.courierPhone})` : ''}`
      : '',
    `Канал: ${sourceLabel}${safeOrder.externalOrderId ? ` #${safeOrder.externalOrderId}` : ''}`,
    `Сумма: <b>${formatRub(metrics.revenue)}</b> | Оплата: <b>${payLabel}</b> (${formatRub(safeOrder.paidAmount)})`,
    `Статус: <b>${statusLabel}</b>`,
    topItems ? `\n<b>Состав заказа:</b>\n${topItems}${moreCount > 0 ? `\n...и ещё ${moreCount} поз.` : ''}` : '',
    safeOrder.internalNotes ? `\n<b>Комментарий для команды:</b> ${safeOrder.internalNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
