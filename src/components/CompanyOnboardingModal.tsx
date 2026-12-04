import React, { useEffect, useState } from 'react';
import { Building2, Check, Home, LogOut, X } from 'lucide-react';
import { CompanyIndustry, PlanId } from '../types';
import { INDUSTRY_LABELS, formatRub } from '../utils/calculations';
import { usePlatformPlans } from '../data/plans';

interface CompanyOnboardingModalProps {
  mode: 'fullscreen' | 'modal';
  userLogin?: string | null;
  userEmail?: string | null;
  defaultEmail?: string;
  defaultPlan?: PlanId;
  onCreate: (
    data: {
      name: string;
      industry: CompanyIndustry;
      plan: PlanId;
      phone: string;
      email: string;
      address: string;
      taxId: string;
      orderPrefix: string;
    },
    includeStarterProducts: boolean
  ) => Promise<void>;
  onClose?: () => void;
  onBackToLanding?: () => void;
  onLogout?: () => void;
}

const INDUSTRIES: CompanyIndustry[] = [
  'ecommerce',
  'retail',
  'production',
  'services',
  'wholesale',
  'other',
];

const INDUSTRY_DESCRIPTIONS: Record<CompanyIndustry, string> = {
  ecommerce: 'Продажи с сайта, соцсетей и маркетплейсов',
  retail: 'Шоурум, локальный магазин или точка выдачи',
  production: 'Изготовление изделий под заказ и мастерские',
  services: 'Выездные работы, ремонт, консалтинг, студии',
  wholesale: 'Партии товаров и отгрузки юрлицам',
  other: 'Любое другое направление малого бизнеса',
};

export const CompanyOnboardingModal: React.FC<CompanyOnboardingModalProps> = ({
  mode,
  userLogin,
  userEmail,
  defaultEmail = '',
  defaultPlan = 'start',
  onCreate,
  onClose,
  onBackToLanding,
  onLogout,
}) => {
  const plans = usePlatformPlans();
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState<CompanyIndustry>('ecommerce');
  const [plan, setPlan] = useState<PlanId>(defaultPlan);
  const [orderPrefix, setOrderPrefix] = useState('BF');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [address, setAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [includeStarterProducts, setIncludeStarterProducts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlan(defaultPlan);
  }, [defaultPlan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Введите название вашей компании');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreate(
        {
          name: cleanName,
          industry,
          plan,
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          taxId: taxId.trim(),
          orderPrefix: orderPrefix.trim().toUpperCase() || 'BF',
        },
        includeStarterProducts
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать компанию. Попробуйте снова.');
    } finally {
      setSubmitting(false);
    }
  };

  const formCard = (
    <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Настройте вашу компанию</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              В вашем аккаунте сразу откроются каталог товаров, заказы, клиенты, календарь и
              финансовый учёт.
            </p>
          </div>
        </div>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Название компании *
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Мастерская «Север» или ИП Смирнова"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Префикс заказов
            </label>
            <input
              type="text"
              maxLength={12}
              value={orderPrefix}
              onChange={(e) => setOrderPrefix(e.target.value.toUpperCase())}
              placeholder="BF"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            Сфера деятельности
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {INDUSTRIES.map((item) => {
              const selected = industry === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setIndustry(item)}
                  className={`p-3 rounded-lg border text-left transition-colors flex items-start justify-between gap-2 ${
                    selected
                      ? 'border-emerald-700 bg-emerald-50/60'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div>
                    <div
                      className={`text-xs font-semibold ${
                        selected ? 'text-emerald-950' : 'text-slate-900'
                      }`}
                    >
                      {INDUSTRY_LABELS[item]}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {INDUSTRY_DESCRIPTIONS[item]}
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            Тарифный план
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {plans.map((p) => {
              const selected = plan === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlan(p.id)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'border-emerald-700 bg-emerald-50/60'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-bold ${
                        selected ? 'text-emerald-950' : 'text-slate-900'
                      }`}
                    >
                      {p.name}
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                  </div>
                  <div className="mt-1 text-xs font-mono font-semibold tabular-nums text-slate-800">
                    {p.monthlyPrice === 0 ? '0 ₽ / навсегда' : `${formatRub(p.monthlyPrice)} / мес`}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {p.maxProducts === null ? 'Безлимит' : `До ${p.maxProducts}`} поз. ·{' '}
                    {p.maxOrdersPerMonth === null ? 'безлимит' : `до ${p.maxOrdersPerMonth}`}{' '}
                    заказов/мес · до {p.maxEmployees} сотр.
                    {p.allowTelegramAndIntegrations ? ' · Telegram' : ''}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Телефон компании (необязательно)
            </label>
            <input
              type="tel"
              maxLength={60}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+7 (999) 000-00-00"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Рабочий email (необязательно)
            </label>
            <input
              type="email"
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="orders@company.ru"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Адрес / город (для печатных бланков)
            </label>
            <input
              type="text"
              maxLength={400}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="г. Москва, ул. Примерная, д. 10"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ИНН / реквизиты (необязательно)
            </label>
            <input
              type="text"
              maxLength={64}
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="ИНН 7700000000"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={includeStarterProducts}
            onChange={(e) => setIncludeStarterProducts(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
          />
          <span className="text-xs text-slate-700 leading-relaxed">
            <span className="font-semibold text-slate-900">
              Добавить 3 примера товаров и услуг для выбранной сферы.
            </span>{' '}
            Вы сможете отредактировать или удалить их в любой момент.
          </span>
        </label>

        {error && (
          <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-md"
            >
              Отмена
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors"
          >
            {submitting ? 'Создаём компанию…' : 'Создать компанию и перейти в CRM'}
          </button>
        </div>
      </form>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
        <div className="my-6 w-full max-w-2xl">{formCard}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf9f6] flex flex-col">
      <header className="h-16 px-4 sm:px-6 border-b border-stone-200 bg-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
            BF
          </span>
          <span className="text-base font-bold text-slate-900">BisFlow</span>
        </div>
        <div className="flex items-center gap-3">
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md flex items-center gap-1.5"
            >
              <Home className="w-3.5 h-3.5" />
              На главную
            </button>
          )}
          {(userLogin || userEmail) && (
            <span className="hidden sm:inline text-xs font-mono text-slate-500 max-w-[200px] truncate">
              {userLogin ? `@${userLogin}` : userEmail}
            </span>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-md flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти
            </button>
          )}
        </div>
      </header>
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8">{formCard}</div>
    </div>
  );
};
