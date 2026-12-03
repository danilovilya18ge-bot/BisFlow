import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Company, CompanyDictionaries, Order } from '../types';
import {
  computeOrderMetrics,
  formatDateRu,
  formatRub,
  getDictionaryLabel,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  resolveCompanyDictionaries,
} from '../utils/calculations';
import { printCurrentDocument } from '../utils/pdfExport';

interface PrintEstimateModalProps {
  company: Company;
  order: Order;
  dictionaries?: CompanyDictionaries;
  initialMode: 'client' | 'internal';
  onClose: () => void;
}

export const PrintEstimateModal: React.FC<PrintEstimateModalProps> = ({
  company,
  order,
  dictionaries,
  initialMode,
  onClose,
}) => {
  const [mode, setMode] = useState<'client' | 'internal'>(initialMode);
  const dicts = resolveCompanyDictionaries(dictionaries);
  const metrics = computeOrderMetrics(order);
  const activeItems = (order.items || []).filter((i) => i.quantity > 0);

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white rounded-lg shadow-lg overflow-hidden my-4 print:my-0 print:shadow-none">
        {/* Toolbar */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setMode('client')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === 'client' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Бланк для клиента
            </button>
            <button
              type="button"
              onClick={() => setMode('internal')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === 'internal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Лист сборки (внутренний)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => printCurrentDocument()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Печать / Сохранить PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md bg-white"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="print-only-container p-6 sm:p-10 space-y-6 text-slate-900">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xl font-bold tracking-tight">{company.name}</div>
              <div className="text-xs text-slate-500 mt-1 space-y-0.5">
                {company.taxId && <div>{company.taxId}</div>}
                {company.address && <div>{company.address}</div>}
                <div>
                  {[company.phone, company.email].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {mode === 'client' ? 'Смета / Бланк заказа' : 'Лист сборки и комплектации'}
              </div>
              <div className="text-lg font-bold font-mono mt-0.5">№ {order.orderNumber}</div>
              <div className="text-xs text-slate-600 font-mono">
                Срок: {formatDateRu(order.dueDate)} {order.dueTime}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-slate-500">Заказчик</div>
              <div className="font-bold text-slate-900">
                {order.clientName || order.contactName || '—'}
              </div>
              {order.contactPhone && <div className="font-mono">{order.contactPhone}</div>}
              {order.address && <div className="text-slate-700">{order.address}</div>}
            </div>
            <div className="space-y-1 sm:text-right">
              <div className="font-semibold text-slate-500">Детали исполнения</div>
              <div>
                Статус: {getDictionaryLabel(dicts.orderStatuses, order.status, ORDER_STATUS_LABELS)}
              </div>
              {mode === 'client' && (
                <div>
                  Оплата:{' '}
                  {getDictionaryLabel(
                    dicts.paymentStatuses,
                    order.paymentStatus,
                    PAYMENT_STATUS_LABELS
                  )}
                </div>
              )}
              {order.managerName && <div>Менеджер: {order.managerName}</div>}
              {order.courierName && <div>Исполнитель / курьер: {order.courierName}</div>}
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-50 text-[11px] font-semibold text-slate-700">
                <th className="py-2 px-2 w-10">№</th>
                <th className="py-2 px-2">Наименование</th>
                <th className="py-2 px-2 text-center">Кол-во</th>
                {mode === 'client' && <th className="py-2 px-2 text-right">Цена</th>}
                {mode === 'client' && <th className="py-2 px-2 text-right">Сумма</th>}
                {mode === 'internal' && <th className="py-2 px-2 text-center w-24">Проверено</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeItems.map((item, idx) => (
                <tr key={item.productId}>
                  <td className="py-2.5 px-2 font-mono text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-2">
                    <div className="font-medium text-slate-900">{item.name}</div>
                    {item.sku && <div className="text-[10px] font-mono text-slate-400">{item.sku}</div>}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                    {item.quantity} {item.unit || 'шт'}
                  </td>
                  {mode === 'client' && (
                    <td className="py-2.5 px-2 text-right font-mono whitespace-nowrap">
                      {formatRub(item.price)}
                    </td>
                  )}
                  {mode === 'client' && (
                    <td className="py-2.5 px-2 text-right font-mono font-semibold whitespace-nowrap">
                      {formatRub(item.price * item.quantity)}
                    </td>
                  )}
                  {mode === 'internal' && (
                    <td className="py-2.5 px-2 text-center">
                      <span className="inline-block w-4 h-4 border border-slate-400 rounded-xs" />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {mode === 'client' && (
            <div className="flex justify-end pt-2">
              <div className="w-full max-w-xs space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Сумма по позициям:</span>
                  <span className="font-mono">{formatRub(metrics.itemsSubtotal)}</span>
                </div>
                {Boolean(order.discountPercent) && (
                  <div className="flex justify-between text-slate-600">
                    <span>Скидка ({order.discountPercent}%):</span>
                    <span className="font-mono">
                      -{formatRub(metrics.itemsSubtotal - metrics.discountedSubtotal)}
                    </span>
                  </div>
                )}
                {metrics.deliveryFee > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Доставка:</span>
                    <span className="font-mono">{formatRub(metrics.deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-300">
                  <span>Итого к оплате:</span>
                  <span className="font-mono">{formatRub(metrics.revenue)}</span>
                </div>
                {order.paidAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Внесено / Остаток:</span>
                    <span className="font-mono">
                      {formatRub(order.paidAmount)} / {formatRub(metrics.balanceDue)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {(order.notes || (mode === 'internal' && order.internalNotes)) && (
            <div className="pt-4 border-t border-slate-200 space-y-2 text-xs">
              {order.notes && (
                <div>
                  <span className="font-semibold text-slate-700">Комментарий клиента: </span>
                  <span className="text-slate-600">{order.notes}</span>
                </div>
              )}
              {mode === 'internal' && order.internalNotes && (
                <div>
                  <span className="font-semibold text-slate-700">Примечание для сборки: </span>
                  <span className="text-slate-600">{order.internalNotes}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
