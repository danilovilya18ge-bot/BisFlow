import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Company, Product } from '../types';
import { formatRub, PRODUCT_UNITS } from '../utils/calculations';
import {
  downloadProductsTemplateExcel,
  exportProductsToExcel,
  parseProductsFromExcelFile,
} from '../utils/productExcelImport';
import type { BatchImportProductsResult } from '../utils/apiClient';

interface ProductsCatalogViewProps {
  company: Company;
  products: Product[];
  onSaveProduct: (product: Product, isCreate: boolean) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onBatchImportProducts: (
    items: Partial<Omit<Product, 'id'>>[]
  ) => Promise<BatchImportProductsResult>;
}

interface ProductDraft {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: string;
  costPrice: string;
  stock: string;
  trackStock: boolean;
  description: string;
  active: boolean;
}

function emptyDraft(): ProductDraft {
  return {
    id: `prd-${Date.now()}`,
    sku: '',
    name: '',
    category: 'Основная категория',
    unit: 'шт',
    price: '',
    costPrice: '',
    stock: '0',
    trackStock: false,
    description: '',
    active: true,
  };
}

function productToDraft(p: Product): ProductDraft {
  return {
    id: p.id,
    sku: p.sku || '',
    name: p.name,
    category: p.category || 'Основная категория',
    unit: p.unit || 'шт',
    price: String(p.price ?? 0),
    costPrice: String(p.costPrice ?? 0),
    stock: String(p.stock ?? 0),
    trackStock: Boolean(p.trackStock),
    description: p.description || '',
    active: p.active !== false,
  };
}

export const ProductsCatalogView: React.FC<ProductsCatalogViewProps> = ({
  company,
  products,
  onSaveProduct,
  onDeleteProduct,
  onBatchImportProducts,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'hidden'>('all');
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter === 'active' && !p.active) return false;
      if (statusFilter === 'hidden' && p.active) return false;
      if (q) {
        const hay = `${p.name} ${p.sku || ''} ${p.category} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, statusFilter]);

  const stats = useMemo(() => {
    const activeCount = products.filter((p) => p.active).length;
    const withMargin = products.filter((p) => p.price > 0 && (p.costPrice || 0) > 0);
    const avgMargin = withMargin.length
      ? Math.round(
          (withMargin.reduce((sum, p) => sum + ((p.price - (p.costPrice || 0)) / p.price) * 100, 0) /
            withMargin.length) *
            10
        ) / 10
      : 0;
    const lowStock = products.filter((p) => p.trackStock && (p.stock ?? 0) <= 3).length;
    return { total: products.length, activeCount, avgMargin, lowStock };
  }, [products]);

  const openCreate = () => {
    setDraft(emptyDraft());
    setIsNew(true);
  };

  const openEdit = (product: Product) => {
    setDraft(productToDraft(product));
    setIsNew(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.name.trim()) return;
    setSaving(true);
    try {
      const payload: Product = {
        id: draft.id,
        sku: draft.sku.trim(),
        name: draft.name.trim(),
        category: draft.category.trim() || 'Основная категория',
        unit: draft.unit.trim() || 'шт',
        price: Math.max(0, Number(draft.price) || 0),
        costPrice: Math.max(0, Number(draft.costPrice) || 0),
        stock: Math.round(Number(draft.stock) || 0),
        trackStock: draft.trackStock,
        description: draft.description.trim(),
        active: draft.active,
      };
      await onSaveProduct(payload, isNew);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product: Product) => {
    await onSaveProduct({ ...product, active: !product.active }, false);
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    setImportMessage(null);
    try {
      const { items, skippedRows } = await parseProductsFromExcelFile(file);
      const result = await onBatchImportProducts(items);
      const summaryParts: string[] = [];
      if (result.added > 0) summaryParts.push(`добавлено новых: ${result.added}`);
      if (result.updated > 0) summaryParts.push(`обновлено существующих: ${result.updated}`);
      if (result.unchanged > 0) summaryParts.push(`без изменений: ${result.unchanged}`);
      if (result.skippedByLimit > 0) {
        summaryParts.push(`пропущено по лимиту тарифа: ${result.skippedByLimit}`);
      }
      if (skippedRows > 0) summaryParts.push(`пропущено строк: ${skippedRows}`);
      setImportMessage({
        tone: result.skippedByLimit > 0 && result.added === 0 && result.updated === 0 ? 'error' : 'success',
        text:
          summaryParts.length > 0
            ? `Импорт завершён — ${summaryParts.join(' · ')}`
            : 'Все позиции из файла уже актуальны в каталоге',
      });
    } catch (err) {
      setImportMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Не удалось прочитать файл Excel',
      });
    } finally {
      setImporting(false);
    }
  };

  const draftPriceNum = Number(draft?.price) || 0;
  const draftCostNum = Number(draft?.costPrice) || 0;
  const draftMarginPct =
    draftPriceNum > 0 ? Math.round(((draftPriceNum - draftCostNum) / draftPriceNum) * 1000) / 10 : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Товары и услуги
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Каталог компании «{company.name}» — цены, себестоимость, маржа и остатки
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => downloadProductsTemplateExcel()}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Шаблон
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-700" />
            {importing ? 'Импорт…' : 'Импорт Excel'}
          </button>
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => exportProductsToExcel(products, company.name)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Экспорт
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить позицию
          </button>
        </div>
      </div>

      {importMessage && (
        <div
          className={`p-3 rounded-md border text-xs flex items-center justify-between gap-3 ${
            importMessage.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{importMessage.text}</span>
          <button
            type="button"
            onClick={() => setImportMessage(null)}
            className="p-0.5 hover:opacity-70"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-medium text-slate-500">Всего позиций</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-medium text-slate-500">Активных в продаже</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
            {stats.activeCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-medium text-slate-500">Средняя маржа</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {stats.avgMargin}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-medium text-slate-500">Низкий остаток (≤ 3)</div>
          <div
            className={`text-xl font-bold mt-1 font-mono tabular-nums ${
              stats.lowStock > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {stats.lowStock}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по названию, артикулу или описанию…"
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">Все категории ({categories.length})</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'hidden')}
          className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">Все статусы</option>
          <option value="active">Только активные</option>
          <option value="hidden">Только скрытые</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <div className="text-sm font-semibold text-slate-800">
              {products.length === 0 ? 'В каталоге пока нет позиций' : 'Ничего не найдено'}
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {products.length === 0
                ? 'Добавьте первый товар или услугу вручную либо загрузите прайс-лист из Excel.'
                : 'Попробуйте изменить строку поиска или сбросить фильтр категорий.'}
            </p>
            {products.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить первую позицию
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Товар / Услуга</th>
                  <th className="py-2.5 px-3">Категория</th>
                  <th className="py-2.5 px-3 text-right">Цена</th>
                  <th className="py-2.5 px-3 text-right">Себестоимость</th>
                  <th className="py-2.5 px-3 text-right">Маржа</th>
                  <th className="py-2.5 px-3 text-right">Остаток</th>
                  <th className="py-2.5 px-3 text-center">Статус</th>
                  <th className="py-2.5 px-4 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((p) => {
                  const cost = p.costPrice || 0;
                  const margin = p.price > 0 ? Math.round(((p.price - cost) / p.price) * 100) : 0;
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/80 transition-colors ${!p.active ? 'opacity-60' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          {p.sku && <span className="font-mono text-slate-600">{p.sku}</span>}
                          <span>ед.: {p.unit || 'шт'}</span>
                          {p.description && (
                            <span className="truncate max-w-[260px]">· {p.description}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{p.category}</td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatRub(p.price)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {cost > 0 ? formatRub(cost) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {p.price > 0 && cost > 0 ? (
                          <span
                            className={
                              margin >= 30
                                ? 'text-emerald-700 font-semibold'
                                : margin >= 15
                                  ? 'text-slate-700'
                                  : 'text-amber-700 font-semibold'
                            }
                          >
                            {margin}%
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {p.trackStock ? (
                          <span
                            className={
                              (p.stock ?? 0) <= 3
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            {p.stock ?? 0} {p.unit}
                          </span>
                        ) : (
                          <span className="text-slate-400">Без учёта</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(p)}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition-colors ${
                            p.active
                              ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              : 'text-slate-500 bg-slate-100 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {p.active ? 'Активен' : 'Скрыт'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === p.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteProduct(p.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded hover:bg-rose-700"
                            >
                              Удалить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Отмена
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                              title="Редактировать"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Удалить"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden my-6">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {isNew ? 'Новая позиция каталога' : 'Редактировать позицию'}
              </h2>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Название товара или услуги *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={200}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Например: Свеча ароматическая 200 мл"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Артикул (SKU)</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={draft.sku}
                    onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                    placeholder="SKU-001"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Категория</label>
                  <input
                    type="text"
                    list="bisflow-product-categories"
                    maxLength={100}
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                  <datalist id="bisflow-product-categories">
                    {categories.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Ед. изм.</label>
                  <select
                    value={draft.unit}
                    onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Цена продажи (₽) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Себестоимость (₽)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draft.costPrice}
                    onChange={(e) => setDraft({ ...draft, costPrice: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {draftPriceNum > 0 && draftCostNum > 0 && (
                <div className="px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <span className="text-slate-600">Прибыль с 1 {draft.unit}:</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {formatRub(draftPriceNum - draftCostNum)} ({draftMarginPct}%)
                  </span>
                </div>
              )}

              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.trackStock}
                    onChange={(e) => setDraft({ ...draft, trackStock: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  Вести складской учёт остатков
                </label>
                {draft.trackStock && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600">Текущий остаток:</span>
                    <input
                      type="number"
                      value={draft.stock}
                      onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
                      className="w-28 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                    />
                    <span className="text-xs text-slate-500">{draft.unit}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Описание</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Параметры, комплектация или заметка для менеджера"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md resize-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-700"
                />
                Позиция активна и доступна для выбора в заказах
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md"
                >
                  {saving ? 'Сохраняем…' : isNew ? 'Добавить в каталог' : 'Сохранить изменения'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
