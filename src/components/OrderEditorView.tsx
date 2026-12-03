import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Minus,
  Package,
  Phone,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  Client,
  Company,
  CompanyDictionaries,
  Courier,
  ExpenseCategory,
  ExpenseRecord,
  Manager,
  Order,
  OrderLineItem,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
} from '../types';
import {
  computeOrderMetrics,
  EXPENSE_CATEGORY_LABELS,
  findClientByPhone,
  formatDateRu,
  formatRub,
  getDictionaryLabel,
  normalizePhone,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PRODUCT_UNITS,
  resolveCompanyDictionaries,
} from '../utils/calculations';
import { getPlanDefinition } from '../data/plans';

interface OrderEditorViewProps {
  company: Company;
  order: Order;
  products: Product[];
  clients: Client[];
  couriers: Courier[];
  managers: Manager[];
  expenses: ExpenseRecord[];
  dictionaries?: CompanyDictionaries;
  isNewOrder: boolean;
  onSaveOrder: (order: Order, isNew: boolean) => Promise<Order>;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onBack: () => void;
  onPrint: (order: Order, mode: 'client' | 'internal') => void;
  onSendTelegram: (order: Order) => Promise<void>;
  onAddExpense: (exp: Omit<ExpenseRecord, 'id'>) => Promise<void>;
  onDeleteExpense: (expId: string) => Promise<void>;
  onGoToProducts: () => void;
  onOpenDictionaries?: () => void;
}

export const OrderEditorView: React.FC<OrderEditorViewProps> = ({
  company,
  order: initialOrder,
  products,
  clients,
  couriers,
  managers,
  expenses,
  dictionaries,
  isNewOrder,
  onSaveOrder,
  onDeleteOrder,
  onBack,
  onPrint,
  onSendTelegram,
  onAddExpense,
  onDeleteExpense,
  onGoToProducts,
  onOpenDictionaries,
}) => {
  const dicts = useMemo(() => resolveCompanyDictionaries(dictionaries), [dictionaries]);
  const allowTelegram = getPlanDefinition(company.plan).allowTelegramAndIntegrations;

  const [draft, setDraft] = useState<Order>(initialOrder);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Live phone auto-search dropdown state
  const [phoneFocused, setPhoneFocused] = useState(false);
  const phoneBoxRef = useRef<HTMLDivElement | null>(null);

  // Catalog picker state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('all');

  // Custom line item state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState('шт');
  const [customPrice, setCustomPrice] = useState('');
  const [customCost, setCustomCost] = useState('');
  const [customQty, setCustomQty] = useState('1');

  // Payment record quick form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>(
    dicts.paymentMethods[1]?.id || dicts.paymentMethods[0]?.id || 'card'
  );
  const [payNote, setPayNote] = useState('');

  // Order expense quick form
  const [expCategory, setExpCategory] = useState<ExpenseCategory>(
    dicts.expenseCategories.find((c) => c.id === 'logistics')?.id ||
      dicts.expenseCategories[0]?.id ||
      'logistics'
  );
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [addingExp, setAddingExp] = useState(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (phoneBoxRef.current && !phoneBoxRef.current.contains(e.target as Node)) {
        setPhoneFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const catalogCategories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [activeProducts]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return activeProducts
      .filter((p) => {
        if (catalogCategory !== 'all' && p.category !== catalogCategory) return false;
        if (q) {
          const hay = `${p.name} ${p.sku || ''} ${p.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 30);
  }, [activeProducts, catalogSearch, catalogCategory]);

  const orderExpenses = useMemo(
    () => expenses.filter((e) => e.orderId === draft.id),
    [expenses, draft.id]
  );

  const metrics = useMemo(() => computeOrderMetrics(draft, expenses), [draft, expenses]);

  const linkedClient = useMemo(
    () => (draft.clientId ? clients.find((c) => c.id === draft.clientId) || null : null),
    [clients, draft.clientId]
  );

  const phoneMatches = useMemo(() => {
    const raw = (draft.contactPhone || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 3) return [];
    const normQuery = normalizePhone(raw);
    return clients
      .filter((c) => {
        const cDigits = (c.phone || '').replace(/\D/g, '');
        const cNorm = normalizePhone(c.phone || '');
        if (!cDigits) return false;
        return (
          cDigits.includes(digits) ||
          (normQuery.length >= 3 && cNorm.includes(normQuery))
        );
      })
      .slice(0, 6);
  }, [clients, draft.contactPhone]);

  const applyMatchedClient = (cl: Client) => {
    setDraft((prev) => ({
      ...prev,
      clientId: cl.id,
      contactPhone: cl.phone || prev.contactPhone,
      clientName: cl.company || cl.name,
      contactName: cl.name,
      address: cl.address || prev.address,
    }));
    setPhoneFocused(false);
  };

  const handlePhoneChange = (nextPhone: string) => {
    const exactMatch = findClientByPhone(clients, nextPhone);
    setDraft((prev) => {
      if (exactMatch) {
        return {
          ...prev,
          contactPhone: nextPhone,
          clientId: exactMatch.id,
          clientName: prev.clientName || exactMatch.company || exactMatch.name,
          contactName: prev.contactName || exactMatch.name,
          address: prev.address || exactMatch.address || '',
        };
      }
      const nextNorm = normalizePhone(nextPhone);
      const prevLinked = prev.clientId ? clients.find((c) => c.id === prev.clientId) : null;
      const keepLink =
        prevLinked && nextNorm.length >= 7 && normalizePhone(prevLinked.phone) === nextNorm;
      return {
        ...prev,
        contactPhone: nextPhone,
        clientId: keepLink ? prev.clientId : '',
      };
    });
    setPhoneFocused(true);
  };

  const handlePhoneBlur = () => {
    if (!draft.contactPhone.trim()) return;
    const found = findClientByPhone(clients, draft.contactPhone);
    if (found && !draft.clientId) {
      setDraft((prev) => ({
        ...prev,
        clientId: found.id,
        clientName: prev.clientName || found.company || found.name,
        contactName: prev.contactName || found.name,
        address: prev.address || found.address || '',
      }));
    }
  };

  const addProductToOrder = (product: Product) => {
    setDraft((prev) => {
      const idx = prev.items.findIndex((i) => i.productId === product.id && !i.isCustom);
      if (idx >= 0) {
        const nextItems = [...prev.items];
        nextItems[idx] = { ...nextItems[idx], quantity: nextItems[idx].quantity + 1 };
        return { ...prev, items: nextItems };
      }
      const nextItem: OrderLineItem = {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        unit: product.unit || 'шт',
        price: product.price,
        costPrice: product.costPrice || 0,
        quantity: 1,
        isCustom: false,
      };
      return { ...prev, items: [...prev.items, nextItem] };
    });
  };

  const addCustomLineItem = () => {
    const cleanName = customName.trim();
    const qty = Math.max(1, Number(customQty) || 1);
    const price = Math.max(0, Number(customPrice) || 0);
    const costPrice = Math.max(0, Number(customCost) || 0);
    if (!cleanName) return;

    const item: OrderLineItem = {
      productId: `custom-${Date.now()}`,
      name: cleanName,
      category: 'Произвольная позиция',
      unit: customUnit || 'шт',
      price,
      costPrice,
      quantity: qty,
      isCustom: true,
    };
    setDraft((prev) => ({ ...prev, items: [...prev.items, item] }));
    setCustomName('');
    setCustomPrice('');
    setCustomCost('');
    setCustomQty('1');
    setShowCustomForm(false);
  };

  const updateItemQuantity = (index: number, nextQty: number) => {
    setDraft((prev) => {
      if (nextQty <= 0) {
        return { ...prev, items: prev.items.filter((_, i) => i !== index) };
      }
      const nextItems = [...prev.items];
      nextItems[index] = { ...nextItems[index], quantity: nextQty };
      return { ...prev, items: nextItems };
    });
  };

  const updateItemPrice = (index: number, nextPrice: number) => {
    setDraft((prev) => {
      const nextItems = [...prev.items];
      nextItems[index] = { ...nextItems[index], price: Math.max(0, nextPrice) };
      return { ...prev, items: nextItems };
    });
  };

  const handleAddPaymentRecord = () => {
    const amount = Math.max(0, Number(payAmount) || 0);
    if (amount <= 0) return;
    const nextPaid = (Number(draft.paidAmount) || 0) + amount;
    const nextStatus: PaymentStatus =
      nextPaid >= metrics.revenue && metrics.revenue > 0
        ? 'paid'
        : nextPaid > 0
          ? 'partial'
          : draft.paymentStatus;

    setDraft((prev) => ({
      ...prev,
      paidAmount: nextPaid,
      paymentStatus: nextStatus,
      paymentHistory: [
        ...(prev.paymentHistory || []),
        {
          id: `pay-${Date.now()}`,
          amount,
          method: payMethod,
          date: new Date().toISOString().slice(0, 10),
          note: payNote.trim(),
        },
      ],
    }));
    setPayAmount('');
    setPayNote('');
  };

  const handleQuickPay = (ratio: 0.5 | 1) => {
    const targetAmount = Math.round(metrics.revenue * ratio);
    setDraft((prev) => ({
      ...prev,
      paidAmount: targetAmount,
      paymentStatus: ratio === 1 ? 'paid' : 'prepaid_50',
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await onSaveOrder(draft, isNewOrder);
      setDraft(saved);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleAddOrderExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Number(expAmount) || 0);
    if (!expDesc.trim() || amount <= 0) return;
    setAddingExp(true);
    try {
      await onAddExpense({
        orderId: draft.id,
        category: expCategory,
        description: expDesc.trim(),
        amount,
        date: draft.dueDate || new Date().toISOString().slice(0, 10),
      });
      setExpDesc('');
      setExpAmount('');
    } finally {
      setAddingExp(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md shrink-0"
            title="Назад к списку заказов"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Заказ №</span>
              <input
                type="text"
                value={draft.orderNumber}
                onChange={(e) => setDraft({ ...draft, orderNumber: e.target.value })}
                className="w-32 px-2 py-0.5 text-sm font-mono font-bold text-slate-900 border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-400"
              />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {company.name} · {isNewOrder ? 'Черновик нового заказа' : `Обновлён ${formatDateRu(draft.updatedAt.slice(0, 10))}`}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPrint(draft, 'client')}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            Бланк / Сборка
          </button>
          {allowTelegram && (
            <button
              type="button"
              onClick={() => void onSendTelegram(draft)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 text-sky-600" />
              В Telegram
            </button>
          )}
          {!isNewOrder &&
            (confirmDelete ? (
              <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2 py-1 rounded-md">
                <button
                  type="button"
                  onClick={() => void onDeleteOrder(draft.id)}
                  className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded hover:bg-rose-700"
                >
                  Удалить заказ
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-white rounded"
                >
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                title="Удалить заказ"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ))}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {savedNotice ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Сохраняем…' : savedNotice ? 'Сохранено' : 'Сохранить заказ'}
          </button>
        </div>
      </div>

      {/* Main 2-column Editor Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Client & Delivery Info */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Клиент, сроки и доставка</h2>
              {linkedClient && (
                <div className="inline-flex items-center gap-2 text-[11px] text-emerald-700 font-medium">
                  <span>Найден в базе: {linkedClient.name}</span>
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, clientId: '' }))}
                    className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
                    title="Отвязать карточку клиента"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* First field: Phone with live auto-search */}
              <div ref={phoneBoxRef} className="relative">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Телефон (автопоиск клиента)
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    value={draft.contactPhone}
                    onFocus={() => setPhoneFocused(true)}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    onBlur={handlePhoneBlur}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setPhoneFocused(false);
                    }}
                    placeholder="+7 (999) 123-45-67"
                    autoComplete="off"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                  />
                </div>

                {phoneFocused && phoneMatches.length > 0 && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-md shadow-lg divide-y divide-slate-100 max-h-56 overflow-y-auto"
                  >
                    {phoneMatches.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyMatchedClient(cl);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-emerald-50/70 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {cl.company || cl.name}
                          </span>
                          <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                            {cl.phone}
                          </span>
                        </div>
                        {(cl.company || cl.address) && (
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[cl.company ? cl.name : '', cl.address].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Клиент / Компания
                </label>
                <input
                  type="text"
                  value={draft.clientName}
                  onChange={(e) => setDraft({ ...draft, clientName: e.target.value })}
                  placeholder="Имя клиента или организация"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Контактное лицо
                </label>
                <input
                  type="text"
                  value={draft.contactName}
                  onChange={(e) => setDraft({ ...draft, contactName: e.target.value })}
                  placeholder="Иван Петров"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Адрес доставки / точка выдачи
                </label>
                <input
                  type="text"
                  value={draft.address}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  placeholder="Город, улица, дом, подъезд или «Самовывоз»"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Дата сдачи / отгрузки
                </label>
                <input
                  type="date"
                  value={draft.dueDate}
                  onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Время</label>
                <input
                  type="time"
                  value={draft.dueTime}
                  onChange={(e) => setDraft({ ...draft, dueTime: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Канал продаж
                  </label>
                  {onOpenDictionaries && (
                    <button
                      type="button"
                      onClick={onOpenDictionaries}
                      className="text-[10px] text-slate-400 hover:text-teal-700 inline-flex items-center gap-0.5"
                      title="Настроить списки"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <select
                  value={draft.source}
                  onChange={(e) => setDraft({ ...draft, source: e.target.value as OrderSource })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {!dicts.orderSources.some((s) => s.id === draft.source) && draft.source && (
                    <option value={draft.source}>
                      {getDictionaryLabel(dicts.orderSources, draft.source, ORDER_SOURCE_LABELS)}
                    </option>
                  )}
                  {dicts.orderSources.map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Внешний номер
                </label>
                <input
                  type="text"
                  value={draft.externalOrderId || ''}
                  onChange={(e) => setDraft({ ...draft, externalOrderId: e.target.value })}
                  placeholder="Напр. WB-4821"
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Менеджер</label>
                <select
                  value={draft.managerId || ''}
                  onChange={(e) => {
                    const mgr = managers.find((m) => m.id === e.target.value);
                    setDraft({
                      ...draft,
                      managerId: mgr?.id || '',
                      managerName: mgr?.name || '',
                      managerPhone: mgr?.phone || '',
                    });
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Не назначен</option>
                  {managers
                    .filter((m) => m.active || m.id === draft.managerId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Курьер / исполнитель
                </label>
                <select
                  value={draft.courierId || ''}
                  onChange={(e) => {
                    const cour = couriers.find((c) => c.id === e.target.value);
                    setDraft({
                      ...draft,
                      courierId: cour?.id || '',
                      courierName: cour?.name || '',
                      courierPhone: cour?.phone || '',
                    });
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Не назначен</option>
                  {couriers
                    .filter((c) => c.active || c.id === draft.courierId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </section>

          {/* Order Items & Catalog Picker */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Состав заказа ({metrics.selectedItemsCount} поз. · {metrics.totalUnitsCount} ед.)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Добавляйте товары из каталога компании или введите произвольную позицию
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomForm((v) => !v)}
                className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Произвольная позиция
              </button>
            </div>

            {showCustomForm && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-semibold text-slate-800">
                  Добавить индивидуальную позицию (без сохранения в каталог)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Название товара или услуги"
                    className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <select
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    placeholder="Цена ₽"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={customCost}
                    onChange={(e) => setCustomCost(e.target.value)}
                    placeholder="Себест. ₽"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    placeholder="Кол-во"
                    className="sm:col-span-1 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={addCustomLineItem}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
                  >
                    Добавить в заказ
                  </button>
                </div>
              </div>
            )}

            {/* Selected Order Items Table */}
            {draft.items.length > 0 ? (
              <div className="border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2 px-3">Наименование</th>
                      <th className="py-2 px-2 text-right w-28">Цена (₽)</th>
                      <th className="py-2 px-2 text-center w-32">Кол-во</th>
                      <th className="py-2 px-3 text-right w-28">Сумма</th>
                      <th className="py-2 px-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.sku ? `${item.sku} · ` : ''}
                            {item.category} · {item.unit}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={item.price}
                            onChange={(e) => updateItemPrice(idx, Number(e.target.value) || 0)}
                            className="w-24 px-2 py-1 text-right font-mono text-xs border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(idx, item.quantity - 1)}
                              className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) =>
                                updateItemQuantity(idx, Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-12 py-1 text-center font-mono text-xs border border-slate-200 rounded"
                            />
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(idx, item.quantity + 1)}
                              className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatRub(item.price * item.quantity)}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => updateItemQuantity(idx, 0)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            title="Убрать позицию"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 rounded-md border border-dashed border-slate-300 text-center text-xs text-slate-500">
                В заказе пока нет товаров — выберите позиции из каталога ниже или добавьте
                произвольную позицию.
              </div>
            )}

            {/* Quick Catalog Picker */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Быстрый подбор из каталога товаров…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
                <select
                  value={catalogCategory}
                  onChange={(e) => setCatalogCategory(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
                >
                  <option value="all">Все категории</option>
                  {catalogCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {activeProducts.length === 0 ? (
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <Package className="w-4 h-4 text-slate-400" />
                    В каталоге пока нет активных товаров.
                  </div>
                  <button
                    type="button"
                    onClick={onGoToProducts}
                    className="px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 rounded-md whitespace-nowrap"
                  >
                    Открыть каталог
                  </button>
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
                  {filteredCatalog.map((p) => (
                    <div
                      key={p.id}
                      className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.sku ? `${p.sku} · ` : ''}
                          {p.category} · {p.unit}
                          {p.trackStock ? ` · ост. ${p.stock ?? 0}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                          {formatRub(p.price)}
                        </span>
                        <button
                          type="button"
                          onClick={() => addProductToOrder(p)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          Добавить
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredCatalog.length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-500">
                      По запросу ничего не найдено
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Notes */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Комментарий для клиента (виден в печатном бланке)
              </label>
              <textarea
                rows={3}
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Условия доставки, комплектация, пожелания клиента…"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md resize-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Внутренняя заметка для команды (сборочный лист)
              </label>
              <textarea
                rows={3}
                value={draft.internalNotes || ''}
                onChange={(e) => setDraft({ ...draft, internalNotes: e.target.value })}
                placeholder="Особые указания для упаковки, склада или курьера…"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md resize-none"
              />
            </div>
          </section>
        </div>

        {/* Right Summary Column */}
        <div className="lg:col-span-4 space-y-5">
          {/* Status & Totals */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Статус и расчёт</h2>
              {onOpenDictionaries && (
                <button
                  type="button"
                  onClick={onOpenDictionaries}
                  className="text-[11px] font-medium text-slate-500 hover:text-teal-700 inline-flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Списки
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Статус заказа
                </label>
                <select
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as OrderStatus })}
                  className="w-full px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white"
                >
                  {!dicts.orderStatuses.some((s) => s.id === draft.status) && draft.status && (
                    <option value={draft.status}>
                      {getDictionaryLabel(dicts.orderStatuses, draft.status, ORDER_STATUS_LABELS)}
                    </option>
                  )}
                  {dicts.orderStatuses.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Оплата</label>
                <select
                  value={draft.paymentStatus}
                  onChange={(e) =>
                    setDraft({ ...draft, paymentStatus: e.target.value as PaymentStatus })
                  }
                  className="w-full px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white"
                >
                  {!dicts.paymentStatuses.some((s) => s.id === draft.paymentStatus) &&
                    draft.paymentStatus && (
                      <option value={draft.paymentStatus}>
                        {getDictionaryLabel(
                          dicts.paymentStatuses,
                          draft.paymentStatus,
                          PAYMENT_STATUS_LABELS
                        )}
                      </option>
                    )}
                  {dicts.paymentStatuses.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Скидка %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.discountPercent ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Доставка ₽
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.deliveryFee ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      deliveryFee: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Комиссия %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.channelCommissionPercent ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      channelCommissionPercent: Math.min(
                        100,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Товары и услуги</span>
                <span className="font-mono tabular-nums">{formatRub(metrics.itemsSubtotal)}</span>
              </div>
              {(draft.discountPercent || 0) > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Скидка ({draft.discountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    −{formatRub(metrics.itemsSubtotal - metrics.discountedSubtotal)}
                  </span>
                </div>
              )}
              {metrics.deliveryFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Доставка</span>
                  <span className="font-mono tabular-nums">{formatRub(metrics.deliveryFee)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>Итого к оплате</span>
                <span className="font-mono tabular-nums">{formatRub(metrics.revenue)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Оплачено</span>
                <span className="font-mono tabular-nums">{formatRub(draft.paidAmount)}</span>
              </div>
              {metrics.balanceDue > 0 && (
                <div className="flex justify-between text-rose-700 font-semibold">
                  <span>Остаток долга</span>
                  <span className="font-mono tabular-nums">{formatRub(metrics.balanceDue)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 flex justify-between text-slate-500">
                <span>Себестоимость и расходы</span>
                <span className="font-mono tabular-nums">{formatRub(metrics.totalExpenses)}</span>
              </div>
              <div className="flex justify-between font-semibold text-slate-900">
                <span>Чистая прибыль ({metrics.marginPercent}%)</span>
                <span
                  className={`font-mono tabular-nums ${
                    metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatRub(metrics.netProfit)}
                </span>
              </div>
            </div>
          </section>

          {/* Payments */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Поступления оплат</h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleQuickPay(0.5)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPay(1)}
                  className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded"
                >
                  100%
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Всего оплачено (₽)
              </label>
              <input
                type="number"
                min={0}
                value={draft.paidAmount}
                onChange={(e) =>
                  setDraft({ ...draft, paidAmount: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700">Записать платёж</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Сумма ₽"
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                />
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {dicts.paymentMethods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Комментарий к платежу"
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddPaymentRecord}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap"
                >
                  Добавить
                </button>
              </div>
            </div>

            {(draft.paymentHistory || []).length > 0 && (
              <div className="divide-y divide-slate-100 text-xs">
                {draft.paymentHistory.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-800">
                        {getDictionaryLabel(dicts.paymentMethods, p.method, PAYMENT_METHOD_LABELS)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateRu(p.date)}
                        {p.note ? ` · ${p.note}` : ''}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      +{formatRub(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Linked Order Expenses */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Расходы по заказу ({orderExpenses.length})
              </h2>
              {onOpenDictionaries && (
                <button
                  type="button"
                  onClick={onOpenDictionaries}
                  className="text-[11px] font-medium text-slate-500 hover:text-teal-700 inline-flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Статьи
                </button>
              )}
            </div>

            <form onSubmit={handleAddOrderExpense} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {dicts.expenseCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Сумма ₽"
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Напр. курьерская доставка или упаковка"
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
                <button
                  type="submit"
                  disabled={addingExp}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap"
                >
                  + Расход
                </button>
              </div>
            </form>

            {orderExpenses.length > 0 && (
              <div className="divide-y divide-slate-100 text-xs">
                {orderExpenses.map((exp) => (
                  <div key={exp.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{exp.description}</div>
                      <div className="text-[11px] text-slate-500">
                        {getDictionaryLabel(
                          dicts.expenseCategories,
                          exp.category,
                          EXPENSE_CATEGORY_LABELS
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold text-rose-700 tabular-nums">
                        −{formatRub(exp.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteExpense(exp.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
