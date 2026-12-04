import React, { useEffect, useMemo, useState } from 'react';
import {
  Save,
  Plus,
  Trash2,
  Check,
  Building2,
  Users,
  Truck,
  CreditCard,
  ListChecks,
  ArrowUp,
  ArrowDown,
  RotateCcw,
} from 'lucide-react';
import {
  AppSettings,
  BillingCycle,
  Company,
  CompanyDictionaries,
  CompanyIndustry,
  Courier,
  DictionaryColor,
  DictionaryItem,
  Manager,
  PlanId,
} from '../types';
import {
  DEFAULT_COMPANY_DICTIONARIES,
  DICTIONARY_COLOR_BADGE_CLASSES,
  formatDateRu,
  formatRub,
  INDUSTRY_LABELS,
  resolveCompanyDictionaries,
} from '../utils/calculations';
import {
  BILLING_CYCLE_LABELS,
  getPlanDefinition,
  getPlanMonthlyFee,
  PLAN_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  usePlatformPlans,
} from '../data/plans';

type DictionaryKey = keyof CompanyDictionaries;

const DICTIONARY_TABS: {
  key: DictionaryKey;
  label: string;
  description: string;
  supportsColor?: boolean;
  placeholder: string;
}[] = [
  {
    key: 'orderSources',
    label: 'Канал продаж',
    description: 'Источники заявок и заказов, которые отображаются в редакторе, фильтрах и аналитике.',
    placeholder: 'Например: Telegram-канал, Яндекс Карты, Рекомендация…',
  },
  {
    key: 'orderStatuses',
    label: 'Статус заказа',
    description: 'Этапы выполнения заказа в таблице, карточке и календаре.',
    supportsColor: true,
    placeholder: 'Например: На согласовании, Упакован, Ждёт курьера…',
  },
  {
    key: 'paymentStatuses',
    label: 'Оплата',
    description: 'Статусы оплаты заказов в реестре и печатных документах.',
    supportsColor: true,
    placeholder: 'Например: Предоплата 30%, Отсрочка 14 дней…',
  },
  {
    key: 'paymentMethods',
    label: 'Способ оплаты',
    description: 'Способы приёма платежей при регистрации предоплаты и доплат.',
    placeholder: 'Например: СБП по QR, Терминал, Расчётный счёт…',
  },
  {
    key: 'expenseCategories',
    label: 'Расходы',
    description: 'Категории расходов в карточке заказа и в финансовом журнале.',
    placeholder: 'Например: Налоги, Фотосъёмка, Таргет VK…',
  },
];

const COLOR_OPTIONS: { value: DictionaryColor; label: string }[] = [
  { value: 'sky', label: 'Голубой' },
  { value: 'teal', label: 'Бирюзовый' },
  { value: 'amber', label: 'Янтарный' },
  { value: 'indigo', label: 'Синий' },
  { value: 'emerald', label: 'Зелёный' },
  { value: 'rose', label: 'Красный' },
  { value: 'slate', label: 'Серый' },
];

interface SettingsViewProps {
  company: Company;
  settings: AppSettings;
  couriers: Courier[];
  onUpdateCompany: (
    patch: Partial<
      Pick<
        Company,
        'name' | 'industry' | 'phone' | 'email' | 'address' | 'taxId' | 'orderPrefix' | 'plan' | 'billingCycle'
      >
    >
  ) => Promise<void>;
  onDeleteCompany: (companyId: string) => Promise<void>;
  onSaveSettings: (settings: AppSettings) => Promise<void>;
  onCreateCourier: (data: Omit<Courier, 'id'>) => Promise<Courier>;
  onDeleteCourier: (courierId: string) => Promise<void>;
}

const INDUSTRIES: CompanyIndustry[] = [
  'ecommerce',
  'retail',
  'production',
  'services',
  'wholesale',
  'other',
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  company,
  settings,
  couriers,
  onUpdateCompany,
  onDeleteCompany,
  onSaveSettings,
  onCreateCourier,
  onDeleteCourier,
}) => {
  const plans = usePlatformPlans();
  const [name, setName] = useState(company.name);
  const [industry, setIndustry] = useState<CompanyIndustry>(company.industry);
  const [phone, setPhone] = useState(company.phone || '');
  const [email, setEmail] = useState(company.email || '');
  const [address, setAddress] = useState(company.address || '');
  const [taxId, setTaxId] = useState(company.taxId || '');
  const [orderPrefix, setOrderPrefix] = useState(company.orderPrefix || 'BF');
  const [savingCompany, setSavingCompany] = useState(false);
  const [companySaved, setCompanySaved] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [selectedBilling, setSelectedBilling] = useState<BillingCycle>(company.billingCycle || 'monthly');

  // Manager form
  const [mgrName, setMgrName] = useState('');
  const [mgrPhone, setMgrPhone] = useState('');
  const [mgrEmail, setMgrEmail] = useState('');

  // Courier form
  const [courName, setCourName] = useState('');
  const [courPhone, setCourPhone] = useState('');
  const [courVehicle, setCourVehicle] = useState('');
  const [employeeError, setEmployeeError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);

  // Customizable CRM dictionaries
  const resolvedDicts = useMemo(
    () => resolveCompanyDictionaries(settings.dictionaries),
    [settings.dictionaries]
  );
  const [dictDraft, setDictDraft] = useState<CompanyDictionaries>(resolvedDicts);
  const [activeDictTab, setActiveDictTab] = useState<DictionaryKey>('orderSources');
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemColor, setNewItemColor] = useState<DictionaryColor>('teal');
  const [savingDict, setSavingDict] = useState(false);

  useEffect(() => {
    setDictDraft(resolvedDicts);
  }, [resolvedDicts]);

  useEffect(() => {
    setName(company.name);
    setIndustry(company.industry);
    setPhone(company.phone || '');
    setEmail(company.email || '');
    setAddress(company.address || '');
    setTaxId(company.taxId || '');
    setOrderPrefix(company.orderPrefix || 'BF');
    setSelectedBilling(company.billingCycle || 'monthly');
    setConfirmDelete(false);
  }, [company]);

  const activeTabMeta =
    DICTIONARY_TABS.find((t) => t.key === activeDictTab) || DICTIONARY_TABS[0];
  const activeDictItems = dictDraft[activeDictTab] || [];

  const persistDictionaries = async (nextDicts: CompanyDictionaries) => {
    setDictDraft(nextDicts);
    setSavingDict(true);
    try {
      await onSaveSettings({
        ...settings,
        dictionaries: nextDicts,
      });
    } finally {
      setSavingDict(false);
    }
  };

  const handleAddDictionaryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newItemLabel.trim().slice(0, 80);
    if (!label) return;
    const newItem: DictionaryItem = {
      id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      ...(activeTabMeta.supportsColor ? { color: newItemColor } : {}),
    };
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: [...activeDictItems, newItem],
    };
    setNewItemLabel('');
    await persistDictionaries(nextDicts);
  };

  const handleRenameDictionaryItemLocal = (itemId: string, nextLabel: string) => {
    setDictDraft((prev) => ({
      ...prev,
      [activeDictTab]: prev[activeDictTab].map((item) =>
        item.id === itemId ? { ...item, label: nextLabel } : item
      ),
    }));
  };

  const handleCommitRename = async (itemId: string) => {
    const draftItem = activeDictItems.find((i) => i.id === itemId);
    const savedItem = resolvedDicts[activeDictTab].find((i) => i.id === itemId);
    if (!draftItem) return;
    const trimmed = draftItem.label.trim().slice(0, 80);
    if (!trimmed) {
      // Restore previous valid label
      if (savedItem) {
        handleRenameDictionaryItemLocal(itemId, savedItem.label);
      }
      return;
    }
    if (savedItem && savedItem.label === trimmed) return;
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: activeDictItems.map((item) =>
        item.id === itemId ? { ...item, label: trimmed } : item
      ),
    };
    await persistDictionaries(nextDicts);
  };

  const handleChangeItemColor = async (itemId: string, color: DictionaryColor) => {
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: activeDictItems.map((item) =>
        item.id === itemId ? { ...item, color } : item
      ),
    };
    await persistDictionaries(nextDicts);
  };

  const handleMoveDictionaryItem = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= activeDictItems.length) return;
    const list = [...activeDictItems];
    const [moved] = list.splice(index, 1);
    list.splice(target, 0, moved);
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: list,
    };
    await persistDictionaries(nextDicts);
  };

  const handleDeleteDictionaryItem = async (itemId: string) => {
    if (activeDictItems.length <= 1) return;
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: activeDictItems.filter((item) => item.id !== itemId),
    };
    await persistDictionaries(nextDicts);
  };

  const handleResetActiveDictionary = async () => {
    const nextDicts: CompanyDictionaries = {
      ...dictDraft,
      [activeDictTab]: DEFAULT_COMPANY_DICTIONARIES[activeDictTab].map((item) => ({ ...item })),
    };
    await persistDictionaries(nextDicts);
  };

  const currentPlanDef = getPlanDefinition(company.plan);
  const currentMonthlyFee = getPlanMonthlyFee(company.plan, company.billingCycle);
  const totalEmployees = (settings.managers || []).length + couriers.length;
  const employeeLimitReached = totalEmployees >= currentPlanDef.maxEmployees;

  const handleSelectPlan = async (planId: PlanId, cycle: BillingCycle) => {
    if (planId === company.plan && cycle === company.billingCycle) return;
    setSavingPlan(true);
    try {
      await onUpdateCompany({ plan: planId, billingCycle: cycle });
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingCompany(true);
    try {
      await onUpdateCompany({
        name: name.trim(),
        industry,
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        taxId: taxId.trim(),
        orderPrefix: orderPrefix.trim().toUpperCase() || 'BF',
      });
      setCompanySaved(true);
      window.setTimeout(() => setCompanySaved(false), 2500);
    } finally {
      setSavingCompany(false);
    }
  };

  const handleAddManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mgrName.trim()) return;
    setEmployeeError(null);
    const nextMgr: Manager = {
      id: `mgr-${Date.now()}`,
      name: mgrName.trim(),
      phone: mgrPhone.trim() || undefined,
      email: mgrEmail.trim() || undefined,
      active: true,
    };
    try {
      await onSaveSettings({
        ...settings,
        managers: [...(settings.managers || []), nextMgr],
      });
      setMgrName('');
      setMgrPhone('');
      setMgrEmail('');
    } catch (err) {
      setEmployeeError(err instanceof Error ? err.message : 'Не удалось добавить менеджера');
    }
  };

  const handleDeleteManager = async (mgrId: string) => {
    setEmployeeError(null);
    await onSaveSettings({
      ...settings,
      managers: (settings.managers || []).filter((m) => m.id !== mgrId),
    });
  };

  const handleAddCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courName.trim()) return;
    setEmployeeError(null);
    try {
      await onCreateCourier({
        name: courName.trim(),
        phone: courPhone.trim() || '—',
        vehicle: courVehicle.trim(),
        active: true,
      });
      setCourName('');
      setCourPhone('');
      setCourVehicle('');
    } catch (err) {
      setEmployeeError(err instanceof Error ? err.message : 'Не удалось добавить исполнителя');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Tariff & Subscription */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-4 h-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Тариф и подписка компании</h2>
              <p className="text-xs text-slate-500">
                Текущий план: <span className="font-semibold text-slate-800">{PLAN_LABELS[company.plan]}</span>
                {' · '}
                Статус: <span className="font-semibold text-emerald-700">{SUBSCRIPTION_STATUS_LABELS[company.subscriptionStatus]}</span>
                {company.subscriptionEndsAt && (
                  <> · Действует до {formatDateRu(company.subscriptionEndsAt)}</>
                )}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 self-start sm:self-auto">
            {(['monthly', 'yearly'] as BillingCycle[]).map((cycle) => (
              <button
                key={cycle}
                type="button"
                disabled={savingPlan}
                onClick={() => {
                  setSelectedBilling(cycle);
                  if (company.plan !== 'start') {
                    void handleSelectPlan(company.plan, cycle);
                  }
                }}
                className={`px-3 py-1.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                  selectedBilling === cycle
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cycle === 'yearly' ? 'За год (−20%)' : 'За месяц'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {plans.map((plan) => {
            const isCurrent = company.plan === plan.id;
            const fee = selectedBilling === 'yearly' ? plan.yearlyMonthlyPrice : plan.monthlyPrice;
            return (
              <div
                key={plan.id}
                className={`rounded-lg border p-4 flex flex-col justify-between gap-3 ${
                  isCurrent ? 'border-emerald-700 bg-emerald-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{plan.name}</span>
                    {isCurrent && (
                      <span className="text-[11px] font-semibold text-emerald-700">Активен</span>
                    )}
                  </div>
                  <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                    {fee === 0 ? '0 ₽' : `${formatRub(fee)} / мес`}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{plan.audience}</p>
                  <ul className="mt-3 space-y-1 text-[11px] text-slate-600">
                    <li>
                      Позиций в каталоге:{' '}
                      <span className="font-semibold text-slate-800">
                        {plan.maxProducts === null ? 'безлимит' : `до ${plan.maxProducts}`}
                      </span>
                    </li>
                    <li>
                      Заказов в месяц:{' '}
                      <span className="font-semibold text-slate-800">
                        {plan.maxOrdersPerMonth === null
                          ? 'безлимит'
                          : `до ${plan.maxOrdersPerMonth}`}
                      </span>
                    </li>
                    <li>
                      Сотрудников:{' '}
                      <span className="font-semibold text-slate-800">
                        до {plan.maxEmployees}
                      </span>
                    </li>
                    <li>
                      Telegram и интеграции:{' '}
                      <span
                        className={`font-semibold ${
                          plan.allowTelegramAndIntegrations ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {plan.allowTelegramAndIntegrations ? 'включено' : 'не включено'}
                      </span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent || savingPlan}
                  onClick={() => void handleSelectPlan(plan.id, selectedBilling)}
                  className={`w-full py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-emerald-100 text-emerald-900 cursor-default'
                      : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50'
                  }`}
                >
                  {isCurrent ? 'Текущий тариф' : savingPlan ? 'Обновляем…' : `Перейти на «${plan.name}»`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
          <span>
            Расчётный платёж ({BILLING_CYCLE_LABELS[company.billingCycle]}):{' '}
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {currentMonthlyFee === 0 ? 'Бесплатно' : `${formatRub(currentMonthlyFee)} / мес`}
            </span>
          </span>
          <span>
            Лимиты плана:{' '}
            {currentPlanDef.maxProducts === null
              ? 'каталог безлимит'
              : `до ${currentPlanDef.maxProducts} позиций`}{' '}
            ·{' '}
            {currentPlanDef.maxOrdersPerMonth === null
              ? 'заказов безлимит'
              : `до ${currentPlanDef.maxOrdersPerMonth} заказов/мес`}{' '}
            · до {currentPlanDef.maxEmployees} сотр.
            {currentPlanDef.allowTelegramAndIntegrations ? ' · Telegram и интеграции' : ''}
          </span>
        </div>
      </div>

      {/* Company Profile */}
      <form
        onSubmit={handleSaveCompany}
        className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Профиль и реквизиты компании</h2>
              <p className="text-xs text-slate-500">
                Используются в печатных бланках заказов и уведомлениях
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingCompany}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60"
          >
            {companySaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savingCompany ? 'Сохранение...' : companySaved ? 'Сохранено' : 'Сохранить'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Название компании *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Сфера деятельности
            </label>
            <select
              value={industry}
              onChange={(e) => setIndustry(e.target.value as CompanyIndustry)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-teal-700"
            >
              {INDUSTRIES.map((ind) => (
                <option key={ind} value={ind}>
                  {INDUSTRY_LABELS[ind]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Телефон</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Префикс номеров заказов
            </label>
            <input
              type="text"
              maxLength={10}
              value={orderPrefix}
              onChange={(e) => setOrderPrefix(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-200 rounded-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Адрес офиса / склада
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ИНН / реквизиты</label>
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
        </div>
      </form>

      {/* Customizable CRM Dictionaries */}
      <div
        id="dictionaries-section"
        className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4 scroll-mt-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <ListChecks className="w-4 h-4 text-teal-700 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Справочники и списки CRM</h2>
              <p className="text-xs text-slate-500">
                Настройте каналы продаж, статусы заказов, оплаты, способы оплаты и категории
                расходов под процессы вашей компании
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={savingDict}
            onClick={() => void handleResetActiveDictionary()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить список</span>
          </button>
        </div>

        {/* 5 Dictionary Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-md">
          {DICTIONARY_TABS.map((tab) => {
            const active = tab.key === activeDictTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveDictTab(tab.key);
                  setNewItemLabel('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}{' '}
                <span className="text-[11px] font-mono text-slate-400">
                  {(dictDraft[tab.key] || []).length}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500">{activeTabMeta.description}</p>

        {/* Add New Item Form */}
        <form
          onSubmit={handleAddDictionaryItem}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            maxLength={80}
            value={newItemLabel}
            onChange={(e) => setNewItemLabel(e.target.value)}
            placeholder={activeTabMeta.placeholder}
            className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
          />
          {activeTabMeta.supportsColor && (
            <select
              value={newItemColor}
              onChange={(e) => setNewItemColor(e.target.value as DictionaryColor)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              {COLOR_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  Цвет: {c.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={savingDict || !newItemLabel.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить</span>
          </button>
        </form>

        {/* Editable Items List */}
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
          {activeDictItems.map((item, idx) => {
            const colorKey: DictionaryColor = item.color || 'slate';
            const badgeClass =
              DICTIONARY_COLOR_BADGE_CLASSES[colorKey] || DICTIONARY_COLOR_BADGE_CLASSES.slate;
            return (
              <div
                key={item.id}
                className="px-3 py-2.5 bg-white flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <span className="text-[11px] font-mono text-slate-400 w-5 text-center shrink-0">
                  {idx + 1}
                </span>

                {activeTabMeta.supportsColor && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full border shrink-0 ${badgeClass}`}
                    aria-hidden="true"
                  />
                )}

                <input
                  type="text"
                  maxLength={80}
                  value={item.label}
                  onChange={(e) => handleRenameDictionaryItemLocal(item.id, e.target.value)}
                  onBlur={() => void handleCommitRename(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs font-medium text-slate-900 border border-transparent hover:border-slate-200 focus:border-teal-700 focus:bg-slate-50/40 rounded focus:outline-none"
                />

                {activeTabMeta.supportsColor && (
                  <select
                    value={colorKey}
                    disabled={savingDict}
                    onChange={(e) =>
                      void handleChangeItemColor(item.id, e.target.value as DictionaryColor)
                    }
                    className="px-2 py-1 text-[11px] border border-slate-200 rounded bg-white text-slate-700"
                    aria-label="Цвет статуса"
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-0.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    disabled={savingDict || idx === 0}
                    onClick={() => void handleMoveDictionaryItem(idx, -1)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 rounded hover:bg-slate-100"
                    title="Выше"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={savingDict || idx === activeDictItems.length - 1}
                    onClick={() => void handleMoveDictionaryItem(idx, 1)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 rounded hover:bg-slate-100"
                    title="Ниже"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={savingDict || activeDictItems.length <= 1}
                    onClick={() => void handleDeleteDictionaryItem(item.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-700 disabled:opacity-30 rounded hover:bg-rose-50"
                    title={
                      activeDictItems.length <= 1
                        ? 'В списке должен остаться минимум один пункт'
                        : 'Удалить пункт'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="text-[11px] text-slate-400">
          Изменения сохраняются автоматически. Чтобы переименовать пункт, отредактируйте название и
          нажмите Enter.
        </div>
      </div>

      {/* Managers & Couriers */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-slate-800">
            Сотрудники компании (менеджеры и исполнители):{' '}
            <span className="font-mono tabular-nums">
              {totalEmployees} из {currentPlanDef.maxEmployees}
            </span>
          </div>
          {employeeLimitReached && (
            <span className="text-[11px] text-amber-800">
              Достигнут лимит сотрудников по тарифу «{currentPlanDef.name}»
            </span>
          )}
        </div>

        {employeeError && (
          <div className="px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {employeeError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="w-4 h-4 text-teal-700" />
              <span>Менеджеры ({(settings.managers || []).length})</span>
            </div>

            <form onSubmit={handleAddManager} className="space-y-2.5">
              <input
                type="text"
                value={mgrName}
                onChange={(e) => setMgrName(e.target.value)}
                placeholder="Имя менеджера"
                disabled={employeeLimitReached}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  value={mgrPhone}
                  onChange={(e) => setMgrPhone(e.target.value)}
                  placeholder="Телефон"
                  disabled={employeeLimitReached}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
                />
                <input
                  type="email"
                  value={mgrEmail}
                  onChange={(e) => setMgrEmail(e.target.value)}
                  placeholder="Email"
                  disabled={employeeLimitReached}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
              <button
                type="submit"
                disabled={employeeLimitReached}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить менеджера</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {(settings.managers || []).map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {[m.phone, m.email].filter(Boolean).join(' · ') || 'Без контактов'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteManager(m.id)}
                    className="p-1 text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Truck className="w-4 h-4 text-teal-700" />
              <span>Курьеры и исполнители ({couriers.length})</span>
            </div>

            <form onSubmit={handleAddCourier} className="space-y-2.5">
              <input
                type="text"
                value={courName}
                onChange={(e) => setCourName(e.target.value)}
                placeholder="Имя курьера или мастера"
                disabled={employeeLimitReached}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  value={courPhone}
                  onChange={(e) => setCourPhone(e.target.value)}
                  placeholder="Телефон"
                  disabled={employeeLimitReached}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
                />
                <input
                  type="text"
                  value={courVehicle}
                  onChange={(e) => setCourVehicle(e.target.value)}
                  placeholder="Транспорт / специализация"
                  disabled={employeeLimitReached}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
              <button
                type="submit"
                disabled={employeeLimitReached}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить исполнителя</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {couriers.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {[c.phone, c.vehicle].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteCourier(c.id)}
                    className="p-1 text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-white border border-rose-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-sm font-bold text-rose-900">Удаление компании</div>
          <p className="text-xs text-slate-600 mt-0.5">
            Удалит рабочее пространство и данные компании «{company.name}» из вашего аккаунта.
          </p>
        </div>
        {confirmDelete ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => void onDeleteCompany(company.id)}
              className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700"
            >
              Подтвердить удаление
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 shrink-0 self-start sm:self-auto"
          >
            Удалить компанию
          </button>
        )}
      </div>
    </div>
  );
};
