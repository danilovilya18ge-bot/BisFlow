import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Package,
  Calendar as CalendarIcon,
  Users,
  BarChart3,
  Settings,
  Plug,
  Plus,
  Menu,
  X,
  Check,
  AlertCircle,
  LogOut,
  Building2,
  Home,
  Shield,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import {
  AppSettings,
  AuthUser,
  Client,
  Company,
  CompanyDatabaseState,
  CompanyIndustry,
  Courier,
  ExpenseRecord,
  Order,
  PlanId,
  Product,
} from './types';
import {
  formatTelegramOrderMessage,
  INDUSTRY_LABELS,
  resolveCompanyDictionaries,
} from './utils/calculations';
import { getPlanDefinition, PLAN_LABELS, usePlatformPlans } from './data/plans';
import {
  addExpenseApi,
  addSyncLogApi,
  batchImportProductsApi,
  changeOwnPassword,
  createCompanyApi,
  createCourierApi,
  deleteClientApi,
  deleteCompanyApi,
  deleteCourierApi,
  deleteExpenseApi,
  deleteOrderApi,
  deleteProductApi,
  fetchCompanyDataApi,
  fetchMyCompanies,
  loginWithPassword,
  registerAccount,
  requestPasswordReset,
  saveClientApi,
  saveOrderApi,
  saveProductApi,
  saveSettingsApi,
  sendTelegramApi,
  signOutCurrentUser,
  subscribePlatformPlans,
  syncSignedInUserProfile,
  updateCompanyApi,
} from './utils/apiClient';
import { LandingPage } from './components/LandingPage';
import { AuthModal, AuthModalMode } from './components/AuthModal';
import { CompanyOnboardingModal } from './components/CompanyOnboardingModal';
import { AdminDashboardView } from './components/AdminDashboardView';

const OrdersView = lazy(() =>
  import('./components/OrdersView').then((m) => ({ default: m.OrdersView }))
);
const ProductsCatalogView = lazy(() =>
  import('./components/ProductsCatalogView').then((m) => ({ default: m.ProductsCatalogView }))
);
const OrderEditorView = lazy(() =>
  import('./components/OrderEditorView').then((m) => ({ default: m.OrderEditorView }))
);
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const ClientsView = lazy(() =>
  import('./components/ClientsView').then((m) => ({ default: m.ClientsView }))
);
const FinanceAnalyticsView = lazy(() =>
  import('./components/FinanceAnalyticsView').then((m) => ({ default: m.FinanceAnalyticsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const IntegrationsView = lazy(() =>
  import('./components/IntegrationsView').then((m) => ({ default: m.IntegrationsView }))
);
const PrintEstimateModal = lazy(() =>
  import('./components/PrintEstimateModal').then((m) => ({ default: m.PrintEstimateModal }))
);

type NavTab =
  | 'orders'
  | 'products'
  | 'calendar'
  | 'clients'
  | 'finance'
  | 'settings'
  | 'integrations';

const DEFAULT_APP_SETTINGS: AppSettings = {
  telegram: {
    botToken: '',
    chatId: '',
    enabled: false,
    notifyOnNewOrder: true,
    notifyOnPaymentChange: true,
    notifyDailyDigest: false,
  },
  crms: [],
  paymentSyncProvider: 'manual_crm',
  paymentSyncAuto: false,
  managers: [],
};

const EMPTY_COMPANY_STATE: CompanyDatabaseState = {
  products: [],
  orders: [],
  clients: [],
  couriers: [],
  expenses: [],
  settings: { ...DEFAULT_APP_SETTINGS },
  syncLogs: [],
};

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function generateNextOrderNumber(prefix: string, orders: Order[]): string {
  const cleanPrefix = (prefix || 'BF').trim().toUpperCase() || 'BF';
  let maxNum = 1000;
  for (const o of orders) {
    const match = String(o.orderNumber || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum && n < 999999) {
        maxNum = n;
      }
    }
  }
  return `${cleanPrefix}-${maxNum + 1}`;
}

export function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showLanding, setShowLanding] = useState(true);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: AuthModalMode;
    plan?: PlanId;
  }>({ open: false, mode: 'login' });
  const [preferredPlan, setPreferredPlan] = useState<PlanId>('start');
  const initialAuthHandledRef = useRef(false);

  // Platform admin inspecting a specific company
  const [inspectedCompanyId, setInspectedCompanyId] = useState<string | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [companiesLoaded, setCompaniesLoaded] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);

  const [companyData, setCompanyData] = useState<CompanyDatabaseState>(EMPTY_COMPANY_STATE);
  const [companyDataLoaded, setCompanyDataLoaded] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('orders');
  const [editingOrder, setEditingOrder] = useState<{ order: Order; isNew: boolean } | null>(null);
  const [printState, setPrintState] = useState<{
    order: Order;
    mode: 'client' | 'internal';
  } | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3800);
    },
    []
  );

  // Persist user sessions across reloads via Firebase Auth + Firestore /users/{uid}
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthReady(true);
        initialAuthHandledRef.current = true;
        return;
      }
      void (async () => {
        try {
          const profile = await syncSignedInUserProfile(fbUser);
          setCurrentUser(profile);
          if (!initialAuthHandledRef.current) {
            setShowLanding(false);
          }
        } catch (err) {
          setCurrentUser(null);
          showToast(
            err instanceof Error ? err.message : 'Не удалось загрузить профиль пользователя',
            'error'
          );
        } finally {
          initialAuthHandledRef.current = true;
          setAuthReady(true);
        }
      })();
    });
    return () => unsubscribe();
  }, [showToast]);

  const platformPlans = usePlatformPlans();

  useEffect(() => {
    return subscribePlatformPlans();
  }, []);

  const loadCompanies = useCallback(
    async (preferredCompanyId?: string | null) => {
      setCompaniesLoaded(false);
      try {
        const list = await fetchMyCompanies();
        setCompanies(list);
        setActiveCompanyId((prev) => {
          if (preferredCompanyId && list.some((c) => c.id === preferredCompanyId)) {
            return preferredCompanyId;
          }
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Не удалось загрузить список компаний',
          'error'
        );
      } finally {
        setCompaniesLoaded(true);
      }
    },
    [showToast]
  );

  const refreshCompanyData = useCallback(
    async (companyId: string, showSpinner = false) => {
      if (showSpinner) setCompanyDataLoaded(false);
      try {
        const data = await fetchCompanyDataApi(companyId);
        setCompanyData(data);
        setCompanyDataLoaded(true);
      } catch (err) {
        setCompanyDataLoaded(true);
        showToast(
          err instanceof Error ? err.message : 'Не удалось загрузить данные компании',
          'error'
        );
      }
    },
    [showToast]
  );

  const isAdminInspecting =
    currentUser?.role === 'platform_admin' && Boolean(inspectedCompanyId);

  const effectiveCompanyId = isAdminInspecting ? inspectedCompanyId : activeCompanyId;

  const activeCompany = useMemo(
    () => companies.find((c) => c.id === effectiveCompanyId) || (!isAdminInspecting ? companies[0] : null) || null,
    [companies, effectiveCompanyId, isAdminInspecting]
  );

  const allowIntegrations = useMemo(() => {
    if (!activeCompany) return false;
    const matched = platformPlans.find((p) => p.id === activeCompany.plan);
    return matched ? matched.allowTelegramAndIntegrations : getPlanDefinition(activeCompany.plan).allowTelegramAndIntegrations;
  }, [activeCompany, platformPlans]);

  useEffect(() => {
    if (!allowIntegrations && activeTab === 'integrations') {
      setActiveTab('settings');
    }
  }, [allowIntegrations, activeTab]);

  // Load companies whenever user logs in or admin inspects a company
  useEffect(() => {
    if (!currentUser) {
      setCompanies([]);
      setCompaniesLoaded(false);
      setActiveCompanyId(null);
      setInspectedCompanyId(null);
      setCompanyData(EMPTY_COMPANY_STATE);
      setCompanyDataLoaded(false);
      return;
    }
    if (currentUser.role === 'user') {
      void loadCompanies();
    } else if (currentUser.role === 'platform_admin' && inspectedCompanyId) {
      void loadCompanies(inspectedCompanyId);
    }
  }, [currentUser, inspectedCompanyId, loadCompanies]);

  // Load active company data
  useEffect(() => {
    if (!currentUser || !activeCompany) {
      setCompanyData(EMPTY_COMPANY_STATE);
      setCompanyDataLoaded(false);
      return;
    }
    if (currentUser.role === 'platform_admin' && !inspectedCompanyId) {
      return;
    }
    void refreshCompanyData(activeCompany.id, true);
  }, [currentUser, activeCompany?.id, inspectedCompanyId, refreshCompanyData]);

  const handleOpenAuth = useCallback((mode: AuthModalMode, plan?: PlanId) => {
    if (plan) setPreferredPlan(plan);
    setAuthModal({ open: true, mode, plan: plan || 'start' });
  }, []);

  const handleOpenDictionaries = useCallback(() => {
    setEditingOrder(null);
    setActiveTab('settings');
    setMobileNavOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById('dictionaries-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  }, []);

  const handleLogin = useCallback(
    async (login: string, password: string) => {
      const user = await loginWithPassword(login, password);
      setCurrentUser(user);
      setAuthModal((prev) => ({ ...prev, open: false }));
      setInspectedCompanyId(null);
      setEditingOrder(null);
      setActiveTab('orders');
      setShowLanding(false);
      showToast(
        user.role === 'platform_admin'
          ? 'Вход выполнен: панель владельца платформы'
          : `Добро пожаловать, ${user.name}`,
        'success'
      );
    },
    [showToast]
  );

  const handleRegister = useCallback(
    async (input: {
      login: string;
      password: string;
      name: string;
      email?: string;
      preferredPlan?: PlanId;
    }) => {
      if (input.preferredPlan) setPreferredPlan(input.preferredPlan);
      const user = await registerAccount({
        login: input.login,
        password: input.password,
        name: input.name,
        email: input.email,
      });
      setCurrentUser(user);
      setAuthModal((prev) => ({ ...prev, open: false }));
      setInspectedCompanyId(null);
      setEditingOrder(null);
      setActiveTab('orders');
      setShowLanding(false);
      showToast('Аккаунт создан и сохранён. Теперь добавьте вашу компанию.', 'success');
    },
    [showToast]
  );

  const handleLogout = useCallback(() => {
    void signOutCurrentUser().catch(() => undefined);
    setCurrentUser(null);
    setCompanies([]);
    setCompaniesLoaded(false);
    setActiveCompanyId(null);
    setInspectedCompanyId(null);
    setCompanyData(EMPTY_COMPANY_STATE);
    setCompanyDataLoaded(false);
    setEditingOrder(null);
    setPrintState(null);
    setMobileNavOpen(false);
    setShowLanding(true);
    showToast('Вы вышли из аккаунта', 'info');
  }, [showToast]);

  const [pwdResetSending, setPwdResetSending] = useState(false);

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSaving(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setPasswordModalOpen(false);
      showToast('Пароль успешно изменён', 'success');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Не удалось изменить пароль');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleSendOwnPasswordReset = async () => {
    if (!currentUser?.email || !currentUser.email.includes('@')) return;
    setPwdError(null);
    setPwdResetSending(true);
    try {
      const res = await requestPasswordReset(currentUser.email);
      setPasswordModalOpen(false);
      showToast(res.message, 'success');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Не удалось отправить ссылку сброса');
    } finally {
      setPwdResetSending(false);
    }
  };

  const handleCreateCompany = useCallback(
    async (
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
    ) => {
      if (!currentUser) return;
      const created = await createCompanyApi({
        ...data,
        includeStarterProducts,
      });
      await loadCompanies(created.id);
      setEditingOrder(null);
      setActiveTab('orders');
      setShowLanding(false);
      showToast(`Компания «${created.name}» создана`, 'success');
    },
    [currentUser, loadCompanies, showToast]
  );

  const handleUpdateCompany = useCallback(
    async (
      patch: Partial<
        Pick<
          Company,
          | 'name'
          | 'industry'
          | 'phone'
          | 'email'
          | 'address'
          | 'taxId'
          | 'orderPrefix'
          | 'plan'
          | 'billingCycle'
        >
      >
    ) => {
      if (!activeCompany) return;
      const updated = await updateCompanyApi(activeCompany.id, patch);
      setCompanies((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(
        patch.plan || patch.billingCycle
          ? `Тариф обновлён: ${PLAN_LABELS[updated.plan]}`
          : 'Профиль компании обновлён',
        'success'
      );
    },
    [activeCompany, showToast]
  );

  const handleDeleteCompany = useCallback(
    async (companyId: string) => {
      await deleteCompanyApi(companyId);
      setEditingOrder(null);
      setActiveTab('orders');
      if (isAdminInspecting) {
        setInspectedCompanyId(null);
      } else {
        await loadCompanies();
      }
      showToast('Компания удалена', 'info');
    },
    [isAdminInspecting, loadCompanies, showToast]
  );

  const handleSaveProduct = useCallback(
    async (product: Product, isCreate: boolean) => {
      if (!activeCompany) return;
      await saveProductApi(activeCompany.id, product);
      await refreshCompanyData(activeCompany.id);
      showToast(isCreate ? 'Позиция добавлена в каталог' : 'Позиция обновлена', 'success');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleDeleteProduct = useCallback(
    async (productId: string) => {
      if (!activeCompany) return;
      await deleteProductApi(activeCompany.id, productId);
      await refreshCompanyData(activeCompany.id);
      showToast('Позиция удалена', 'info');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleBatchImportProducts = useCallback(
    async (items: Partial<Omit<Product, 'id'>>[]) => {
      if (!activeCompany) {
        return { imported: 0, added: 0, updated: 0, unchanged: 0, skippedByLimit: 0 };
      }
      const result = await batchImportProductsApi(activeCompany.id, items);
      await refreshCompanyData(activeCompany.id);
      const parts: string[] = [];
      if (result.added > 0) parts.push(`добавлено: ${result.added}`);
      if (result.updated > 0) parts.push(`обновлено: ${result.updated}`);
      if (result.unchanged > 0) parts.push(`без изменений: ${result.unchanged}`);
      if (result.skippedByLimit > 0) parts.push(`лимит тарифа: ${result.skippedByLimit}`);
      showToast(
        parts.length > 0 ? `Импорт Excel завершён (${parts.join(', ')})` : 'Новых позиций не найдено',
        result.skippedByLimit > 0 && result.added === 0 && result.updated === 0 ? 'info' : 'success'
      );
      return result;
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const sendTelegramMessage = useCallback(
    async (
      botToken: string,
      chatId: string,
      message: string,
      orderId?: string
    ): Promise<{ ok?: boolean; error?: string; simulated?: boolean }> => {
      if (!currentUser || !activeCompany) {
        return { ok: false, error: 'Необходимо войти в аккаунт' };
      }
      if (!getPlanDefinition(activeCompany.plan).allowTelegramAndIntegrations) {
        return {
          ok: false,
          error: 'Telegram-уведомления и интеграции недоступны на тарифе «Старт». Перейдите на тариф «Бизнес» или «Профи».',
        };
      }
      try {
        const data = await sendTelegramApi(botToken, chatId, message, activeCompany.id);
        const status = data.ok ? 'success' : data.simulated ? 'simulated' : 'error';
        await addSyncLogApi(activeCompany.id, {
          channel: 'telegram',
          direction: 'outbound',
          status,
          message: data.ok
            ? 'Уведомление отправлено в Telegram'
            : data.error || data.message || 'Не удалось отправить уведомление',
          orderId,
        }).catch(() => undefined);
        await refreshCompanyData(activeCompany.id);
        return {
          ok: Boolean(data.ok),
          simulated: Boolean(data.simulated),
          error: data.error || data.message,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Сетевая ошибка';
        return { ok: false, error: msg };
      }
    },
    [currentUser, activeCompany, refreshCompanyData]
  );

  const handleSendOrderTelegram = useCallback(
    async (order: Order) => {
      if (!activeCompany) return;
      if (!getPlanDefinition(activeCompany.plan).allowTelegramAndIntegrations) {
        showToast('Telegram-уведомления доступны на тарифах «Бизнес» и «Профи»', 'info');
        return;
      }
      const tg = companyData.settings.telegram;
      if (!tg.botToken.trim() || !tg.chatId.trim()) {
        showToast('Укажите Bot Token и Chat ID в разделе «Telegram и оплаты»', 'info');
        return;
      }
      const orderExpenses = companyData.expenses.filter((e) => e.orderId === order.id);
      const text = formatTelegramOrderMessage(
        order,
        activeCompany,
        orderExpenses,
        companyData.settings.dictionaries
      );
      const result = await sendTelegramMessage(tg.botToken, tg.chatId, text, order.id);
      if (result.ok) {
        showToast(`Заказ №${order.orderNumber} отправлен в Telegram`, 'success');
      } else {
        showToast(result.error || 'Не удалось отправить в Telegram', 'error');
      }
    },
    [
      activeCompany,
      companyData.settings.telegram,
      companyData.settings.dictionaries,
      companyData.expenses,
      sendTelegramMessage,
      showToast,
    ]
  );

  const handleTestTelegram = useCallback(
    async (botToken: string, chatId: string) => {
      const companyName = activeCompany?.name || 'BisFlow';
      const text = `<b>BisFlow — тестовое уведомление</b>\nКомпания: ${companyName}\nПодключение Telegram работает корректно.`;
      const res = await sendTelegramMessage(botToken, chatId, text);
      if (res.ok) {
        showToast('Тестовое сообщение отправлено в Telegram', 'success');
      }
      return res;
    },
    [activeCompany, sendTelegramMessage, showToast]
  );

  const handleSaveOrder = useCallback(
    async (order: Order, isNew: boolean): Promise<Order> => {
      if (!activeCompany) return order;
      const saved = await saveOrderApi(activeCompany.id, order);
      await refreshCompanyData(activeCompany.id);
      showToast(
        isNew ? `Заказ №${saved.orderNumber} создан` : `Заказ №${saved.orderNumber} сохранён`,
        'success'
      );

      const tg = companyData.settings.telegram;
      if (
        allowIntegrations &&
        isNew &&
        tg.enabled &&
        tg.notifyOnNewOrder &&
        tg.botToken &&
        tg.chatId
      ) {
        const text = formatTelegramOrderMessage(
          saved,
          activeCompany,
          [],
          companyData.settings.dictionaries
        );
        void sendTelegramMessage(tg.botToken, tg.chatId, text, saved.id);
      }
      return saved;
    },
    [
      activeCompany,
      allowIntegrations,
      companyData.settings.telegram,
      companyData.settings.dictionaries,
      refreshCompanyData,
      sendTelegramMessage,
      showToast,
    ]
  );

  const handleUpdateOrderQuick = useCallback(
    async (order: Order) => {
      if (!activeCompany) return;
      const prev = companyData.orders.find((o) => o.id === order.id);
      await saveOrderApi(activeCompany.id, order);
      await refreshCompanyData(activeCompany.id);
      showToast(`Заказ №${order.orderNumber} обновлён`, 'success');

      const tg = companyData.settings.telegram;
      if (
        allowIntegrations &&
        prev &&
        prev.paymentStatus !== order.paymentStatus &&
        tg.enabled &&
        tg.notifyOnPaymentChange &&
        tg.botToken &&
        tg.chatId
      ) {
        const orderExpenses = companyData.expenses.filter((e) => e.orderId === order.id);
        const text = formatTelegramOrderMessage(
          order,
          activeCompany,
          orderExpenses,
          companyData.settings.dictionaries
        );
        void sendTelegramMessage(tg.botToken, tg.chatId, text, order.id);
      }
    },
    [
      activeCompany,
      allowIntegrations,
      companyData.orders,
      companyData.expenses,
      companyData.settings.telegram,
      companyData.settings.dictionaries,
      refreshCompanyData,
      sendTelegramMessage,
      showToast,
    ]
  );

  const handleDeleteOrder = useCallback(
    async (orderId: string) => {
      if (!activeCompany) return;
      await deleteOrderApi(activeCompany.id, orderId);
      setEditingOrder(null);
      await refreshCompanyData(activeCompany.id);
      showToast('Заказ удалён', 'info');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const createDraftOrder = useCallback(
    (overrides?: Partial<Order>) => {
      if (!activeCompany) return;
      const dicts = resolveCompanyDictionaries(companyData.settings.dictionaries);
      const defaultSource =
        dicts.orderSources.find((i) => i.id === 'direct')?.id ||
        dicts.orderSources[0]?.id ||
        'direct';
      const defaultStatus =
        dicts.orderStatuses.find((i) => i.id === 'new')?.id ||
        dicts.orderStatuses[0]?.id ||
        'new';
      const defaultPayment =
        dicts.paymentStatuses.find((i) => i.id === 'unpaid')?.id ||
        dicts.paymentStatuses[0]?.id ||
        'unpaid';
      const defaultManager = (companyData.settings.managers || []).find((m) => m.active);
      const nowIso = new Date().toISOString();
      const draft: Order = {
        id: `ord-${Date.now()}`,
        companyId: activeCompany.id,
        ownerId: currentUser?.id,
        orderNumber: generateNextOrderNumber(activeCompany.orderPrefix || 'BF', companyData.orders),
        clientId: '',
        clientName: '',
        contactName: '',
        contactPhone: '',
        address: '',
        dueDate: getTodayIso(),
        dueTime: '12:00',
        source: defaultSource,
        deliveryFee: 0,
        discountPercent: 0,
        channelCommissionPercent: 0,
        managerId: defaultManager?.id,
        managerName: defaultManager?.name,
        managerPhone: defaultManager?.phone,
        status: defaultStatus,
        paymentStatus: defaultPayment,
        paidAmount: 0,
        paymentHistory: [],
        items: [],
        notes: '',
        internalNotes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
        ...overrides,
      };
      setEditingOrder({ order: draft, isNew: true });
      setMobileNavOpen(false);
    },
    [
      activeCompany,
      companyData.orders,
      companyData.settings.dictionaries,
      companyData.settings.managers,
      currentUser?.id,
    ]
  );

  const handleCreateClient = useCallback(
    async (data: Omit<Client, 'id' | 'createdAt'>): Promise<Client> => {
      if (!activeCompany) throw new Error('Нет активной компании');
      const newClient: Client = {
        ...data,
        id: `cl-${Date.now()}`,
        companyId: activeCompany.id,
        createdAt: new Date().toISOString(),
      };
      const saved = await saveClientApi(activeCompany.id, newClient);
      await refreshCompanyData(activeCompany.id);
      showToast(`Клиент «${saved.name}» добавлен`, 'success');
      return saved;
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleUpdateClient = useCallback(
    async (client: Client) => {
      if (!activeCompany) return;
      await saveClientApi(activeCompany.id, client);
      await refreshCompanyData(activeCompany.id);
      showToast('Карточка клиента обновлена', 'success');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleDeleteClient = useCallback(
    async (clientId: string) => {
      if (!activeCompany) return;
      await deleteClientApi(activeCompany.id, clientId);
      await refreshCompanyData(activeCompany.id);
      showToast('Клиент удалён', 'info');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleCreateCourier = useCallback(
    async (data: Omit<Courier, 'id'>): Promise<Courier> => {
      if (!activeCompany) throw new Error('Нет активной компании');
      const saved = await createCourierApi(activeCompany.id, data);
      await refreshCompanyData(activeCompany.id);
      showToast('Исполнитель добавлен', 'success');
      return saved;
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleDeleteCourier = useCallback(
    async (courierId: string) => {
      if (!activeCompany) return;
      await deleteCourierApi(activeCompany.id, courierId);
      await refreshCompanyData(activeCompany.id);
      showToast('Исполнитель удалён', 'info');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleAddExpense = useCallback(
    async (exp: Omit<ExpenseRecord, 'id'>) => {
      if (!activeCompany) return;
      await addExpenseApi(activeCompany.id, exp);
      await refreshCompanyData(activeCompany.id);
      showToast('Расход добавлен', 'success');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleDeleteExpense = useCallback(
    async (expId: string) => {
      if (!activeCompany) return;
      await deleteExpenseApi(activeCompany.id, expId);
      await refreshCompanyData(activeCompany.id);
      showToast('Расход удалён', 'info');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleSaveSettings = useCallback(
    async (nextSettings: AppSettings) => {
      if (!activeCompany) return;
      await saveSettingsApi(activeCompany.id, nextSettings);
      await refreshCompanyData(activeCompany.id);
      showToast('Настройки сохранены', 'success');
    },
    [activeCompany, refreshCompanyData, showToast]
  );

  const handleSyncAllPayments = useCallback(async () => {
    if (!activeCompany) return;
    const nowIso = new Date().toISOString();
    const pendingCount = companyData.orders.filter(
      (o) =>
        o.status !== 'cancelled' && o.paymentStatus !== 'paid' && o.paymentStatus !== 'refunded'
    ).length;
    await saveSettingsApi(activeCompany.id, {
      ...companyData.settings,
      lastGlobalPaymentSyncAt: nowIso,
    });
    await addSyncLogApi(activeCompany.id, {
      channel: 'payment_sync',
      direction: 'inbound',
      status: 'success',
      message: `Сверка оплат завершена (${companyData.settings.paymentSyncProvider}). Неоплаченных заказов: ${pendingCount}.`,
    });
    await refreshCompanyData(activeCompany.id);
    showToast(`Сверка оплат выполнена. Ожидают оплаты: ${pendingCount}`, 'success');
  }, [activeCompany, companyData.orders, companyData.settings, refreshCompanyData, showToast]);

  const navItems = useMemo(
    () => [
      {
        id: 'orders' as NavTab,
        label: 'Заказы',
        icon: ClipboardList,
        count: companyData.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'completed')
          .length,
      },
      {
        id: 'products' as NavTab,
        label: 'Товары и услуги',
        icon: Package,
        count: companyData.products.filter((p) => p.active).length,
      },
      {
        id: 'calendar' as NavTab,
        label: 'Календарь',
        icon: CalendarIcon,
      },
      {
        id: 'clients' as NavTab,
        label: 'Клиенты',
        icon: Users,
        count: companyData.clients.length,
      },
      {
        id: 'finance' as NavTab,
        label: 'Финансы',
        icon: BarChart3,
      },
      {
        id: 'settings' as NavTab,
        label: 'Компания и тариф',
        icon: Settings,
      },
      ...(allowIntegrations
        ? [
            {
              id: 'integrations' as NavTab,
              label: 'Telegram и оплаты',
              icon: Plug,
            },
          ]
        : []),
    ],
    [allowIntegrations, companyData.orders, companyData.products, companyData.clients.length]
  );

  const toastBanner = toast && (
    <div className="fixed bottom-4 right-4 z-50 no-print">
      <div
        className={`px-4 py-2.5 rounded-md shadow-lg border text-xs font-medium flex items-center gap-2 max-w-sm ${
          toast.tone === 'error'
            ? 'bg-rose-950 text-rose-50 border-rose-800'
            : toast.tone === 'info'
            ? 'bg-slate-900 text-slate-50 border-slate-700'
            : 'bg-emerald-950 text-emerald-50 border-emerald-800'
        }`}
      >
        {toast.tone === 'error' ? (
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
        ) : (
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
        )}
        <span>{toast.message}</span>
      </div>
    </div>
  );

  // 0. Initializing Firebase Auth session
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#faf9f6] flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
          Загружаем BisFlow…
        </div>
        {toastBanner}
      </div>
    );
  }

  // 1. Public Landing Page (or logged-in user viewing home page)
  if (!currentUser || showLanding) {
    return (
      <>
        <LandingPage
          currentUser={currentUser}
          onOpenAuth={handleOpenAuth}
          onOpenWorkspace={() => setShowLanding(false)}
        />
        {authModal.open && (
          <AuthModal
            initialMode={authModal.mode}
            selectedPlan={authModal.plan}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
          />
        )}
        {toastBanner}
      </>
    );
  }

  // 2. Platform Owner (ADMIN) Console
  if (currentUser.role === 'platform_admin' && !inspectedCompanyId) {
    return (
      <>
        <AdminDashboardView
          currentUser={currentUser}
          onInspectCompany={(companyId) => {
            setInspectedCompanyId(companyId);
            setEditingOrder(null);
            setActiveTab('orders');
          }}
          onBackToLanding={() => setShowLanding(true)}
          onLogout={handleLogout}
          onNotify={showToast}
        />
        {toastBanner}
      </>
    );
  }

  // 3. Loading companies
  if (!companiesLoaded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
          Открываем рабочее пространство…
        </div>
        {toastBanner}
      </div>
    );
  }

  // 4. First company onboarding (regular user with 0 companies)
  if (!activeCompany) {
    if (isAdminInspecting) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 gap-4">
          <p className="text-sm text-slate-600">Выбранная компания не найдена.</p>
          <button
            type="button"
            onClick={() => setInspectedCompanyId(null)}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            Вернуться в панель ADMIN
          </button>
          {toastBanner}
        </div>
      );
    }

    return (
      <>
        <CompanyOnboardingModal
          mode="fullscreen"
          userLogin={currentUser.login}
          userEmail={currentUser.email}
          defaultEmail={currentUser.email || ''}
          defaultPlan={preferredPlan}
          onCreate={handleCreateCompany}
          onBackToLanding={() => setShowLanding(true)}
          onLogout={handleLogout}
        />
        {toastBanner}
      </>
    );
  }

  // 5. Company CRM Workspace
  const sidebarContent = (
    <div className="flex flex-col h-full bg-white">
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setShowLanding(true);
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2 text-left group"
          title="Перейти на главную страницу BisFlow"
        >
          <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-bold flex items-center justify-center tracking-tight">
            BF
          </span>
          <span className="text-base font-bold tracking-tight text-slate-900 group-hover:text-emerald-700 transition-colors">
            BisFlow
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Закрыть меню"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isAdminInspecting && (
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={() => {
              setInspectedCompanyId(null);
              setEditingOrder(null);
              setMobileNavOpen(false);
            }}
            className="w-full px-2.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">В панель ADMIN</span>
          </button>
        </div>
      )}

      <div className="p-3 border-b border-slate-200">
        <div className="w-full px-2.5 py-2 rounded-md border border-slate-200 bg-slate-50/70 flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">{activeCompany.name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {INDUSTRY_LABELS[activeCompany.industry]} · {PLAN_LABELS[activeCompany.plan]}
            </div>
          </div>
        </div>
      </div>

      <div className="p-3 pb-2">
        <button
          type="button"
          onClick={() => createDraftOrder()}
          className="w-full px-3 py-2 bg-slate-900 text-white rounded-md text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Новый заказ
        </button>
      </div>

      <nav className="flex-1 px-2.5 py-2 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = !editingOrder && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full px-2.5 py-2 rounded-md text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                isActive
                  ? 'bg-slate-900 text-white font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    isActive ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setShowLanding(true);
            setMobileNavOpen(false);
          }}
          className="w-full px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2 transition-colors"
        >
          <Home className="w-3.5 h-3.5 text-slate-400" />
          На главную о проекте
        </button>

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 rounded-md border border-slate-200/80">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-800 truncate">
              {currentUser.name}
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              @{currentUser.login}
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPwdError(null);
                setPasswordModalOpen(true);
              }}
              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 rounded transition-colors"
              title="Сменить пароль"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
              title="Выйти из аккаунта"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="lg:hidden h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-2 sticky top-0 z-30 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            aria-label="Открыть навигацию"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">{activeCompany.name}</div>
            <div className="text-[11px] text-slate-500">
              BisFlow · {PLAN_LABELS[activeCompany.plan]}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => createDraftOrder()}
          className="px-3 py-1.5 bg-slate-900 text-white rounded-md text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Заказ
        </button>
      </header>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Fixed Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:z-30 border-r border-slate-200 bg-white no-print">
        {sidebarContent}
      </aside>

      <div className="flex-1 min-w-0 lg:pl-64 print:pl-0 flex flex-col">
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1480px] w-full mx-auto">
        {isAdminInspecting && (
          <div className="mb-5 px-4 py-2.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 text-xs text-amber-950">
              <Shield className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Режим просмотра владельца платформы · Компания{' '}
                <strong className="font-semibold">«{activeCompany.name}»</strong> (тариф «
                {PLAN_LABELS[activeCompany.plan]}»)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setInspectedCompanyId(null);
                setEditingOrder(null);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
            >
              Вернуться в панель ADMIN
            </button>
          </div>
        )}

        {!companyDataLoaded ? (
          <div className="py-24 flex items-center justify-center gap-3 text-slate-500 text-sm">
            <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
            Загружаем данные компании «{activeCompany.name}»…
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
                <div className="w-4 h-4 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
                Загрузка раздела…
              </div>
            }
          >
            {editingOrder ? (
              <OrderEditorView
                company={activeCompany}
                order={editingOrder.order}
                products={companyData.products}
                clients={companyData.clients}
                couriers={companyData.couriers}
                managers={companyData.settings.managers || []}
                expenses={companyData.expenses}
                dictionaries={companyData.settings.dictionaries}
                isNewOrder={editingOrder.isNew}
                onSaveOrder={async (order, isNew) => {
                  const saved = await handleSaveOrder(order, isNew);
                  setEditingOrder({ order: saved, isNew: false });
                  return saved;
                }}
                onDeleteOrder={handleDeleteOrder}
                onBack={() => setEditingOrder(null)}
                onPrint={(order, mode) => setPrintState({ order, mode })}
                onSendTelegram={handleSendOrderTelegram}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                onGoToProducts={() => {
                  setEditingOrder(null);
                  setActiveTab('products');
                }}
                onOpenDictionaries={handleOpenDictionaries}
              />
            ) : activeTab === 'orders' ? (
              <OrdersView
                company={activeCompany}
                orders={companyData.orders}
                couriers={companyData.couriers}
                managers={companyData.settings.managers || []}
                expenses={companyData.expenses}
                dictionaries={companyData.settings.dictionaries}
                onSelectOrder={(order) => setEditingOrder({ order, isNew: false })}
                onCreateNewOrder={() => createDraftOrder()}
                onPrintOrder={(order, mode) => setPrintState({ order, mode })}
                onUpdateOrderQuick={handleUpdateOrderQuick}
                onSendTelegram={handleSendOrderTelegram}
                onSyncAllPayments={handleSyncAllPayments}
              />
            ) : activeTab === 'products' ? (
              <ProductsCatalogView
                company={activeCompany}
                products={companyData.products}
                onSaveProduct={handleSaveProduct}
                onDeleteProduct={handleDeleteProduct}
                onBatchImportProducts={handleBatchImportProducts}
              />
            ) : activeTab === 'calendar' ? (
              <CalendarView
                orders={companyData.orders}
                expenses={companyData.expenses}
                dictionaries={companyData.settings.dictionaries}
                onSelectOrder={(order) => setEditingOrder({ order, isNew: false })}
                onCreateOrderOnDate={(dateIso) => createDraftOrder({ dueDate: dateIso })}
                onPrintOrder={(order, mode) => setPrintState({ order, mode })}
              />
            ) : activeTab === 'clients' ? (
              <ClientsView
                clients={companyData.clients}
                orders={companyData.orders}
                expenses={companyData.expenses}
                onCreateClient={handleCreateClient}
                onUpdateClient={handleUpdateClient}
                onDeleteClient={handleDeleteClient}
                onSelectOrder={(order) => setEditingOrder({ order, isNew: false })}
                onCreateOrderForClient={(client) =>
                  createDraftOrder({
                    clientId: client.id,
                    clientName: client.company || client.name,
                    contactName: client.name,
                    contactPhone: client.phone,
                    address: client.address || '',
                  })
                }
              />
            ) : activeTab === 'finance' ? (
              <FinanceAnalyticsView
                orders={companyData.orders}
                expenses={companyData.expenses}
                dictionaries={companyData.settings.dictionaries}
                onSelectOrder={(order) => setEditingOrder({ order, isNew: false })}
                onSyncAllPayments={handleSyncAllPayments}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                onOpenDictionaries={handleOpenDictionaries}
              />
            ) : activeTab === 'settings' ? (
              <SettingsView
                company={activeCompany}
                settings={companyData.settings}
                couriers={companyData.couriers}
                onUpdateCompany={handleUpdateCompany}
                onDeleteCompany={handleDeleteCompany}
                onSaveSettings={handleSaveSettings}
                onCreateCourier={handleCreateCourier}
                onDeleteCourier={handleDeleteCourier}
              />
            ) : (
              <IntegrationsView
                company={activeCompany}
                settings={companyData.settings}
                syncLogs={companyData.syncLogs}
                onSaveSettings={handleSaveSettings}
                onTestTelegram={handleTestTelegram}
                onSyncPayments={handleSyncAllPayments}
                onGoToPlans={() => setActiveTab('settings')}
              />
            )}
          </Suspense>
        )}
        </main>
      </div>

      {printState && (
        <Suspense fallback={null}>
          <PrintEstimateModal
            company={activeCompany}
            order={printState.order}
            dictionaries={companyData.settings.dictionaries}
            initialMode={printState.mode}
            onClose={() => setPrintState(null)}
          />
        </Suspense>
      )}

      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                Смена пароля (@{currentUser.login})
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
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
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Новый пароль (минимум 6 символов)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              {pwdError && (
                <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {pwdError}
                </div>
              )}
              {currentUser.email && currentUser.email.includes('@') && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={pwdResetSending}
                    onClick={() => void handleSendOwnPasswordReset()}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline disabled:opacity-60 text-left"
                  >
                    {pwdResetSending
                      ? 'Отправляем письмо…'
                      : `Отправить ссылку для смены пароля на ${currentUser.email}`}
                  </button>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-60"
                >
                  {pwdSaving ? 'Сохраняем…' : 'Обновить пароль'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastBanner}
    </div>
  );
}

export default App;
