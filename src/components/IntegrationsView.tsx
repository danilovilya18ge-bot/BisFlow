import React, { useEffect, useState } from 'react';
import { Send, Save, RefreshCw, Check, Plug, Lock } from 'lucide-react';
import { AppSettings, Company, SyncLogEntry } from '../types';
import { getPlanDefinition } from '../data/plans';

interface IntegrationsViewProps {
  company: Company;
  settings: AppSettings;
  syncLogs: SyncLogEntry[];
  onSaveSettings: (settings: AppSettings) => Promise<void>;
  onTestTelegram: (botToken: string, chatId: string) => Promise<{ ok?: boolean; error?: string; simulated?: boolean }>;
  onSyncPayments: () => Promise<void>;
  onGoToPlans?: () => void;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  company,
  settings,
  syncLogs,
  onSaveSettings,
  onTestTelegram,
  onSyncPayments,
  onGoToPlans,
}) => {
  const planDef = getPlanDefinition(company.plan);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [tgResult, setTgResult] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  if (!planDef.allowTelegramAndIntegrations) {
    return (
      <div className="max-w-2xl bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-slate-900">
          <Lock className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-bold">Telegram-уведомления и интеграции</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          На базовом тарифе «{planDef.name}» Telegram-уведомления и интеграции не включены.
          Перейдите на тариф «Бизнес» или «Профи», чтобы подключить Telegram-бота и сверку оплат.
        </p>
        {onGoToPlans && (
          <button
            type="button"
            onClick={onGoToPlans}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            Выбрать тариф
          </button>
        )}
      </div>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTestTg = async () => {
    setTestingTg(true);
    setTgResult(null);
    try {
      const res = await onTestTelegram(draft.telegram.botToken, draft.telegram.chatId);
      if (res.ok) {
        setTgResult('Тестовое сообщение успешно отправлено в Telegram.');
      } else if (res.simulated) {
        setTgResult('Укажите Bot Token и Chat ID для реальной отправки уведомлений.');
      } else {
        setTgResult(res.error || 'Не удалось отправить сообщение.');
      }
    } finally {
      setTestingTg(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Telegram Bot */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Send className="w-4 h-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Telegram-уведомления</h2>
              <p className="text-xs text-slate-500">
                Отправляйте карточки заказов в рабочий чат команды в один клик
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60"
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Сохраняем...' : saved ? 'Сохранено' : 'Сохранить'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Telegram Bot Token
            </label>
            <input
              type="password"
              value={draft.telegram.botToken}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  telegram: { ...draft.telegram, botToken: e.target.value },
                })
              }
              placeholder="123456:ABC-DEF..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Chat ID</label>
            <input
              type="text"
              value={draft.telegram.chatId}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  telegram: { ...draft.telegram, chatId: e.target.value },
                })
              }
              placeholder="-1001234567890"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.telegram.enabled}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  telegram: { ...draft.telegram, enabled: e.target.checked },
                })
              }
              className="rounded border-slate-300 text-teal-700"
            />
            <span>Включить уведомления в Telegram</span>
          </label>

          <button
            type="button"
            onClick={() => void handleTestTg()}
            disabled={testingTg}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testingTg ? 'Отправка...' : 'Отправить тест'}</span>
          </button>
        </div>

        {tgResult && (
          <div className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700">
            {tgResult}
          </div>
        )}
      </div>

      {/* Payment Sync */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Plug className="w-4 h-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Сверка оплат</h3>
              <p className="text-xs text-slate-500">
                Автоматическое обновление статусов оплаты по внесённым суммам
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSyncPayments()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Сверить сейчас</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Платёжный провайдер
            </label>
            <select
              value={draft.paymentSyncProvider}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  paymentSyncProvider: e.target.value as AppSettings['paymentSyncProvider'],
                })
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
            >
              <option value="yookassa">ЮKassa</option>
              <option value="tinkoff">Т-Банк Эквайринг</option>
              <option value="sber">СберБизнес</option>
              <option value="manual_crm">Ручной учёт в CRM</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sync Log */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-bold text-slate-900">
          Журнал событий ({syncLogs.length})
        </div>
        {syncLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            События уведомлений и синхронизаций появятся здесь.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-2.5 flex items-start justify-between gap-4 text-xs"
              >
                <div className="min-w-0">
                  <div className="text-slate-900">{log.message}</div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {log.channel} · {new Date(log.timestamp).toLocaleString('ru-RU')}
                  </div>
                </div>
                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    log.status === 'success'
                      ? 'text-emerald-700'
                      : log.status === 'error'
                        ? 'text-rose-700'
                        : 'text-slate-500'
                  }`}
                >
                  {log.status === 'success'
                    ? 'Выполнено'
                    : log.status === 'error'
                      ? 'Ошибка'
                      : 'Тест'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
