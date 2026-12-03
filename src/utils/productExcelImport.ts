import * as XLSX from 'xlsx';
import { Product } from '../types';

function parseNum(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/₽|руб\.?|р\.?/gi, '')
    .replace(',', '.')
    .replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export type ImportedProductInput = Partial<Omit<Product, 'id'>> & {
  name: string;
  price: number;
};

export async function parseProductsFromExcelFile(
  file: File
): Promise<{ items: ImportedProductInput[]; skippedRows: number }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Файл не содержит листов с данными');
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (!rows.length) {
    throw new Error('Таблица пуста');
  }

  let headerIdx = -1;
  let colName = -1;
  let colSku = -1;
  let colCategory = -1;
  let colUnit = -1;
  let colPrice = -1;
  let colCost = -1;
  let colStock = -1;
  let colDesc = -1;
  let colStatus = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = (rows[i] || []).map((c) => String(c ?? '').trim().toLowerCase());
    const nameIdx = cells.findIndex(
      (c) => c.includes('назв') || c.includes('наимен') || c === 'товар' || c === 'name'
    );
    const priceIdx = cells.findIndex(
      (c) =>
        (c.includes('цен') || c.includes('прайс') || c === 'price') &&
        !c.includes('себест') &&
        !c.includes('закуп')
    );
    if (nameIdx >= 0 && priceIdx >= 0) {
      headerIdx = i;
      colName = nameIdx;
      colPrice = priceIdx;
      colSku = cells.findIndex((c) => c.includes('артикул') || c === 'sku' || c === 'код');
      colCategory = cells.findIndex((c) => c.includes('категор') || c.includes('раздел') || c === 'category');
      colUnit = cells.findIndex((c) => c.includes('ед') || c === 'unit');
      colCost = cells.findIndex((c) => c.includes('себест') || c.includes('закуп') || c === 'cost');
      colStock = cells.findIndex((c) => c.includes('остат') || c.includes('склад') || c === 'stock');
      colDesc = cells.findIndex((c) => c.includes('описан') || c.includes('коммент') || c === 'description');
      colStatus = cells.findIndex((c) => c.includes('статус') || c === 'status' || c === 'актив');
      break;
    }
  }

  if (headerIdx === -1) {
    // Fallback positional mapping: A=Название, B=Цена
    colName = 0;
    colPrice = 1;
    headerIdx = -1;
  }

  const items: ImportedProductInput[] = [];
  let skippedRows = 0;

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const name = String(row[colName] ?? '').trim();
    if (!name) continue;
    const price = parseNum(row[colPrice]);
    if (price < 0) {
      skippedRows += 1;
      continue;
    }

    const item: ImportedProductInput = { name, price };

    if (colSku >= 0) {
      item.sku = String(row[colSku] ?? '').trim();
    }
    if (colCategory >= 0) {
      const cat = String(row[colCategory] ?? '').trim();
      if (cat) item.category = cat;
    }
    if (colUnit >= 0) {
      const unit = String(row[colUnit] ?? '').trim();
      if (unit) item.unit = unit;
    }
    if (colCost >= 0) {
      const costRaw = String(row[colCost] ?? '').trim();
      if (costRaw !== '') {
        item.costPrice = Math.max(0, parseNum(costRaw));
      }
    }
    if (colStock >= 0) {
      const stockRaw = String(row[colStock] ?? '').trim();
      item.trackStock = stockRaw !== '';
      item.stock = item.trackStock ? Math.round(parseNum(stockRaw)) : 0;
    }
    if (colDesc >= 0) {
      item.description = String(row[colDesc] ?? '').trim();
    }
    if (colStatus >= 0) {
      const statusRaw = String(row[colStatus] ?? '').trim().toLowerCase();
      if (statusRaw !== '') {
        item.active = !['скрыт', 'скрыто', 'неактивен', 'нет', 'false', '0', 'hidden'].includes(
          statusRaw
        );
      }
    }

    items.push(item);
  }

  if (items.length === 0) {
    throw new Error('Не найдено ни одной валидной строки с названием и ценой товара');
  }

  return { items, skippedRows };
}

export function exportProductsToExcel(products: Product[], companyName = 'BisFlow'): void {
  const rows = products.map((p, idx) => ({
    '№': idx + 1,
    Артикул: p.sku || '',
    Название: p.name,
    Категория: p.category,
    'Ед. изм.': p.unit || 'шт',
    'Цена продажи (₽)': p.price,
    'Себестоимость (₽)': p.costPrice || 0,
    Остаток: p.trackStock ? p.stock ?? 0 : '',
    Статус: p.active ? 'Активен' : 'Скрыт',
    Описание: p.description || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 36 },
    { wch: 22 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 12 },
    { wch: 36 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Каталог');
  const safeName = companyName.replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_').slice(0, 30) || 'BisFlow';
  XLSX.writeFile(wb, `${safeName}_Каталог_Товаров.xlsx`);
}

export function downloadProductsTemplateExcel(): void {
  const sample = [
    {
      Артикул: 'SKU-001',
      Название: 'Базовый товар (пример)',
      Категория: 'Основная категория',
      'Ед. изм.': 'шт',
      Цена: 2500,
      Себестоимость: 1100,
      Остаток: 20,
      Описание: 'Краткое описание позиции',
    },
    {
      Артикул: 'SRV-002',
      Название: 'Доставка / услуга (пример)',
      Категория: 'Услуги',
      'Ед. изм.': 'усл',
      Цена: 600,
      Себестоимость: 300,
      Остаток: '',
      Описание: 'Оставьте остаток пустым, если это услуга',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 32 },
    { wch: 22 },
    { wch: 10 },
    { wch: 12 },
    { wch: 15 },
    { wch: 10 },
    { wch: 36 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Шаблон');
  XLSX.writeFile(wb, 'BisFlow_Шаблон_Товаров.xlsx');
}
