import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  X,
} from 'lucide-react';
import { PlanId } from '../types';
import { PLAN_LABELS, usePlatformPlans } from '../data/plans';
import { requestPasswordReset } from '../utils/apiClient';

export type AuthModalMode = 'login' | 'register' | 'forgot';

interface AuthModalProps {
  initialMode: AuthModalMode;
  selectedPlan?: PlanId;
  onLogin: (login: string, password: string) => Promise<void>;
  onRegister: (input: {
    login: string;
    password: string;
    name: string;
    email?: string;
    preferredPlan?: PlanId;
  }) => Promise<void>;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthModal: React.FC<AuthModalProps> = ({
  initialMode,
  selectedPlan = 'start',
  onLogin,
  onRegister,
  onClose,
}) => {
  usePlatformPlans();
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'forgot') {
      const cleanEmail = forgotEmail.trim().toLowerCase();
      if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
        setError('Введите корректный e-mail, указанный при регистрации.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await requestPasswordReset(cleanEmail);
        setForgotMessage(res.message);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось отправить ссылку восстановления.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setError('Пароль должен содержать минимум 6 символов.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Пароли не совпадают.');
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail && !EMAIL_RE.test(cleanEmail)) {
        setError('Укажите корректный контактный e-mail или оставьте поле пустым.');
        return;
      }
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
          email: email.trim().toLowerCase() || undefined,
          preferredPlan: selectedPlan,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Произошла ошибка. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'login'
      ? 'Вход в BisFlow'
      : mode === 'register'
        ? 'Регистрация аккаунта'
        : 'Восстановление пароля';

  const modalSubtitle =
    mode === 'login'
      ? 'Введите логин (или e-mail) и пароль вашей учётной записи'
      : mode === 'register'
        ? `Выбранный тариф: ${PLAN_LABELS[selectedPlan]}`
        : 'Отправим ссылку для сброса пароля на ваш e-mail';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-6">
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
          {mode === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setForgotMessage(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Вернуться ко входу
              </button>

              {forgotMessage ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                      Запрос отправлен
                    </div>
                    <p className="leading-relaxed">{forgotMessage}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setForgotMessage(null);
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
                      Сброс по почте доступен для аккаунтов, зарегистрированных с e-mail в качестве
                      логина.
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

          {(mode === 'login' || mode === 'register') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {mode === 'login' ? 'Логин или e-mail *' : 'Логин или e-mail для входа *'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={80}
                    autoComplete="username"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder={
                      mode === 'login'
                        ? 'Например: nord_shop или owner@company.ru'
                        : 'Латиница (nord_shop) или e-mail'
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>
                {mode === 'register' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Минимум 3 символа: латинские буквы, цифры, точка, дефис, подчёркивание или ваш
                    e-mail.
                  </p>
                )}
              </div>

              {mode === 'register' && (
                <>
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
                  {!login.includes('@') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Контактный e-mail (необязательно)
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          maxLength={160}
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@company.ru"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                        />
                      </div>
                    </div>
                  )}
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
                        setForgotMessage(null);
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

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Повторите пароль *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Введите пароль ещё раз"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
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
            </>
          )}
        </form>
      </div>
    </div>
  );
};
