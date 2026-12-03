import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, RefreshCw } from 'lucide-react';
import { CompanyDictionaries, ExpenseCategory, ExpenseRecord, Order, OrderSource } from '../types';
import {
  computeOrderMetrics,
  EXPENSE_CATEGORY_LABELS,
  formatDateRu,
  formatRub,
  getDictionaryLabel,
  ORDER_SOURCE_LABELS,
  resolveCompanyDictionaries,
} from '../utils/calculations';

interface FinanceAnalyticsViewProps {
  orders: Order[];
  expenses: ExpenseRecord[];
  dictionaries?: CompanyDictionaries;
  onSelectOrder: (order: Order) => void;
  onSyncAllPayments: () => Promise<void>;
  onAddExpense: (exp: Omit<ExpenseRecord, 'id'>) => Promise<void>;
  onDeleteExpense: (expId: string) => Promise<void>;
  onOpenDictionaries?: () => void;
}

export const FinanceAnalyticsView: React.FC<FinanceAnalyticsViewProps> = ({
  orders,
  expenses,
  dictionaries,
  onSelectOrder,
  onSyncAllPayments,
  onAddExpense,
  onDeleteExpense,
  onOpenDictionaries,
}) => {
  const dicts = useMemo(() => resolveCompanyDictionaries(dictionaries), [dictionaries]);

  const [periodMonth, setPeriodMonth] = useState<string>('all');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>(
    () => dicts.expenseCategories[0]?.id || 'cogs'
  );
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expOrderId, setExpOrderId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!dicts.expenseCategories.some((c) => c.id === expCategory) && dicts.expenseCategories[0]) {
      setExpCategory(dicts.expenseCategories[0].id);
    }
  }, [dicts.expenseCategories, expCategory]);

  const months = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.dueDate?.length >= 7) set.add(o.dueDate.slice(0, 7));
    });
    expenses.forEach((e) => {
      if (e.date?.length >= 7) set.add(e.date.slice(0, 7));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders, expenses]);

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'cancelled' &&
          (periodMonth === 'all' || (o.dueDate || '').startsWith(periodMonth))
      ),
    [orders, periodMonth]
  );

  const periodExpenses = useMemo(
    () =>
      expenses.filter((e) => periodMonth === 'all' || (e.date || '').startsWith(periodMonth)),
    [expenses, periodMonth]
  );

  const summary = useMemo(() => {
    let revenue = 0;
    let paid = 0;
    let orderSideExpenses = 0;

    for (const o of activeOrders) {
      const m = computeOrderMetrics(o, expenses);
      revenue += m.revenue;
      paid += o.paidAmount || 0;
      orderSideExpenses += m.totalExpenses;
    }

    const generalExpenses = periodExpenses
      .filter((e) => !e.orderId)
      .reduce((s, e) => s + (e.amount || 0), 0);

    const totalExpenses = orderSideExpenses + generalExpenses;
    const netProfit = revenue - totalExpenses;
    const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0;
    const avgOrder = activeOrders.length > 0 ? Math.round(revenue / activeOrders.length) : 0;
    const debt = Math.max(0, revenue - paid);

    return {
      revenue,
      paid,
      debt,
      totalExpenses,
      generalExpenses,
      netProfit,
      marginPercent,
      avgOrder,
    };
  }, [activeOrders, periodExpenses, expenses]);

  const byChannel = useMemo(() => {
    const map = new Map<OrderSource, { count: number; revenue: number }>();
    for (const o of activeOrders) {
      const prev = map.get(o.source) || { count: 0, revenue: 0 };
      prev.count += 1;
      prev.revenue += computeOrderMetrics(o, expenses).revenue;
      map.set(o.source, prev);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].revenue - a[1].revenue);
  }, [activeOrders, expenses]);

  const byExpenseCategory = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const e of periodExpenses) {
      map.set(e.category, (map.get(e.category) || 0) + (e.amount || 0));
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [periodExpenses]);

  const unpaidOrders = useMemo(
    () =>
      activeOrders
        .map((o) => ({ order: o, metrics: computeOrderMetrics(o, expenses) }))
        .filter((x) => x.metrics.balanceDue > 0)
        .sort((a, b) => b.metrics.balanceDue - a.metrics.balanceDue),
    [activeOrders, expenses]
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Number(expAmount) || 0);
    if (!amount || !expDesc.trim()) return;
    setSubmitting(true);
    try {
      await onAddExpense({
        orderId: expOrderId || undefined,
        category: expCategory,
        description: expDesc.trim(),
        amount,
        date: expDate,
      });
      setExpDesc('');
      setExpAmount('');
      setExpOrderId('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & KPIs */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Финансы и аналитика</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Выручка, себестоимость, расходы, чистая прибыль и задолженности по заказам
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              <option value="all">За всё время</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  Месяц {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void onSyncAllPayments()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Сверить оплаты</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Выручка</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatRub(summary.revenue)}
            </div>
            <div className="text-[11px] text-slate-400">
              Средний чек: {formatRub(summary.avgOrder)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Получено оплат</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {formatRub(summary.paid)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Ожидается доплата</div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
              {formatRub(summary.debt)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Расходы и себестоимость</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-700 mt-0.5">
              {formatRub(summary.totalExpenses)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Чистая прибыль</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                summary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatRub(summary.netProfit)}
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              Маржа: {summary.marginPercent}%
            </div>
          </div>
        </div>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">Выручка по каналам продаж</h3>
          {byChannel.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">Нет активных заказов за период.</p>
          ) : (
            <div className="space-y-2.5">
              {byChannel.map(([channel, data]) => {
                const pct =
                  summary.revenue > 0 ? Math.round((data.revenue / summary.revenue) * 100) : 0;
                return (
                  <div key={channel} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {getDictionaryLabel(dicts.orderSources, channel, ORDER_SOURCE_LABELS)} (
                        {data.count})
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 font-semibold">
                        {formatRub(data.revenue)} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">
            Неоплаченные и частично оплаченные заказы ({unpaidOrders.length})
          </h3>
          {unpaidOrders.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">Все заказы за период оплачены полностью.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {unpaidOrders.map(({ order, metrics }) => (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => onSelectOrder(order)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-1 rounded text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      №{order.orderNumber} · {order.clientName || order.contactName || 'Клиент'}
                    </div>
                    <div className="text-[11px] text-slate-500">{formatDateRu(order.dueDate)}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="font-bold text-rose-700">{formatRub(metrics.balanceDue)}</div>
                    <div className="text-[10px] text-slate-400">из {formatRub(metrics.revenue)}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Expense Entry & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-900">Добавить расход компании</h3>
            {onOpenDictionaries && (
              <button
                type="button"
                onClick={onOpenDictionaries}
                className="text-[11px] font-medium text-teal-700 hover:underline"
              >
                Настроить категории
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Категория</label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-md bg-white"
              >
                {dicts.expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Дата</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Сумма (₽) *</label>
              <input
                type="number"
                min="0"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="0"
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Привязать к заказу</label>
              <select
                value={expOrderId}
                onChange={(e) => setExpOrderId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-md bg-white"
              >
                <option value="">Общий расход компании</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    №{o.orderNumber} · {o.clientName || formatDateRu(o.dueDate)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-600 mb-1">Описание *</label>
            <input
              type="text"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Например: Закупка упаковки, реклама, аренда склада..."
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-md"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{submitting ? 'Сохраняем...' : 'Записать расход'}</span>
          </button>

          {byExpenseCategory.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">Структура расходов</div>
              {byExpenseCategory.map(([cat, amount]) => (
                <div key={cat} className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    {getDictionaryLabel(dicts.expenseCategories, cat, EXPENSE_CATEGORY_LABELS)}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRub(amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              Журнал расходов ({periodExpenses.length})
            </h3>
          </div>
          {periodExpenses.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Расходы за выбранный период ещё не добавлены.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                    <th className="py-2 px-4">Дата</th>
                    <th className="py-2 px-3">Категория</th>
                    <th className="py-2 px-3">Описание</th>
                    <th className="py-2 px-3 text-right">Сумма</th>
                    <th className="py-2 px-4" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {formatDateRu(e.date)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {getDictionaryLabel(
                          dicts.expenseCategories,
                          e.category,
                          EXPENSE_CATEGORY_LABELS
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-900">{e.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-rose-700 whitespace-nowrap">
                        -{formatRub(e.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeleteExpense(e.id)}
                          className="p-1 text-slate-400 hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
};
