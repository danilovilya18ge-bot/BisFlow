import { useSyncExternalStore } from 'react';
import type { BillingCycle, PlanDefinition, PlanId, SubscriptionStatus } from '../types.ts';

export const PLAN_IDS: PlanId[] = ['start', 'business', 'pro'];

export const DEFAULT_PLATFORM_PLANS: PlanDefinition[] = [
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
    highlighted: false,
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
    highlighted: false,
    features: [
      'Безлимит позиций в каталоге товаров и услуг',
      'Безлимит заказов в месяц',
      'До 20 сотрудников (менеджеры и исполнители)',
      'Telegram-уведомления и интеграции',
      'Все модули CRM, печать А4, Excel и гибкие справочники',
    ],
  },
];

function clonePlan(plan: PlanDefinition): PlanDefinition {
  return {
    ...plan,
    features: [...plan.features],
  };
}

export const PLATFORM_PLANS: PlanDefinition[] = DEFAULT_PLATFORM_PLANS.map(clonePlan);

export const PLAN_LABELS: Record<PlanId, string> = {
  start: PLATFORM_PLANS[0].name,
  business: PLATFORM_PLANS[1].name,
  pro: PLATFORM_PLANS[2].name,
};

let currentPlansSnapshot: PlanDefinition[] = PLATFORM_PLANS.map(clonePlan);
const planListeners = new Set<() => void>();

function emitPlansChange() {
  currentPlansSnapshot = PLATFORM_PLANS.map(clonePlan);
  for (const listener of planListeners) {
    listener();
  }
}

export function applyPlatformPlans(plans: PlanDefinition[]): void {
  const byId = new Map<PlanId, PlanDefinition>();
  for (const def of DEFAULT_PLATFORM_PLANS) {
    byId.set(def.id, clonePlan(def));
  }
  for (const p of plans) {
    if (p && PLAN_IDS.includes(p.id)) {
      byId.set(p.id, clonePlan(p));
    }
  }

  PLATFORM_PLANS.length = 0;
  for (const id of PLAN_IDS) {
    const item = byId.get(id)!;
    PLATFORM_PLANS.push(item);
    PLAN_LABELS[id] = item.name;
  }
  emitPlansChange();
}

export function applySinglePlatformPlan(plan: PlanDefinition): void {
  const idx = PLATFORM_PLANS.findIndex((p) => p.id === plan.id);
  if (idx >= 0) {
    PLATFORM_PLANS[idx] = clonePlan(plan);
    PLAN_LABELS[plan.id] = plan.name;
    emitPlansChange();
  }
}

export function getDefaultPlanDefinition(planId: PlanId): PlanDefinition {
  const found = DEFAULT_PLATFORM_PLANS.find((p) => p.id === planId) || DEFAULT_PLATFORM_PLANS[0];
  return clonePlan(found);
}

function subscribePlansStore(listener: () => void): () => void {
  planListeners.add(listener);
  return () => {
    planListeners.delete(listener);
  };
}

function getPlansSnapshot(): PlanDefinition[] {
  return currentPlansSnapshot;
}

export function usePlatformPlans(): PlanDefinition[] {
  return useSyncExternalStore(subscribePlansStore, getPlansSnapshot, getPlansSnapshot);
}

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Активна',
  trial: 'Триал 14 дней',
  past_due: 'Ожидает оплаты',
  suspended: 'Приостановлена',
};

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'За месяц',
  yearly: 'Годовая (−20%)',
};

export function getPlanDefinition(planId: PlanId): PlanDefinition {
  return PLATFORM_PLANS.find((p) => p.id === planId) || PLATFORM_PLANS[0];
}

export function getPlanMonthlyFee(planId: PlanId, billingCycle: BillingCycle = 'monthly'): number {
  const def = getPlanDefinition(planId);
  return billingCycle === 'yearly' ? def.yearlyMonthlyPrice : def.monthlyPrice;
}
