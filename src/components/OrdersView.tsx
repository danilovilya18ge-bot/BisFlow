import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Printer,
  Send,
  Download,
  ClipboardList,
  RefreshCw,
} from 'lucide-react';
import {
  Company,
  CompanyDictionaries,
  Courier,
  ExpenseRecord,
  Manager,
  Order,
  OrderSource,
  OrderStatus,
  PaymentStatus,
} from '../types';
import {
  computeOrderMetrics,
  formatDateRu,
  formatRub,
  getDictionaryLabel,
  getOrderStatusBadgeClass,
  getPaymentStatusTextClass,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  resolveCompanyDictionaries,
} from '../utils/calculations';
import { exportOrdersMonthlyExcel } from '../utils/ordersMonthlyExport';
import { getPlanDefinition } from '../data/plans';

interface OrdersViewProps {
  company: Company;
  orders: Order[];
  couriers: Courier[];
  managers: Manager[];
  expenses: ExpenseRecord[];
  dictionaries?: CompanyDictionaries;
  onSelectOrder: (order: Order) => void;
  onCreateNewOrder: () => void;
  onPrintOrder: (order: Order, mode: 'client' | 'internal') => void;
  onUpdateOrderQuick: (order: Order) => Promise<void>;
  onSendTelegram: (order: Order) => Promise<void>;
  onSyncAllPayments: () => Promise<void>;
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  company,
  orders,
  expenses,
  dictionaries,
  onSelectOrder,
  onCreateNewOrder,
  onPrintOrder,
  onUpdateOrderQuick,
  onSendTelegram,
  onSyncAllPayments,
}) => {
  const dicts = useMemo(() => resolveCompanyDictionaries(dictionaries), [dictionaries]);
  const allowTelegram = getPlanDefinition(company.plan).allowTelegramAndIntegrations;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<OrderSource | 'all'>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [syncing, setSyncing] = useState(false);

  const statusTabs = useMemo(() => {
    const items: { id: string; label: string }[] = [{ id: 'all', label: 'Все' }];
    const seen = new Set<string>(['all']);
    for (const st of dicts.orderStatuses) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        items.push({ id: st.id, label: st.label });
      }
    }
    for (const o of orders) {
      if (o.status && !seen.has(o.status)) {
        seen.add(o.status);
        items.push({
          id: o.status,
          label: getDictionaryLabel(dicts.orderStatuses, o.status, ORDER_STATUS_LABELS),
        });
      }
    }
    return items;
  }, [dicts.orderStatuses, orders]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.dueDate && o.dueDate.length >= 7) {
        set.add(o.dueDate.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && o.source !== sourceFilter) return false;
      if (monthFilter !== 'all' && !(o.dueDate || '').startsWith(monthFilter)) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.clientName || '').toLowerCase().includes(q) ||
        (o.contactName || '').toLowerCase().includes(q) ||
        (o.contactPhone || '').toLowerCase().includes(q) ||
        (o.address || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, sourceFilter, monthFilter]);

  const stats = useMemo(() => {
    const active = filtered.filter((o) => o.status !== 'cancelled');
    const revenue = active.reduce((s, o) => s + computeOrderMetrics(o, expenses).revenue, 0);
    const paid = active.reduce((s, o) => s + (o.paidAmount || 0), 0);
    const profit = active.reduce((s, o) => s + computeOrderMetrics(o, expenses).netProfit, 0);
    return { count: filtered.length, revenue, paid, debt: Math.max(0, revenue - paid), profit };
  }, [filtered, expenses]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncAllPayments();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Отслеживание заказов</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Все заявки, статусы выполнения, оплаты и быстрая печать документов
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportOrdersMonthlyExcel(filtered, expenses, monthFilter, company, dicts)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel-реестр</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Сверить оплаты</span>
            </button>
            <button
              type="button"
              onClick={onCreateNewOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Новый заказ</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Заказов в выборке</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {stats.count}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Оборот</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatRub(stats.revenue)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Оплачено / Долг</div>
            <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
              {formatRub(stats.paid)}{' '}
              <span className="text-rose-700 font-normal">/ {formatRub(stats.debt)}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Расчётная прибыль</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                stats.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatRub(stats.profit)}
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по номеру, клиенту, телефону или адресу..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as OrderSource | 'all')}
              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              <option value="all">Все каналы</option>
              {dicts.orderSources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.label}
                </option>
              ))}
            </select>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              <option value="all">Все месяцы</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {statusTabs.map((tab) => {
            const count =
              tab.id === 'all' ? orders.length : orders.filter((o) => o.status === tab.id).length;
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}{' '}
                <span className={active ? 'text-slate-300 font-mono' : 'text-slate-400 font-mono'}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders Table / Empty State */}
      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900">Заказов пока нет</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Оформите первый заказ: выберите товары из каталога компании, укажите контакты клиента
              и отслеживайте статус выполнения и оплату.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" />
            <span>Создать первый заказ</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
          Нет заказов, соответствующих выбранным фильтрам.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Заказ и срок</th>
                  <th className="py-2.5 px-3">Клиент</th>
                  <th className="py-2.5 px-3">Канал</th>
                  <th className="py-2.5 px-3">Статус</th>
                  <th className="py-2.5 px-3">Оплата</th>
                  <th className="py-2.5 px-3 text-right">Сумма</th>
                  <th className="py-2.5 px-4 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((ord) => {
                  const m = computeOrderMetrics(ord, expenses);
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => onSelectOrder(ord)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">№{ord.orderNumber}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {formatDateRu(ord.dueDate)} · {ord.dueTime}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {ord.clientName || ord.contactName || 'Без имени'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ord.contactPhone || '—'}
                          {ord.address ? ` · ${ord.address}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        <div>
                          {getDictionaryLabel(dicts.orderSources, ord.source, ORDER_SOURCE_LABELS)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Позиций: {m.selectedItemsCount}
                        </div>
                      </td>
                      <td
                        className="py-3 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={ord.status}
                          onChange={(e) =>
                            void onUpdateOrderQuick({
                              ...ord,
                              status: e.target.value as OrderStatus,
                            })
                          }
                          className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer ${getOrderStatusBadgeClass(dicts.orderStatuses, ord.status)}`}
                        >
                          {!dicts.orderStatuses.some((s) => s.id === ord.status) && (
                            <option value={ord.status}>
                              {getDictionaryLabel(
                                dicts.orderStatuses,
                                ord.status,
                                ORDER_STATUS_LABELS
                              )}
                            </option>
                          )}
                          {dicts.orderStatuses.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td
                        className="py-3 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={ord.paymentStatus}
                          onChange={(e) => {
                            const nextPay = e.target.value as PaymentStatus;
                            const nextPaid =
                              nextPay === 'paid' && ord.paidAmount < m.revenue
                                ? m.revenue
                                : ord.paidAmount;
                            void onUpdateOrderQuick({
                              ...ord,
                              paymentStatus: nextPay,
                              paidAmount: nextPaid,
                            });
                          }}
                          className={`px-2 py-1 text-[11px] font-medium border border-slate-200 rounded bg-white ${getPaymentStatusTextClass(dicts.paymentStatuses, ord.paymentStatus)}`}
                        >
                          {!dicts.paymentStatuses.some((p) => p.id === ord.paymentStatus) && (
                            <option value={ord.paymentStatus}>
                              {getDictionaryLabel(
                                dicts.paymentStatuses,
                                ord.paymentStatus,
                                PAYMENT_STATUS_LABELS
                              )}
                            </option>
                          )}
                          {dicts.paymentStatuses.map((ps) => (
                            <option key={ps.id} value={ps.id}>
                              {ps.label}
                            </option>
                          ))}
                        </select>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          Оплачено: {formatRub(ord.paidAmount)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900">{formatRub(m.revenue)}</div>
                        <div
                          className={`text-[10px] ${
                            m.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          Прибыль: {formatRub(m.netProfit)}
                        </div>
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPrintOrder(ord, 'client')}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            title="Печать бланка"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {allowTelegram && (
                            <button
                              type="button"
                              onClick={() => void onSendTelegram(ord)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-teal-50"
                              title="Отправить в Telegram"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
