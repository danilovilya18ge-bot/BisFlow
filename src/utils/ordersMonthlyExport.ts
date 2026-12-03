import * as XLSX from 'xlsx';
import { Company, CompanyDictionaries, ExpenseRecord, Order } from '../types';
import {
  computeOrderMetrics,
  formatDateRu,
  getDictionaryLabel,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  resolveCompanyDictionaries,
} from './calculations';

export function exportOrdersMonthlyExcel(
  orders: Order[],
  expenses: ExpenseRecord[],
  monthKey: string,
  company?: Company | null,
  dictionaries?: CompanyDictionaries
): { count: number; fileName: string } {
  const dicts = resolveCompanyDictionaries(dictionaries);
  const filtered = orders
    .filter((o) => (monthKey === 'all' ? true : (o.dueDate || '').startsWith(monthKey)))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  const rows = filtered.map((o, idx) => {
    const m = computeOrderMetrics(o, expenses);
    return {
      '№': idx + 1,
      'Номер заказа': o.orderNumber,
      'Дата исполнения': formatDateRu(o.dueDate),
      Время: o.dueTime || '',
      Клиент: o.clientName || o.contactName || '',
      Телефон: o.contactPhone || '',
      Адрес: o.address || '',
      Канал: getDictionaryLabel(dicts.orderSources, o.source, ORDER_SOURCE_LABELS),
      Статус: getDictionaryLabel(dicts.orderStatuses, o.status, ORDER_STATUS_LABELS),
      'Статус оплаты': getDictionaryLabel(
        dicts.paymentStatuses,
        o.paymentStatus,
        PAYMENT_STATUS_LABELS
      ),
      'Позиций': m.selectedItemsCount,
      'Сумма заказа (₽)': m.revenue,
      'Оплачено (₽)': o.paidAmount || 0,
      'Долг (₽)': m.balanceDue,
      'Расходы / Себест. (₽)': m.totalExpenses,
      'Прибыль (₽)': m.netProfit,
      'Маржа (%)': m.marginPercent,
      Менеджер: o.managerName || '',
      Исполнитель: o.courierName || '',
      Комментарий: o.notes || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(
    rows.length
      ? rows
      : [
          {
            'Номер заказа': 'Нет заказов за выбранный период',
          },
        ]
  );
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 14 },
    { wch: 8 },
    { wch: 24 },
    { wch: 18 },
    { wch: 28 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 10 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Заказы');
  const prefix = (company?.name || 'BisFlow').replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_').slice(0, 24);
  const fileName = `${prefix}_Заказы_${monthKey}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { count: filtered.length, fileName };
}
