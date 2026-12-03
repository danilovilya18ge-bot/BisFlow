import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Printer, Clock } from 'lucide-react';
import { CompanyDictionaries, ExpenseRecord, Order, OrderStatus } from '../types';
import {
  computeOrderMetrics,
  formatRub,
  getDictionaryLabel,
  getOrderStatusBadgeClass,
  ORDER_STATUS_LABELS,
  resolveCompanyDictionaries,
} from '../utils/calculations';

interface CalendarViewProps {
  orders: Order[];
  expenses: ExpenseRecord[];
  dictionaries?: CompanyDictionaries;
  onSelectOrder: (order: Order) => void;
  onCreateOrderOnDate: (dateIso: string) => void;
  onPrintOrder: (order: Order, mode: 'client' | 'internal') => void;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  orders,
  expenses,
  dictionaries,
  onSelectOrder,
  onCreateOrderOnDate,
  onPrintOrder,
}) => {
  const dicts = useMemo(() => resolveCompanyDictionaries(dictionaries), [dictionaries]);
  const today = new Date();
  const todayIso = toIsoDate(today);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });
  }, [orders, statusFilter]);

  const ordersByDate = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const o of filteredOrders) {
      const key = o.dueDate || '';
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(o);
      map.set(key, arr);
    }
    map.forEach((list) => list.sort((a, b) => (a.dueTime || '').localeCompare(b.dueTime || '')));
    return map;
  }, [filteredOrders]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: { iso: string; day: number; inMonth: boolean }[] = [];

    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth - 1, prevDays - i);
      cells.push({ iso: toIsoDate(d), day: d.getDate(), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      cells.push({ iso: toIsoDate(d), day, inMonth: true });
    }
    const trailing = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= trailing; day++) {
      const d = new Date(viewYear, viewMonth + 1, day);
      cells.push({ iso: toIsoDate(d), day, inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthSummary = useMemo(() => {
    const inMonth = filteredOrders.filter(
      (o) => (o.dueDate || '').startsWith(monthPrefix) && o.status !== 'cancelled'
    );
    const revenue = inMonth.reduce((s, o) => s + computeOrderMetrics(o, expenses).revenue, 0);
    const active = inMonth.filter((o) => o.status !== 'completed').length;
    return { count: inMonth.length, revenue, active };
  }, [filteredOrders, expenses, monthPrefix]);

  const selectedDayOrders = ordersByDate.get(selectedDay) || [];

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center border border-slate-200 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={goPrevMonth}
              className="p-2 hover:bg-slate-50 text-slate-600"
              aria-label="Предыдущий месяц"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-bold text-slate-900 min-w-[140px] text-center">
              {MONTHS_RU[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              className="p-2 hover:bg-slate-50 text-slate-600"
              aria-label="Следующий месяц"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewYear(today.getFullYear());
              setViewMonth(today.getMonth());
              setSelectedDay(todayIso);
            }}
            className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
          >
            Сегодня
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-3 text-slate-600">
            <span>
              Заказов: <strong className="font-mono text-slate-900">{monthSummary.count}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              В работе: <strong className="font-mono text-amber-700">{monthSummary.active}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Выручка:{' '}
              <strong className="font-mono text-slate-900">{formatRub(monthSummary.revenue)}</strong>
            </span>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'all')}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
          >
            <option value="all">Все статусы</option>
            {dicts.orderStatuses.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Calendar + Selected Day Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="py-2 text-center text-[11px] font-semibold text-slate-500 border-r last:border-r-0 border-slate-200"
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {monthCells.map((cell) => {
              const dayOrders = ordersByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDay;
              return (
                <div
                  key={cell.iso}
                  onClick={() => setSelectedDay(cell.iso)}
                  className={`min-h-[86px] sm:min-h-[104px] p-1.5 sm:p-2 border-r border-b border-slate-100 cursor-pointer transition-colors ${
                    !cell.inMonth ? 'bg-slate-50/70 text-slate-400' : 'bg-white'
                  } ${isSelected ? 'ring-2 ring-inset ring-teal-700 bg-teal-50/20' : 'hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        isToday
                          ? 'px-1.5 py-0.5 rounded bg-teal-700 text-white font-bold'
                          : cell.inMonth
                            ? 'font-semibold text-slate-800'
                            : 'text-slate-400'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayOrders.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-500">
                        {dayOrders.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {dayOrders.slice(0, 3).map((ord) => (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectOrder(ord);
                        }}
                        className={`w-full text-left px-1.5 py-0.5 rounded border text-[10px] truncate transition-opacity hover:opacity-80 ${getOrderStatusBadgeClass(dicts.orderStatuses, ord.status)}`}
                      >
                        <span className="font-mono">{ord.dueTime}</span>{' '}
                        <span className="font-medium">{ord.clientName || ord.orderNumber}</span>
                      </button>
                    ))}
                    {dayOrders.length > 3 && (
                      <div className="text-[10px] text-slate-500 pl-1">
                        + ещё {dayOrders.length - 3}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Day Agenda */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <div className="text-xs text-slate-500">Заказы на дату</div>
              <div className="text-sm font-bold font-mono text-slate-900">{selectedDay}</div>
            </div>
            <button
              type="button"
              onClick={() => onCreateOrderOnDate(selectedDay)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Создать заказ</span>
            </button>
          </div>

          {selectedDayOrders.length === 0 ? (
            <div className="py-8 text-center space-y-2 text-xs text-slate-500">
              <p>На выбранную дату заказов пока нет.</p>
              <button
                type="button"
                onClick={() => onCreateOrderOnDate(selectedDay)}
                className="text-teal-700 font-medium hover:underline"
              >
                Оформить заказ на {selectedDay}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {selectedDayOrders.map((ord) => {
                const m = computeOrderMetrics(ord, expenses);
                return (
                  <div
                    key={ord.id}
                    onClick={() => onSelectOrder(ord)}
                    className="p-3.5 rounded-md border border-slate-200 hover:border-slate-300 cursor-pointer space-y-2 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {ord.clientName || ord.contactName || `Заказ №${ord.orderNumber}`}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="font-mono">{ord.dueTime}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">№{ord.orderNumber}</span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded border shrink-0 ${getOrderStatusBadgeClass(dicts.orderStatuses, ord.status)}`}
                      >
                        {getDictionaryLabel(dicts.orderStatuses, ord.status, ORDER_STATUS_LABELS)}
                      </span>
                    </div>

                    {ord.address && (
                      <div className="text-[11px] text-slate-600 truncate">{ord.address}</div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {formatRub(m.revenue)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrintOrder(ord, 'client');
                          }}
                          className="p-1 text-slate-400 hover:text-slate-900 rounded hover:bg-slate-100"
                          title="Печать бланка"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
