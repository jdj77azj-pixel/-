import React from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FolderKanban,
  Headphones,
  ListChecks,
  Users,
} from 'lucide-react';
import { formatDateAr, formatDateTimeAr, TASK_PRIORITY_CLASSES, TASK_PRIORITY_LABELS, TASK_STATUS_CLASSES, TASK_STATUS_LABELS } from '../lib/labels';
import type { DashboardStats, User } from '../types';

interface DashboardViewProps {
  user: User;
  stats: DashboardStats | null;
  loading: boolean;
  onNavigate: (tab: string, detailId?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ user, stats, loading, onNavigate }) => {
  if (loading || !stats) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  const kpis = [
    ...(user.role === 'super_admin'
      ? [
          {
            label: 'الشركات المسجلة',
            value: stats.totalCompanies,
            sub: `${stats.activeCompanies} نشطة`,
            icon: Building2,
            onClick: () => onNavigate('companies'),
          },
        ]
      : []),
    {
      label: 'إجمالي المشاريع',
      value: stats.totalProjects,
      sub: `${stats.inProgressProjects} قيد التنفيذ · ${stats.completedProjects} مكتمل`,
      icon: FolderKanban,
      onClick: () => onNavigate('projects'),
    },
    {
      label: 'الموظفون',
      value: stats.totalEmployees,
      sub: `${stats.activeEmployees} حساب نشط`,
      icon: Users,
      onClick: () => onNavigate('employees'),
    },
    {
      label: 'إجمالي المهام',
      value: stats.totalTasks,
      sub: `${stats.completedTasks} مكتملة · ${stats.overdueTasks} متأخرة`,
      icon: ListChecks,
      onClick: () => onNavigate('tasks'),
    },
    ...(user.role !== 'super_admin'
      ? [
          {
            label: 'العملاء والطلبات',
            value: stats.totalClients,
            sub: `${stats.pendingClientIssues} قيد المتابعة`,
            icon: Headphones,
            onClick: () => onNavigate('clients'),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="text-right p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600/50 dark:hover:border-teal-500/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </span>
                <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                {item.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">
                {item.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Progress Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">متوسط إنجاز المشاريع</span>
            <span className="font-bold text-teal-700 dark:text-teal-400 tabular-nums">{stats.avgProjectProgress}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-teal-700 dark:bg-teal-500 rounded-full transition-all"
              style={{ width: `${stats.avgProjectProgress}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5">
            {stats.completedProjects} مشروع مكتمل · {stats.pausedProjects} متوقف
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">معدل إنجاز المهام</span>
            <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{stats.taskCompletionRate}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all"
              style={{ width: `${stats.taskCompletionRate}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5">
            {stats.completedTasks} من أصل {stats.totalTasks} مهمة مكتملة
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">تنبيه المهام المتأخرة</p>
            <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
              {stats.overdueTasks}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {stats.pendingClientIssues} طلب عميل مفتوح
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            مراجعة المهام
          </button>
        </div>
      </div>

      {/* Upcoming Deadlines + Recent Updates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <h3 className="font-bold text-slate-900 dark:text-white text-base">مواعيد التسليم القادمة والمتأخرة</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              عرض الكل
            </button>
          </div>

          {stats.upcomingDeadlines.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-600/70" />
              لا توجد مهام ذات مواعيد تسليم معلقة حالياً
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.upcomingDeadlines.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="w-full text-right px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{t.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {t.project_name} · {TASK_PRIORITY_LABELS[t.priority]}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className={`text-xs ${TASK_STATUS_CLASSES[t.status]}`}>
                      {t.status === 'overdue' && <AlertTriangle className="w-3.5 h-3.5 inline ml-1" />}
                      {TASK_STATUS_LABELS[t.status]}
                    </p>
                    <p className={`text-xs tabular-nums mt-0.5 ${TASK_PRIORITY_CLASSES[t.priority]}`}>
                      {formatDateAr(t.due_date)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">آخر النشاطات والتحديثات</h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              المشاريع
            </button>
          </div>

          {stats.recentActivities.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              ستظهر هنا أحدث التحديثات على المشاريع والمهام فور إضافتها.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.recentActivities.map((act) => (
                <div key={act.id} className="px-5 py-3.5">
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{act.summary}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {act.actor_name || 'النظام'} · {act.project_name || 'مشروع'} · {formatDateTimeAr(act.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
