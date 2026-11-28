import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTimeAr } from '../lib/labels';
import type { AppNotification } from '../types';

interface NotificationsViewProps {
  onUnreadChange: (count: number) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({ onUnreadChange }) => {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications');
      setItems(data.notifications);
      onUnreadChange(data.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الإشعارات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    try {
      setError(null);
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الإشعار');
    }
  };

  const markAllRead = async () => {
    try {
      setError(null);
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديد جميع الإشعارات كمقروءة');
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          تنبيهات المهام الجديدة، التعديلات، واقتراب مواعيد التسليم
        </p>
        {items.some((n) => n.is_read === 0) && (
          <button
            type="button"
            onClick={markAllRead}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-teal-700 dark:text-teal-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>تحديد الكل كمقروء</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <Bell className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا توجد إشعارات حالياً</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                n.is_read === 0 ? 'bg-teal-700/[0.03] dark:bg-teal-500/[0.04]' : ''
              }`}
            >
              <div>
                <p className={`text-sm font-semibold ${n.is_read === 0 ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
                  {n.title}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                <p className="text-xs text-slate-400 mt-1.5">{formatDateTimeAr(n.created_at)}</p>
              </div>
              {n.is_read === 0 && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                >
                  تمت القراءة
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
