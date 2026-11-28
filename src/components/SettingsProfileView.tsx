import React, { useEffect, useState } from 'react';
import { Moon, Save, Shield, Smartphone, Sun, User as UserIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ROLE_LABELS } from '../lib/labels';
import type { AppSettings, User } from '../types';

interface SettingsProfileViewProps {
  user: User;
  darkMode: boolean;
  onToggleDark: () => void;
  onUserUpdated: (user: User) => void;
}

export const SettingsProfileView: React.FC<SettingsProfileViewProps> = ({
  user,
  darkMode,
  onToggleDark,
  onUserUpdated,
}) => {
  const [profileForm, setProfileForm] = useState({
    name: user.name,
    phone: user.phone || '',
    job_title: user.job_title || '',
    currentPassword: '',
    newPassword: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [settings, setSettings] = useState<AppSettings>({
    app_name: 'مهمتي - Mahamti',
    deadline_alert_hours: '24',
    maintenance_mode: 'false',
    allow_google_login: 'true',
  });
  const [googleInfo, setGoogleInfo] = useState<{ configured: boolean; callbackUrl: string } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setProfileForm((prev) => ({
      ...prev,
      name: user.name,
      phone: user.phone || '',
      job_title: user.job_title || '',
    }));
  }, [user.name, user.phone, user.job_title]);

  useEffect(() => {
    if (user.role !== 'super_admin') return;
    apiFetch<{ settings: AppSettings; googleConfigured: boolean; callbackUrl: string }>('/api/settings')
      .then((res) => {
        setSettings(res.settings);
        setGoogleInfo({ configured: res.googleConfigured, callbackUrl: res.callbackUrl });
      })
      .catch((err) => {
        setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تحميل إعدادات المنصة' });
      });
  }, [user.role]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(profileForm),
      });
      onUserUpdated(res.user);
      setProfileForm((prev) => ({ ...prev, currentPassword: '', newPassword: '' }));
      setProfileMsg({ type: 'ok', text: 'تم حفظ بيانات الملف الشخصي بنجاح' });
    } catch (err) {
      setProfileMsg({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ الملف الشخصي' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const res = await apiFetch<{ settings: AppSettings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setSettingsMsg({ type: 'ok', text: 'تم تحديث إعدادات التطبيق السحابية بنجاح' });
    } catch (err) {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ الإعدادات' });
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Profile Section */}
      <section className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <UserIcon className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">الملف الشخصي</h3>
              <p className="text-xs text-slate-500">
                {ROLE_LABELS[user.role]} · {user.company_name || 'إدارة المنصة'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleDark}
            className="px-3.5 py-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-600" />}
            <span>{darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
          </button>
        </div>

        {profileMsg && (
          <div
            className={`p-3 rounded-xl text-xs border ${
              profileMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
            }`}
          >
            {profileMsg.text}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الاسم الكامل</label>
              <input
                required
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">البريد الإلكتروني</label>
              <input
                disabled
                dir="ltr"
                value={user.email}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-sm text-right text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">رقم الهاتف</label>
              <input
                dir="ltr"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">المسمى الوظيفي</label>
              <input
                value={profileForm.job_title}
                onChange={(e) => setProfileForm({ ...profileForm, job_title: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">كلمة المرور الحالية (لتغييرها)</label>
              <input
                type="password"
                dir="ltr"
                value={profileForm.currentPassword}
                onChange={(e) => setProfileForm({ ...profileForm, currentPassword: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">كلمة المرور الجديدة</label>
              <input
                type="password"
                dir="ltr"
                value={profileForm.newPassword}
                onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{savingProfile ? 'جارٍ الحفظ...' : 'حفظ الملف الشخصي'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Super Admin Settings */}
      {user.role === 'super_admin' && (
        <section className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <Shield className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">إعدادات التطبيق والصلاحيات (Super Admin)</h3>
              <p className="text-xs text-slate-500">إعدادات عامة تنطبق على جميع الشركات والمستخدمين</p>
            </div>
          </div>

          {settingsMsg && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                settingsMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
              }`}
            >
              {settingsMsg.text}
            </div>
          )}

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">اسم المنصة</label>
                <input
                  value={settings.app_name}
                  onChange={(e) => setSettings({ ...settings, app_name: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  تنبيه اقتراب موعد التسليم (بالساعات)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={settings.deadline_alert_hours}
                  onChange={(e) => setSettings({ ...settings, deadline_alert_hours: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">تسجيل الدخول عبر Google</label>
                <select
                  value={settings.allow_google_login}
                  onChange={(e) => setSettings({ ...settings, allow_google_login: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                >
                  <option value="true">مفعّل</option>
                  <option value="false">معطّل</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">وضع الصيانة</label>
                <select
                  value={settings.maintenance_mode}
                  onChange={(e) => setSettings({ ...settings, maintenance_mode: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                >
                  <option value="false">إيقاف (التطبيق متاح للجميع)</option>
                  <option value="true">تفعيل (متاح لمالك التطبيق فقط)</option>
                </select>
              </div>
            </div>

            {googleInfo && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  حالة Google OAuth:{' '}
                  <span className={googleInfo.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                    {googleInfo.configured ? 'مضبوط وجاهز' : 'بانتظار إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET'}
                  </span>
                </p>
                <p>
                  رابط الإرجاع (Redirect URI) المعتمد في Google Cloud Console:{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-200 break-all" dir="ltr">
                    {googleInfo.callbackUrl}
                  </span>
                </p>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'جارٍ الحفظ...' : 'حفظ إعدادات التطبيق'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Android APK & iOS Packaging Guide */}
      <section className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white">تطبيق Android APK وتوافق iPhone المستقبلي</h3>
            <p className="text-xs text-slate-500">مشروع Capacitor مُعدّ بمعرّف com.mahamti.app للحفاظ على البيانات عند التحديث</p>
          </div>
        </div>

        <div className="text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
          <p>
            تم تجهيز مشروع Android الأصلي في مجلد <span className="font-mono">/android</span> مع إعداد دعم{' '}
            <span className="font-mono">iOS</span> المستقبلي عبر Capacitor دون الحاجة لإعادة بناء الكود.
          </p>
          <p>
            جميع البيانات والحسابات والمشاريع تُحفظ على خادم قاعدة البيانات السحابي، ولذلك عند تثبيت أي إصدار APK جديد بنفس المعرّف{' '}
            <span className="font-mono">com.mahamti.app</span> ورفع رقم <span className="font-mono">versionCode</span>، تبقى جميع البيانات والحسابات محفوظة بالكامل.
          </p>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 space-y-1" dir="ltr">
            <p>1. VITE_API_BASE_URL=https://YOUR_DEPLOYED_URL npm run build</p>
            <p>2. npx cap sync android</p>
            <p>3. cd android && ./gradlew assembleDebug</p>
            <p>4. Output: android/app/build/outputs/apk/debug/app-debug.apk</p>
          </div>
        </div>
      </section>
    </div>
  );
};
