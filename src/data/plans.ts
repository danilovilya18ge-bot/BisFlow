import type { BillingCycle, PlanDefinition, PlanId, SubscriptionStatus } from '../types.ts';

export const PLATFORM_PLANS: PlanDefinition[] = [
  {
    id: 'start',
    name: 'Старт',
    audience: 'Для небольшого каталога и первых регулярных продаж',
    monthlyPrice: 0,
    yearlyMonthlyPrice: 0,
    maxCompanies: 1,
    maxProducts: 50,
    maxOrdersPerMonth: 10,
    maxEmployees: 1,
    allowTelegramAndIntegrations: false,
    features: [
      'До 50 позиций в каталоге товаров и услуг',
      'До 10 заказов в месяц',
      'До 1 сотрудника (менеджеры и исполнители)',
      'Заказы, клиенты, календарь, финансы и печать А4',
      'Импорт и экспорт каталога Excel, гибкие справочники',
    ],
  },
  {
    id: 'business',
    name: 'Бизнес',
    audience: 'Для растущего магазина, шоурума или мастерской',
    monthlyPrice: 1990,
    yearlyMonthlyPrice: 1590,
    maxCompanies: 1,
    maxProducts: 150,
    maxOrdersPerMonth: 50,
    maxEmployees: 10,
    allowTelegramAndIntegrations: true,
    highlighted: true,
    features: [
      'До 150 позиций в каталоге товаров и услуг',
      'До 50 заказов в месяц',
      'До 10 сотрудников (менеджеры и исполнители)',
      'Telegram-уведомления и интеграции',
      'Все модули CRM, печать А4, Excel и гибкие справочники',
    ],
  },
  {
    id: 'pro',
    name: 'Профи',
    audience: 'Для активных продаж без ограничений по объёму',
    monthlyPrice: 4990,
    yearlyMonthlyPrice: 3990,
    maxCompanies: 1,
    maxProducts: null,
    maxOrdersPerMonth: null,
    maxEmployees: 20,
    allowTelegramAndIntegrations: true,
    features: [
      'Безлимит позиций в каталоге товаров и услуг',
      'Безлимит заказов в месяц',
      'До 20 сотрудников (менеджеры и исполнители)',
      'Telegram-уведомления и интеграции',
      'Все модули CRM, печать А4, Excel и гибкие справочники',
    ],
  },
];

export const PLAN_LABELS: Record<PlanId, string> = {
  start: 'Старт',
  business: 'Бизнес',
  pro: 'Профи',
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Активна',
  trial: 'Триал 14 дней',
  past_due: 'Ожидает оплаты',
  suspended: 'Приостановлена',
};

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'Помесячно',
  yearly: 'Годовая (−20%)',
};

export function getPlanDefinition(planId: PlanId): PlanDefinition {
  return PLATFORM_PLANS.find((p) => p.id === planId) || PLATFORM_PLANS[0];
}

export function getPlanMonthlyFee(planId: PlanId, billingCycle: BillingCycle = 'monthly'): number {
  const def = getPlanDefinition(planId);
  return billingCycle === 'yearly' ? def.yearlyMonthlyPrice : def.monthlyPrice;
}
