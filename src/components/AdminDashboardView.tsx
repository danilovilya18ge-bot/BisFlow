import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ExternalLink,
  Home,
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  AdminCompanySummary,
  AdminPlatformStats,
  AdminUserSummary,
  AuthUser,
  BillingCycle,
  PlanDefinition,
  PlanId,
  PlatformRole,
  SubscriptionStatus,
} from '../types';
import {
  BILLING_CYCLE_LABELS,
  getDefaultPlanDefinition,
  PLAN_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  usePlatformPlans,
} from '../data/plans';
import { formatDateRu, formatRub, INDUSTRY_LABELS } from '../utils/calculations';
import {
  adminDeleteUser,
  adminSavePlan,
  adminUpdateCompanySubscription,
  adminUpdateUser,
  fetchAdminOverview,
  requestPasswordReset,
} from '../utils/apiClient';

interface AdminDashboardViewProps {
  currentUser: AuthUser;
  onInspectCompany: (companyId: string) => void;
  onBackToLanding: () => void;
  onLogout: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type AdminTab = 'companies' | 'users' | 'plans';

const STATUS_TEXT_COLORS: Record<SubscriptionStatus, string> = {
  active: 'text-emerald-700',
  trial: 'text-sky-700',
  past_due: 'text-amber-700',
  suspended: 'text-rose-700',
};

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  onInspectCompany,
  onBackToLanding,
  onLogout,
  onNotify,
}) => {
  const plans = usePlatformPlans();
  const [tab, setTab] = useState<AdminTab>('companies');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<AdminPlatformStats | null>(null);
  const [companies, setCompanies] = useState<AdminCompanySummary[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);

  // Company filters
  const [companySearch, setCompanySearch] = useState('');
  const [planFilter, setPlanFilter] = useState<PlanId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [updatingCompanyId, setUpdatingCompanyId] = useState<string | null>(null);

  // User filters
  const [userSearch, setUserSearch] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Plan editor state
  const [editingPlan, setEditingPlan] = useState<PlanDefinition | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [planEditorError, setPlanEditorError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setStats(data.stats);
      setCompanies(data.companies);
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить статистику платформы');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    return companies.filter((c) => {
      if (planFilter !== 'all' && c.plan !== planFilter) return false;
      if (statusFilter !== 'all' && c.subscriptionStatus !== statusFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.ownerLogin || ''} ${c.ownerName || ''} ${c.ownerEmail} ${c.orderPrefix || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [companies, companySearch, planFilter, statusFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return `${u.login} ${u.name} ${u.email}`.toLowerCase().includes(q);
    });
  }, [users, userSearch]);

  const handleUpdateSubscription = async (
    companyId: string,
    patch: {
      plan?: PlanId;
      billingCycle?: BillingCycle;
      subscriptionStatus?: SubscriptionStatus;
    }
  ) => {
    setUpdatingCompanyId(companyId);
    try {
      await adminUpdateCompanySubscription(companyId, patch);
      await loadOverview();
      onNotify('Параметры тарифа компании обновлены', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка обновления подписки', 'error');
    } finally {
      setUpdatingCompanyId(null);
    }
  };

  const handleToggleUserActive = async (user: AdminUserSummary) => {
    setUpdatingUserId(user.id);
    try {
      await adminUpdateUser(user.id, { active: !user.active });
      await loadOverview();
      onNotify(
        user.active
          ? `Пользователь ${user.login} заблокирован`
          : `Пользователь ${user.login} активирован`,
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка изменения статуса', 'error');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleChangeUserRole = async (user: AdminUserSummary, role: PlatformRole) => {
    setUpdatingUserId(user.id);
    try {
      await adminUpdateUser(user.id, { role });
      await loadOverview();
      onNotify(`Роль пользователя ${user.login} обновлена`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка обновления роли', 'error');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      await adminDeleteUser(userId);
      setConfirmDeleteUserId(null);
      await loadOverview();
      onNotify('Пользователь и его компании удалены', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка удаления пользователя', 'error');
    }
  };

  const handleSendPasswordReset = async (user: AdminUserSummary) => {
    if (!user.email || !user.email.includes('@')) {
      onNotify('У этого пользователя не указан e-mail для сброса пароля', 'error');
      return;
    }
    setUpdatingUserId(user.id);
    try {
      const res = await requestPasswordReset(user.email);
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Не удалось отправить письмо со ссылкой сброса',
        'error'
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  const openPlanEditor = (plan: PlanDefinition) => {
    setPlanEditorError(null);
    setEditingPlan({
      ...plan,
      features: [...plan.features],
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setPlanEditorError(null);
    if (!editingPlan.name.trim()) {
      setPlanEditorError('Укажите название тарифа.');
      return;
    }
    if (!editingPlan.audience.trim()) {
      setPlanEditorError('Укажите описание тарифа.');
      return;
    }
    setSavingPlan(true);
    try {
      const saved = await adminSavePlan(editingPlan);
      setEditingPlan(null);
      await loadOverview();
      onNotify(`Тариф «${saved.name}» сохранён и обновлён на всей платформе`, 'success');
    } catch (err) {
      setPlanEditorError(err instanceof Error ? err.message : 'Не удалось сохранить тариф');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleResetEditingPlanToDefault = () => {
    if (!editingPlan) return;
    setPlanEditorError(null);
    setEditingPlan(getDefaultPlanDefinition(editingPlan.id));
  };

  const totalCompaniesCount = stats?.totalCompanies || 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToLanding}
              className="flex items-center gap-2 shrink-0 group"
              title="На главную страницу"
            >
              <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                BF
              </span>
              <span className="text-sm font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                BisFlow
              </span>
            </button>
            <span className="text-slate-300">/</span>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 truncate">
              <Shield className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate">Панель владельца платформы</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 mr-1">
              {currentUser.login} · {currentUser.name}
            </span>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Обновить</span>
            </button>
            <button
              type="button"
              onClick={onBackToLanding}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Сайт</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Управление платформой BisFlow
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Сводка по подключённым компаниям, активным тарифам, ежемесячной выручке подписок и
              учётным записям пользователей.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setTab('companies')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'companies'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Компании ({companies.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'users'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Пользователи ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('plans')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'plans'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Тарифы и MRR
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* KPI Cards */}
        {stats && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-medium text-slate-500">Подключённые компании</div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {stats.totalCompanies}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-2">
                  <span className="text-emerald-700 font-medium">
                    Активных: {stats.activeCompanies}
                  </span>
                  <span>·</span>
                  <span>Триал: {stats.trialCompanies}</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-medium text-slate-500">
                  Выручка по тарифам (MRR)
                </div>
                <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1.5">
                  {formatRub(stats.mrr)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                  ARR прогноз: {formatRub(stats.mrr * 12)} / год
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-medium text-slate-500">Пользователи платформы</div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {stats.totalUsers}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5">
                  Активных учётных записей: {stats.activeUsers}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-medium text-slate-500">
                  Суммарный оборот компаний (GMV)
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {formatRub(stats.totalGmv)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                  Проведено заказов: {stats.totalOrdersCount}
                </div>
              </div>
            </div>

            {/* Tariff Breakdown Strip */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <span className="font-semibold text-slate-800">Распределение по тарифам:</span>
                {plans.map((plan) => {
                  const count = stats.planDistribution[plan.id] || 0;
                  const pct =
                    totalCompaniesCount > 0 ? Math.round((count / totalCompaniesCount) * 100) : 0;
                  return (
                    <span key={plan.id} className="text-slate-600 font-mono tabular-nums">
                      <span className="font-sans font-semibold text-slate-900">{plan.name}:</span>{' '}
                      {count} ({pct}%)
                    </span>
                  );
                })}
              </div>

              {totalCompaniesCount > 0 && (
                <div className="w-full md:w-64 h-2.5 bg-slate-100 rounded-sm overflow-hidden flex shrink-0">
                  <div
                    className="bg-slate-400 h-full"
                    style={{
                      width: `${((stats.planDistribution.start || 0) / totalCompaniesCount) * 100}%`,
                    }}
                    title={`Старт: ${stats.planDistribution.start}`}
                  />
                  <div
                    className="bg-emerald-600 h-full"
                    style={{
                      width: `${((stats.planDistribution.business || 0) / totalCompaniesCount) * 100}%`,
                    }}
                    title={`Бизнес: ${stats.planDistribution.business}`}
                  />
                  <div
                    className="bg-slate-900 h-full"
                    style={{
                      width: `${((stats.planDistribution.pro || 0) / totalCompaniesCount) * 100}%`,
                    }}
                    title={`Профи: ${stats.planDistribution.pro}`}
                  />
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 1: COMPANIES */}
        {tab === 'companies' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={companySearch}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  placeholder="Поиск по названию компании, логину или email владельца…"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                />
              </div>
              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value as PlanId | 'all')}
                className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
              >
                <option value="all">Все тарифы</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    Тариф: {p.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as SubscriptionStatus | 'all')}
                className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
              >
                <option value="all">Все статусы подписки</option>
                {(Object.keys(SUBSCRIPTION_STATUS_LABELS) as SubscriptionStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {SUBSCRIPTION_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {loading && companies.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500">Загружаем компании…</div>
              ) : filteredCompanies.length === 0 ? (
                <div className="p-12 text-center">
                  <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-slate-800">Компании не найдены</div>
                  <p className="text-xs text-slate-500 mt-1">
                    Измените фильтры поиска или зарегистрируйте новую учётную запись.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Компания и отрасль</th>
                        <th className="py-2.5 px-3">Владелец</th>
                        <th className="py-2.5 px-3">Тариф</th>
                        <th className="py-2.5 px-3">Статус подписки</th>
                        <th className="py-2.5 px-3 text-right">Товары / Заказы</th>
                        <th className="py-2.5 px-3 text-right">Оборот (GMV)</th>
                        <th className="py-2.5 px-3 text-right">Чек тарифа</th>
                        <th className="py-2.5 px-4 text-right">Доступ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredCompanies.map((comp) => (
                        <tr key={comp.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{comp.name}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {INDUSTRY_LABELS[comp.industry]} · Префикс{' '}
                              <span className="font-mono">{comp.orderPrefix || 'BF'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-800">
                              {comp.ownerName || comp.ownerLogin}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              @{comp.ownerLogin || '—'} · {comp.ownerEmail}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <select
                              disabled={updatingCompanyId === comp.id}
                              value={comp.plan}
                              onChange={(e) =>
                                void handleUpdateSubscription(comp.id, {
                                  plan: e.target.value as PlanId,
                                })
                              }
                              className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded bg-white text-slate-800"
                            >
                              {plans.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {BILLING_CYCLE_LABELS[comp.billingCycle]}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <select
                              disabled={updatingCompanyId === comp.id}
                              value={comp.subscriptionStatus}
                              onChange={(e) =>
                                void handleUpdateSubscription(comp.id, {
                                  subscriptionStatus: e.target.value as SubscriptionStatus,
                                })
                              }
                              className={`px-2 py-1 text-xs font-semibold border border-slate-200 rounded bg-white ${STATUS_TEXT_COLORS[comp.subscriptionStatus]}`}
                            >
                              {(Object.keys(SUBSCRIPTION_STATUS_LABELS) as SubscriptionStatus[]).map(
                                (st) => (
                                  <option key={st} value={st} className="text-slate-900">
                                    {SUBSCRIPTION_STATUS_LABELS[st]}
                                  </option>
                                )
                              )}
                            </select>
                            {comp.subscriptionEndsAt && (
                              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                                до {formatDateRu(comp.subscriptionEndsAt)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {comp.productsCount} поз. / {comp.ordersCount} зак.
                            <div className="text-[10px] text-slate-400">
                              Клиентов: {comp.clientsCount}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">
                              {formatRub(comp.totalRevenue)}
                            </div>
                            <div className="text-[10px] text-emerald-700">
                              Оплачено: {formatRub(comp.paidRevenue)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-slate-900">
                            {comp.monthlyFee > 0 ? `${formatRub(comp.monthlyFee)}/мес` : '0 ₽'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectCompany(comp.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              Открыть CRM
                              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: USERS */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Поиск пользователя по логину, имени или email…"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md"
                />
              </div>
              <div className="text-[11px] text-slate-500 px-1 shrink-0">
                Новые пользователи сохраняются автоматически при регистрации в системе
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Логин и имя</th>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Роль</th>
                      <th className="py-2.5 px-3">Компании и тарифы</th>
                      <th className="py-2.5 px-3">Статус</th>
                      <th className="py-2.5 px-4 text-right">Управление</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredUsers.map((u) => {
                      const isSelf = u.id === currentUser.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4">
                            <div className="font-mono font-bold text-slate-900">{u.login}</div>
                            <div className="text-[11px] text-slate-500">{u.name}</div>
                          </td>
                          <td className="py-3 px-3 text-slate-600">{u.email || '—'}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isSelf ? (
                              <span className="font-semibold text-emerald-800">
                                Владелец платформы
                              </span>
                            ) : (
                              <select
                                disabled={updatingUserId === u.id}
                                value={u.role}
                                onChange={(e) =>
                                  void handleChangeUserRole(u, e.target.value as PlatformRole)
                                }
                                className="px-2 py-1 text-xs font-medium border border-slate-200 rounded bg-white text-slate-800"
                              >
                                <option value="user">Пользователь</option>
                                <option value="platform_admin">Владелец платформы</option>
                              </select>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {u.companiesCount > 0 ? (
                              <span className="text-slate-800 font-mono tabular-nums">
                                {u.companiesCount} комп. (
                                {u.plans.map((p) => PLAN_LABELS[p]).join(', ')})
                              </span>
                            ) : (
                              <span className="text-slate-400">Нет компаний</span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                u.active ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {u.active ? 'Активен' : 'Заблокирован'}
                            </span>
                            {u.lastLoginAt && (
                              <div className="text-[10px] text-slate-400 font-mono">
                                вход {formatDateRu(u.lastLoginAt.slice(0, 10))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteUserId === u.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteUser(u.id)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded hover:bg-rose-700"
                                >
                                  Удалить
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Отмена
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {u.email && u.email.includes('@') && (
                                  <button
                                    type="button"
                                    disabled={updatingUserId === u.id}
                                    onClick={() => void handleSendPasswordReset(u)}
                                    className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                                    title={`Отправить ссылку смены пароля на ${u.email}`}
                                  >
                                    <Mail className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={updatingUserId === u.id}
                                      onClick={() => void handleToggleUserActive(u)}
                                      className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded"
                                      title={u.active ? 'Заблокировать' : 'Разблокировать'}
                                    >
                                      {u.active ? (
                                        <UserX className="w-3.5 h-3.5" />
                                      ) : (
                                        <UserCheck className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(u.id)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                                      title="Удалить пользователя"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredUsers.length === 0 && (
                <div className="p-10 text-center text-xs text-slate-500">
                  <Users className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  Пользователи не найдены
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PLANS OVERVIEW & EDITOR */}
        {tab === 'plans' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-600">
              <span>
                Изменения цен, лимитов и списка возможностей сохраняются в базе и сразу применяются
                на главной странице, при регистрации компаний и в настройках подписок.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan) => {
                const planCompanies = companies.filter((c) => c.plan === plan.id);
                const activePaying = planCompanies.filter((c) => c.subscriptionStatus === 'active');
                const planMrr = planCompanies.reduce((sum, c) => sum + c.monthlyFee, 0);
                return (
                  <div
                    key={plan.id}
                    className={`bg-white border rounded-lg p-6 flex flex-col justify-between ${
                      plan.highlighted ? 'border-emerald-700' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                            {plan.highlighted && (
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                                Рекомендуемый
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">ID: {plan.id}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                            {plan.monthlyPrice === 0
                              ? 'Бесплатно'
                              : `${formatRub(plan.monthlyPrice)}/мес`}
                          </div>
                          {plan.monthlyPrice > 0 && (
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                              Год: {formatRub(plan.yearlyMonthlyPrice)}/мес
                            </div>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 mt-2">{plan.audience}</p>

                      <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <div className="text-slate-500">Всего компаний</div>
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                            {planCompanies.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">MRR тарифа</div>
                          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                            {formatRub(planMrr)}
                          </div>
                        </div>
                        <div className="col-span-2 text-[11px] text-slate-500 leading-relaxed">
                          Активных подписок: {activePaying.length} · Позиций:{' '}
                          {plan.maxProducts === null ? 'безлимит' : `до ${plan.maxProducts}`} ·
                          Заказов/мес:{' '}
                          {plan.maxOrdersPerMonth === null
                            ? 'безлимит'
                            : `до ${plan.maxOrdersPerMonth}`}{' '}
                          · Сотрудников: до {plan.maxEmployees} · Telegram и интеграции:{' '}
                          {plan.allowTelegramAndIntegrations ? 'да' : 'нет'}
                        </div>
                      </div>

                      <ul className="mt-5 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                        {plan.features.map((f, idx) => (
                          <li key={`${plan.id}-f-${idx}`} className="leading-snug">
                            • {f}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openPlanEditor(plan)}
                        className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Редактировать тариф
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Plan Editor Modal */}
      {editingPlan && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!savingPlan) setEditingPlan(null);
          }}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Редактирование тарифа «{editingPlan.name}»
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  Код тарифа: {editingPlan.id}
                </p>
              </div>
              <button
                type="button"
                disabled={savingPlan}
                onClick={() => setEditingPlan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md"
                aria-label="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {planEditorError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {planEditorError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Название тарифа *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={editingPlan.name}
                    onChange={(e) =>
                      setEditingPlan((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Макс. число сотрудников *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={editingPlan.maxEmployees}
                    onChange={(e) =>
                      setEditingPlan((prev) =>
                        prev
                          ? { ...prev, maxEmployees: Math.max(1, Number(e.target.value) || 1) }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Краткое описание (подзаголовок) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={editingPlan.audience}
                  onChange={(e) =>
                    setEditingPlan((prev) => (prev ? { ...prev, audience: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Цена за месяц, ₽ (0 = бесплатно)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    required
                    value={editingPlan.monthlyPrice}
                    onChange={(e) =>
                      setEditingPlan((prev) =>
                        prev
                          ? { ...prev, monthlyPrice: Math.max(0, Number(e.target.value) || 0) }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Цена при годовой оплате (₽/мес)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    required
                    value={editingPlan.yearlyMonthlyPrice}
                    onChange={(e) =>
                      setEditingPlan((prev) =>
                        prev
                          ? {
                              ...prev,
                              yearlyMonthlyPrice: Math.max(0, Number(e.target.value) || 0),
                            }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700">
                      Лимит позиций в каталоге
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingPlan.maxProducts === null}
                        onChange={(e) =>
                          setEditingPlan((prev) =>
                            prev ? { ...prev, maxProducts: e.target.checked ? null : 50 } : prev
                          )
                        }
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      Безлимит
                    </label>
                  </div>
                  {editingPlan.maxProducts !== null ? (
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      required
                      value={editingPlan.maxProducts}
                      onChange={(e) =>
                        setEditingPlan((prev) =>
                          prev
                            ? { ...prev, maxProducts: Math.max(1, Number(e.target.value) || 1) }
                            : prev
                        )
                      }
                      className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                    />
                  ) : (
                    <div className="text-xs font-medium text-emerald-700 py-1.5">
                      Без ограничений
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700">
                      Лимит заказов в месяц
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingPlan.maxOrdersPerMonth === null}
                        onChange={(e) =>
                          setEditingPlan((prev) =>
                            prev
                              ? { ...prev, maxOrdersPerMonth: e.target.checked ? null : 50 }
                              : prev
                          )
                        }
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      Безлимит
                    </label>
                  </div>
                  {editingPlan.maxOrdersPerMonth !== null ? (
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      required
                      value={editingPlan.maxOrdersPerMonth}
                      onChange={(e) =>
                        setEditingPlan((prev) =>
                          prev
                            ? {
                                ...prev,
                                maxOrdersPerMonth: Math.max(1, Number(e.target.value) || 1),
                              }
                            : prev
                        )
                      }
                      className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                    />
                  ) : (
                    <div className="text-xs font-medium text-emerald-700 py-1.5">
                      Без ограничений
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPlan.allowTelegramAndIntegrations}
                    onChange={(e) =>
                      setEditingPlan((prev) =>
                        prev
                          ? { ...prev, allowTelegramAndIntegrations: e.target.checked }
                          : prev
                      )
                    }
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  Telegram-уведомления и интеграции
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPlan.highlighted)}
                    onChange={(e) =>
                      setEditingPlan((prev) =>
                        prev ? { ...prev, highlighted: e.target.checked } : prev
                      )
                    }
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  Выделить тариф как рекомендуемый
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-800">
                    Пункты на карточке тарифа ({editingPlan.features.length}/20)
                  </label>
                  <button
                    type="button"
                    disabled={editingPlan.features.length >= 20}
                    onClick={() =>
                      setEditingPlan((prev) =>
                        prev ? { ...prev, features: [...prev.features, ''] } : prev
                      )
                    }
                    className="px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Добавить пункт
                  </button>
                </div>

                <div className="space-y-2">
                  {editingPlan.features.map((feat, idx) => (
                    <div key={`edit-feat-${idx}`} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={feat}
                        placeholder="Например: До 10 сотрудников"
                        onChange={(e) =>
                          setEditingPlan((prev) => {
                            if (!prev) return prev;
                            const next = [...prev.features];
                            next[idx] = e.target.value;
                            return { ...prev, features: next };
                          })
                        }
                        className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPlan((prev) => {
                            if (!prev) return prev;
                            return {
                              ...prev,
                              features: prev.features.filter((_, i) => i !== idx),
                            };
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                        title="Удалить пункт"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {editingPlan.features.length === 0 && (
                    <div className="text-xs text-slate-400 italic py-1">
                      Список пуст. Нажмите «Добавить пункт», чтобы указать возможности тарифа.
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={savingPlan}
                  onClick={handleResetEditingPlanToDefault}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Сбросить по умолчанию
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingPlan}
                    onClick={() => setEditingPlan(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={savingPlan}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingPlan ? 'Сохраняем…' : 'Сохранить тариф'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
