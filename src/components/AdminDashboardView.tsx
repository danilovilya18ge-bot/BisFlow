import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ExternalLink,
  Home,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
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
  PlanId,
  PlatformRole,
  SubscriptionStatus,
} from '../types';
import {
  BILLING_CYCLE_LABELS,
  PLAN_LABELS,
  PLATFORM_PLANS,
  SUBSCRIPTION_STATUS_LABELS,
} from '../data/plans';
import { formatDateRu, formatRub, INDUSTRY_LABELS } from '../utils/calculations';
import {
  adminCreateUser,
  adminDeleteUser,
  adminUpdateCompanySubscription,
  adminUpdateUser,
  changeOwnPassword,
  fetchAdminOverview,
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

  // User filters & modals
  const [userSearch, setUserSearch] = useState('');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newLogin, setNewLogin] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<PlatformRole>('user');
  const [creatingUser, setCreatingUser] = useState(false);

  const [resetUserTarget, setResetUserTarget] = useState<AdminUserSummary | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Admin own password modal
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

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

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      await adminCreateUser({
        login: newLogin.trim(),
        name: newName.trim() || newLogin.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
      });
      setShowCreateUser(false);
      setNewLogin('');
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('user');
      await loadOverview();
      onNotify('Пользователь создан', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось создать пользователя', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (user: AdminUserSummary) => {
    try {
      await adminUpdateUser(user.id, { active: !user.active });
      await loadOverview();
      onNotify(
        user.active ? `Пользователь ${user.login} заблокирован` : `Пользователь ${user.login} активирован`,
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка изменения статуса', 'error');
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserTarget || resetPasswordValue.length < 6) return;
    try {
      await adminUpdateUser(resetUserTarget.id, { password: resetPasswordValue });
      setResetUserTarget(null);
      setResetPasswordValue('');
      onNotify(`Пароль пользователя ${resetUserTarget.login} обновлён`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка смены пароля', 'error');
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

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPass(true);
    try {
      await changeOwnPassword(curPass, nextPass);
      setShowChangePassword(false);
      setCurPass('');
      setNextPass('');
      onNotify('Пароль администратора обновлён', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось изменить пароль', 'error');
    } finally {
      setChangingPass(false);
    }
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
              onClick={() => setShowChangePassword(true)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Пароль</span>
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
                {PLATFORM_PLANS.map((plan) => {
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
                {PLATFORM_PLANS.map((p) => (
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
                              {PLATFORM_PLANS.map((p) => (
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
              <button
                type="button"
                onClick={() => setShowCreateUser(true)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить пользователя
              </button>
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
                            <span
                              className={
                                u.role === 'platform_admin'
                                  ? 'font-semibold text-emerald-800'
                                  : 'text-slate-600'
                              }
                            >
                              {u.role === 'platform_admin' ? 'Владелец платформы' : 'Пользователь'}
                            </span>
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
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetUserTarget(u);
                                    setResetPasswordValue('');
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                                  title="Сменить пароль"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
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

        {/* TAB 3: PLANS OVERVIEW */}
        {tab === 'plans' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PLATFORM_PLANS.map((plan) => {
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
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                      <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                        {plan.monthlyPrice === 0
                          ? 'Бесплатно'
                          : `${formatRub(plan.monthlyPrice)}/мес`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{plan.audience}</p>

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
                      <div className="col-span-2 text-[11px] text-slate-500">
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
                  </div>

                  <ul className="mt-5 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    {plan.features.map((f) => (
                      <li key={f} className="leading-snug">
                        • {f}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create User Modal */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Новый пользователь платформы</h2>
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Логин *</label>
                <input
                  type="text"
                  required
                  value={newLogin}
                  onChange={(e) => setNewLogin(e.target.value)}
                  placeholder="shop_owner"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Имя</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Анна Петрова"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="anna@company.ru"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Пароль (от 6 симв.) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Роль</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as PlatformRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="user">Владелец компании</option>
                    <option value="platform_admin">Администратор</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="px-3.5 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  {creatingUser ? 'Создаём…' : 'Создать'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset User Password Modal */}
      {resetUserTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Сброс пароля: {resetUserTarget.login}
              </h2>
              <button
                type="button"
                onClick={() => setResetUserTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetUserPassword} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Новый пароль (минимум 6 символов)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoFocus
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetUserTarget(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  Обновить пароль
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Own Password Modal */}
      {showChangePassword && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Смена пароля {currentUser.login}</h2>
              <button
                type="button"
                onClick={() => setShowChangePassword(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPassword} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Текущий пароль
                </label>
                <input
                  type="password"
                  required
                  value={curPass}
                  onChange={(e) => setCurPass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Новый пароль (от 6 символов)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={nextPass}
                  onChange={(e) => setNextPass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={changingPass}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  {changingPass ? 'Сохраняем…' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
