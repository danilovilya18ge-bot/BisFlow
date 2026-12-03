import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, X, Users, ShoppingBag } from 'lucide-react';
import { Client, ClientType, ExpenseRecord, Order } from '../types';
import {
  CLIENT_TYPE_LABELS,
  computeOrderMetrics,
  formatDateRu,
  formatRub,
  normalizePhone,
} from '../utils/calculations';

interface ClientsViewProps {
  clients: Client[];
  orders: Order[];
  expenses: ExpenseRecord[];
  onCreateClient: (data: Omit<Client, 'id' | 'createdAt'>) => Promise<Client>;
  onUpdateClient: (client: Client) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onSelectOrder: (order: Order) => void;
  onCreateOrderForClient: (client: Client) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  orders,
  expenses,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onSelectOrder,
  onCreateOrderForClient,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ClientType | 'all'>('all');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Client | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const clientMetricsMap = useMemo(() => {
    const map = new Map<string, { orders: Order[]; revenue: number }>();
    for (const c of clients) {
      const cPhone = normalizePhone(c.phone);
      const matchedOrders = orders.filter(
        (o) =>
          o.clientId === c.id ||
          (cPhone.length >= 7 && normalizePhone(o.contactPhone) === cPhone)
      );
      const revenue = matchedOrders
        .filter((o) => o.status !== 'cancelled')
        .reduce((s, o) => s + computeOrderMetrics(o, expenses).revenue, 0);
      map.set(c.id, { orders: matchedOrders, revenue });
    }
    return map;
  }, [clients, orders, expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (typeFilter !== 'all' && c.type !== typeFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [clients, search, typeFilter]);

  const selectedClient = clients.find((c) => c.id === selectedClientId) || null;
  const selectedClientData = selectedClient ? clientMetricsMap.get(selectedClient.id) : null;

  const openNew = () => {
    setEditing({
      id: `cl-${Date.now()}`,
      name: '',
      type: 'individual',
      company: '',
      phone: '',
      address: '',
      email: '',
      telegram: '',
      notes: '',
      createdAt: new Date().toISOString(),
    });
    setIsNew(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    try {
      if (isNew) {
        const created = await onCreateClient({
          name: editing.name.trim(),
          type: editing.type,
          company: editing.company?.trim(),
          phone: editing.phone.trim() || '—',
          address: editing.address?.trim(),
          email: editing.email?.trim(),
          telegram: editing.telegram?.trim(),
          notes: editing.notes?.trim(),
        });
        setSelectedClientId(created.id);
      } else {
        await onUpdateClient({
          ...editing,
          name: editing.name.trim(),
          phone: editing.phone.trim() || '—',
        });
      }
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">База клиентов</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Клиенты автоматически добавляются при создании заказов · Всего: {clients.length}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Добавить клиента</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по имени, компании, телефону или email..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ClientType | 'all')}
          className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">Все типы клиентов</option>
          {(Object.keys(CLIENT_TYPE_LABELS) as ClientType[]).map((t) => (
            <option key={t} value={t}>
              {CLIENT_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {clients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900">Клиентов пока нет</h3>
            <p className="text-xs text-slate-500">
              Добавьте первого покупателя вручную или оформите заказ — карточка клиента создастся
              автоматически.
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить клиента</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Клиент</th>
                    <th className="py-2.5 px-3">Тип</th>
                    <th className="py-2.5 px-3">Контакты</th>
                    <th className="py-2.5 px-3 text-right">Заказов</th>
                    <th className="py-2.5 px-3 text-right">Сумма покупок</th>
                    <th className="py-2.5 px-4 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((c) => {
                    const stats = clientMetricsMap.get(c.id) || { orders: [], revenue: 0 };
                    const isSelected = selectedClientId === c.id;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedClientId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{c.name}</div>
                          {c.company && (
                            <div className="text-[11px] text-slate-500">{c.company}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {CLIENT_TYPE_LABELS[c.type] || c.type}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          <div className="font-mono text-[11px]">{c.phone}</div>
                          {c.email && <div className="text-[11px] text-slate-400">{c.email}</div>}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {stats.orders.length}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatRub(stats.revenue)}
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onCreateOrderForClient(c)}
                              className="p-1.5 text-teal-700 hover:bg-teal-50 rounded"
                              title="Новый заказ для клиента"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(c);
                                setIsNew(false);
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              title="Редактировать"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedClientId === c.id) setSelectedClientId(null);
                                void onDeleteClient(c.id);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded hover:bg-rose-50"
                              title="Удалить"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            {selectedClient ? (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{selectedClient.name}</h3>
                    <p className="text-xs text-slate-500">
                      {CLIENT_TYPE_LABELS[selectedClient.type]}
                      {selectedClient.company ? ` · ${selectedClient.company}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateOrderForClient(selectedClient)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
                  >
                    + Заказ
                  </button>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div>
                    Телефон: <strong className="font-mono text-slate-900">{selectedClient.phone}</strong>
                  </div>
                  {selectedClient.email && (
                    <div>
                      Email: <span className="text-slate-900">{selectedClient.email}</span>
                    </div>
                  )}
                  {selectedClient.telegram && (
                    <div>
                      Telegram: <span className="font-mono text-slate-900">{selectedClient.telegram}</span>
                    </div>
                  )}
                  {selectedClient.address && (
                    <div>
                      Адрес: <span className="text-slate-900">{selectedClient.address}</span>
                    </div>
                  )}
                  {selectedClient.notes && (
                    <div className="pt-2 text-slate-500">{selectedClient.notes}</div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    История заказов ({selectedClientData?.orders.length || 0})
                  </div>
                  {(selectedClientData?.orders || []).length === 0 ? (
                    <p className="text-xs text-slate-400">У клиента пока нет заказов.</p>
                  ) : (
                    <div className="space-y-2">
                      {(selectedClientData?.orders || []).map((ord) => {
                        const m = computeOrderMetrics(ord, expenses);
                        return (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => onSelectOrder(ord)}
                            className="w-full text-left p-2.5 rounded-md border border-slate-200 hover:border-slate-300 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-mono font-bold text-slate-900">
                                №{ord.orderNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatDateRu(ord.dueDate)}
                              </div>
                            </div>
                            <span className="font-mono font-semibold text-slate-900">
                              {formatRub(m.revenue)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Выберите клиента в таблице, чтобы увидеть контакты и историю заказов.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Client Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {isNew ? 'Новый клиент' : 'Редактирование клиента'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Имя / ФИО *</label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Тип</label>
                  <select
                    value={editing.type}
                    onChange={(e) => setEditing({ ...editing, type: e.target.value as ClientType })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {(Object.keys(CLIENT_TYPE_LABELS) as ClientType[]).map((t) => (
                      <option key={t} value={t}>
                        {CLIENT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Телефон *</label>
                  <input
                    type="tel"
                    value={editing.phone}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Компания</label>
                  <input
                    type="text"
                    value={editing.company || ''}
                    onChange={(e) => setEditing({ ...editing, company: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editing.email || ''}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Адрес доставки</label>
                <input
                  type="text"
                  value={editing.address || ''}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Примечание</label>
                <textarea
                  rows={2}
                  value={editing.notes || ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60"
                >
                  {saving ? 'Сохранение...' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
