import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Phone, ShieldCheck, User as UserIcon } from 'lucide-react';
import { apiFetch, getApiBaseOrigin, setAuthToken } from '../lib/api';
import type { User } from '../types';
import appIconImg from '../assets/images/mahamti_app_icon_1795826395938.jpg';
import workspaceBannerImg from '../assets/images/mahamti_workspace_banner_1795826397961.jpg';

interface AuthScreenProps {
  onSuccess: (user: User) => void;
}

interface BootstrapStatus {
  needsSetup: boolean;
  googleConfigured: boolean;
  callbackUrls: { current: string };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [status, setStatus] = useState<BootstrapStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const loadStatus = async () => {
    try {
      setLoadingStatus(true);
      const data = await apiFetch<BootstrapStatus>('/api/auth/bootstrap-status');
      setStatus(data);
    } catch {
      const missingNativeApiBase =
        typeof window !== 'undefined' &&
        window.location.hostname === 'localhost' &&
        window.location.port === '' &&
        !getApiBaseOrigin();
      setError(
        missingNativeApiBase
          ? 'لم يتم ضبط عنوان الخادم السحابي (VITE_API_BASE_URL) أثناء بناء التطبيق. يرجى إعادة البناء مع تمرير رابط الخادم.'
          : 'تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى'
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  // Listen for OAuth popup completion via postMessage
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const apiOrigin = getApiBaseOrigin();
      const originAllowed =
        event.origin === window.location.origin ||
        (apiOrigin !== null && event.origin === apiOrigin) ||
        event.origin.endsWith('.run.app') ||
        event.origin.includes('localhost');
      if (!originAllowed) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (event.data.token) {
          setAuthToken(event.data.token);
        }
        try {
          const me = await apiFetch<{ user: User }>('/api/auth/me');
          setGoogleBusy(false);
          onSuccess(me.user);
        } catch (err) {
          setGoogleBusy(false);
          setError(err instanceof Error ? err.message : 'تعذر التحقق من الجلسة بعد تسجيل الدخول');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setGoogleBusy(false);
        setError(event.data.error || 'تعذر تسجيل الدخول عبر Google');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSuccess]);

  const handleClaimSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/claim-super-admin', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, password }),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء حساب مالك التطبيق');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleBusy(true);
    try {
      const res = await apiFetch<{ url: string }>('/api/auth/google/url');
      const popup = window.open(res.url, 'mahamti_google_oauth', 'width=520,height=640');
      if (!popup) {
        setGoogleBusy(false);
        setError('يرجى السماح بالنوافذ المنبثقة (Popups) لإكمال تسجيل الدخول عبر Google');
      }
    } catch (err) {
      setGoogleBusy(false);
      setError(err instanceof Error ? err.message : 'تعذر بدء تسجيل الدخول عبر Google');
    }
  };

  const isSetupMode = status?.needsSetup;

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12">
      {/* Right column in RTL: Auth Form */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center gap-3.5 mb-8">
            <img
              src={appIconImg}
              alt="شعار مهمتي"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                مهمتي · Mahamti
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                منصة إدارة الشركات والمشاريع والمهام
              </p>
            </div>
          </div>

          {loadingStatus ? (
            <div className="space-y-4 py-8">
              <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
              <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
              <div className="h-12 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {isSetupMode ? 'تفعيل حساب مالك التطبيق (Super Admin)' : 'تسجيل الدخول إلى حسابك'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {isSetupMode
                    ? 'إعداد لمرة واحدة لتأسيس حساب مالك التطبيق بصلاحيات التحكم الكاملة في النظام.'
                    : 'أدخل بيانات حسابك أو سجّل الدخول باستخدام حساب Google المعتمد لشركتك.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200"
                >
                  {error}
                </div>
              )}

              <form onSubmit={isSetupMode ? handleClaimSuperAdmin : handleLogin} className="space-y-4">
                {isSetupMode && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        الاسم الكامل
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="اسم مالك التطبيق"
                          className="w-full min-h-[44px] pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        رقم الهاتف (اختياري)
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+966 5X XXX XXXX"
                          dir="ltr"
                          className="w-full min-h-[44px] pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      dir="ltr"
                      className="w-full min-h-[44px] pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={isSetupMode ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSetupMode ? '8 أحرف على الأقل' : 'أدخل كلمة المرور'}
                      dir="ltr"
                      className="w-full min-h-[44px] pr-10 pl-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      aria-label="إظهار أو إخفاء كلمة المرور"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSetupMode && <ShieldCheck className="w-4 h-4" />}
                  <span>
                    {submitting
                      ? 'جارٍ المعالجة...'
                      : isSetupMode
                      ? 'تفعيل حساب مالك التطبيق والدخول'
                      : 'تسجيل الدخول'}
                  </span>
                </button>
              </form>

              <div className="my-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-500 dark:text-slate-400">أو عبر Google</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleBusy}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-100 font-medium text-sm transition-colors flex items-center justify-center gap-3 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.81 6.86 8.65 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.81-2.4 3.68l3.73 2.9c2.18-2.01 3.69-4.97 3.69-8.82z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.95 14.55A7.19 7.19 0 0 1 4.56 12c0-.89.15-1.75.39-2.55L1.29 6.61A11.97 11.97 0 0 0 0 12c0 1.93.46 3.77 1.29 5.39l3.66-2.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.73-2.9c-1.08.72-2.45 1.16-4.2 1.16-3.35 0-6.19-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"
                  />
                </svg>
                <span>{googleBusy ? 'جارٍ الاتصال بـ Google...' : 'المتابعة باستخدام حساب Google'}</span>
              </button>

              {status && !status.googleConfigured && (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  ملاحظة للمالك: لتفعيل زر Google OAuth، أضف <span className="font-mono">GOOGLE_CLIENT_ID</span> و{' '}
                  <span className="font-mono">GOOGLE_CLIENT_SECRET</span> في متغيرات البيئة مع رابط الإرجاع{' '}
                  <span className="font-mono break-all" dir="ltr">{status.callbackUrls.current}</span>.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Left column in RTL: Architectural showcase */}
      <div className="lg:col-span-7 relative hidden lg:flex flex-col justify-end p-12 overflow-hidden bg-slate-900">
        {!imgError ? (
          <img
            src={workspaceBannerImg}
            alt="بيئة عمل مهمتي الاحترافية"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-teal-900 via-slate-900 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
        <div className="relative z-10 max-w-xl text-white">
          <p className="text-sm text-teal-300 font-medium mb-2">
            إدارة الشركات · المشاريع · فرق العمل · العملاء
          </p>
          <h2 className="text-3xl font-bold leading-snug mb-4">
            مركز قيادة موحّد لمتابعة المشاريع والمهام والتواصل مع العملاء
          </h2>
          <p className="text-sm text-slate-200/90 leading-relaxed">
            صُممت منصة مهمتي لتمنح مالك التطبيق ومديري الشركات والموظفين وضوحاً تاماً في توزيع المسؤوليات، متابعة الإنجاز اللحظي، وحماية بيانات كل شركة بصلاحيات دقيقة.
          </p>
        </div>
      </div>
    </div>
  );
};
