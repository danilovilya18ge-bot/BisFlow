import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User,
  X,
} from 'lucide-react';
import { PlanId } from '../types';
import { PLAN_LABELS } from '../data/plans';
import { confirmPasswordReset, requestPasswordReset } from '../utils/apiClient';

export type AuthModalMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthModalProps {
  initialMode: AuthModalMode;
  selectedPlan?: PlanId;
  initialResetToken?: string | null;
  onLogin: (login: string, password: string) => Promise<void>;
  onRegister: (input: {
    login: string;
    password: string;
    name: string;
    email: string;
    preferredPlan?: PlanId;
  }) => Promise<void>;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthModal: React.FC<AuthModalProps> = ({
  initialMode,
  selectedPlan = 'start',
  initialResetToken = null,
  onLogin,
  onRegister,
  onClose,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialResetToken ? 'reset' : initialMode);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot / Reset password states
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotResult, setForgotResult] = useState<{
    message: string;
    previewResetUrl?: string;
  } | null>(null);
  const [resetToken, setResetToken] = useState(initialResetToken || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetDoneLogin, setResetDoneLogin] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialResetToken) {
      setResetToken(initialResetToken);
      setMode('reset');
      setError(null);
    }
  }, [initialResetToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
        setError('Укажите корректный e-mail — он обязателен для регистрации и восстановления пароля.');
        return;
      }
    }

    if (mode === 'forgot') {
      const cleanEmail = forgotEmail.trim().toLowerCase();
      if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
        setError('Введите корректный e-mail, указанный при регистрации.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await requestPasswordReset(cleanEmail);
        setForgotResult({
          message: res.message,
          previewResetUrl: res.previewResetUrl,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось отправить ссылку восстановления.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (newPassword.length < 6) {
        setError('Новый пароль должен содержать минимум 6 символов.');
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError('Пароли не совпадают.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await confirmPasswordReset(resetToken, newPassword);
        setResetDoneLogin(res.login);
        setLogin(res.login);
        setPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось обновить пароль.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin(login.trim(), password);
      } else {
        await onRegister({
          login: login.trim(),
          password,
          name: name.trim() || login.trim(),
          email: email.trim().toLowerCase(),
          preferredPlan: selectedPlan,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Произошла ошибка. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPreviewResetLink = (previewUrl: string) => {
    try {
      const parsed = new URL(previewUrl, window.location.origin);
      const token = parsed.searchParams.get('reset_token') || '';
      if (token) {
        setResetToken(token);
        setResetDoneLogin(null);
        setError(null);
        setMode('reset');
      }
    } catch {
      setError('Не удалось разобрать ссылку восстановления.');
    }
  };

  const handleDemoFill = async () => {
    setError(null);
    setMode('login');
    setLogin('demo');
    setPassword('demo123');
    setSubmitting(true);
    try {
      await onLogin('demo', 'demo123');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти в тестовую компанию');
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'login'
      ? 'Вход в BisFlow'
      : mode === 'register'
        ? 'Регистрация аккаунта'
        : mode === 'forgot'
          ? 'Восстановление пароля'
          : 'Установка нового пароля';

  const modalSubtitle =
    mode === 'login'
      ? 'Введите логин (или e-mail) и пароль вашей учётной записи'
      : mode === 'register'
        ? `Выбранный тариф: ${PLAN_LABELS[selectedPlan]}`
        : mode === 'forgot'
          ? 'Отправим ссылку для смены пароля на ваш e-mail'
          : 'Задайте новый пароль для входа в BisFlow';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-6">
        {/* Top bar */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
              BF
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">{modalTitle}</h2>
              <p className="text-[11px] text-slate-500 truncate">{modalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md shrink-0"
            aria-label="Закрыть окно входа"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher for login / register */}
        {(mode === 'login' || mode === 'register') && (
          <div className="px-5 sm:px-6 pt-5">
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Вход
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Регистрация
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {/* FORGOT PASSWORD VIEW */}
          {mode === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setForgotResult(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Вернуться ко входу
              </button>

              {forgotResult ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                      Запрос обработан
                    </div>
                    <p className="leading-relaxed">{forgotResult.message}</p>
                  </div>

                  {forgotResult.previewResetUrl && (
                    <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5">
                      <div className="text-[11px] font-semibold text-amber-900">
                        Ссылка смены пароля (предпросмотр без SMTP):
                      </div>
                      <div className="text-[11px] font-mono text-amber-950 break-all bg-white/80 p-2 rounded border border-amber-200/80">
                        {forgotResult.previewResetUrl}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenPreviewResetLink(forgotResult.previewResetUrl!)}
                        className="w-full py-2 px-3 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Перейти по ссылке и сменить пароль
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setForgotResult(null);
                    }}
                    className="w-full py-2.5 px-4 rounded-md border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                  >
                    Вернуться на экран входа
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      E-mail вашего аккаунта *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoFocus
                        autoComplete="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="owner@company.ru"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                      Введите почту, которую указывали при регистрации. Мы пришлём одноразовую
                      ссылку для смены пароля.
                    </p>
                  </div>

                  {error && (
                    <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                  >
                    {submitting ? 'Отправляем ссылку…' : 'Отправить ссылку на почту'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </>
          )}

          {/* RESET PASSWORD VIEW (from email link) */}
          {mode === 'reset' && (
            <>
              {resetDoneLogin ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                      Пароль успешно обновлён
                    </div>
                    <p>
                      Теперь вы можете войти в аккаунт{' '}
                      <span className="font-mono font-semibold">{resetDoneLogin}</span> с новым
                      паролем.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setResetDoneLogin(null);
                      setResetToken('');
                      setError(null);
                      setMode('login');
                    }}
                    className="w-full py-2.5 px-4 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
                  >
                    Войти с новым паролем
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Новый пароль *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoFocus
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Минимум 6 символов"
                        className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="p-1 text-slate-400 hover:text-slate-700 absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Повторите новый пароль *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Введите пароль ещё раз"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                  >
                    {submitting ? 'Сохраняем пароль…' : 'Сохранить новый пароль'}
                    <Check className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Отмена и возврат ко входу
                  </button>
                </>
              )}
            </>
          )}

          {/* LOGIN & REGISTER VIEWS */}
          {(mode === 'login' || mode === 'register') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {mode === 'login' ? 'Логин или e-mail' : 'Логин для входа *'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="username"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder={
                      mode === 'login' ? 'Например: demo или owner@company.ru' : 'Латиница, напр. nord_shop'
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      E-mail *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        maxLength={160}
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@company.ru"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Обязателен для входа и восстановления доступа по ссылке
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Ваше имя
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Иван Смирнов"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                </>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Пароль *</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setForgotResult(null);
                        setForgotEmail(login.includes('@') ? login.trim() : '');
                        setMode('forgot');
                      }}
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      Забыли пароль?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Введите пароль' : 'Минимум 6 символов'}
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {submitting
                  ? 'Проверяем данные…'
                  : mode === 'login'
                    ? 'Войти в личный кабинет'
                    : 'Создать аккаунт'}
                <ArrowRight className="w-4 h-4" />
              </button>

              {mode === 'login' && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="text-[11px] font-medium text-slate-500">
                    Хотите посмотреть готовую компанию с товарами и заказами?
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDemoFill()}
                    className="w-full py-2 px-3 rounded-md border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-900 text-xs font-semibold transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="truncate">Войти в тестовую компанию «НордКрафт»</span>
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700 shrink-0">
                      demo / demo123
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </form>
      </div>
    </div>
  );
};
