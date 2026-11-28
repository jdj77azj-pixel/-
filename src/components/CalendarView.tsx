import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  ListChecks,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TEXT_CLASSES,
  TASK_PRIORITY_CLASSES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_CLASSES,
  TASK_STATUS_LABELS,
} from '../lib/labels';
import type { Company, Project, Task, TaskStatus, User } from '../types';

interface CalendarViewProps {
  currentUser: User;
  onRefreshParent: () => void;
  onOpenTasksTab: () => void;
  onOpenProjectsTab: () => void;
}

type ViewMode = 'month' | 'week';
type ItemKindFilter = 'all' | 'tasks' | 'projects';

interface CalendarEventItem {
  key: string;
  kind: 'task' | 'project_start' | 'project_end';
  date: string;
  title: string;
  subtitle: string;
  task?: Task;
  project?: Project;
}

const WEEKDAYS_AR = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const WEEKDAYS_SHORT_AR = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

// Saturday = 0, Sunday = 1, ..., Friday = 6
function getArabicWeekdayIndex(d: Date): number {
  return (d.getDay() + 1) % 7;
}

function formatMonthYearAr(d: Date): string {
  return new Intl.DateTimeFormat('ar-EG', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function formatDayHeaderAr(d: Date): string {
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  currentUser,
  onRefreshParent,
  onOpenTasksTab,
  onOpenProjectsTab,
}) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [kindFilter, setKindFilter] = useState<ItemKindFilter>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  const todayYMD = useMemo(() => toYMD(new Date()), []);
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() => toYMD(new Date()));

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [tRes, pRes, cRes] = await Promise.all([
        apiFetch<{ tasks: Task[] }>('/api/tasks'),
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ companies: Company[] }>('/api/companies'),
      ]);
      setTasks(tRes.tasks);
      setProjects(pRes.projects);
      setCompanies(cRes.companies);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التقويم');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTaskStatusChange = async (taskId: string, status: TaskStatus) => {
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة المهمة');
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (companyFilter !== 'all' && t.company_id !== companyFilter) return false;
      if (projectFilter !== 'all' && t.project_id !== projectFilter) return false;
      return true;
    });
  }, [tasks, companyFilter, projectFilter]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (companyFilter !== 'all' && p.company_id !== companyFilter) return false;
      if (projectFilter !== 'all' && p.id !== projectFilter) return false;
      return true;
    });
  }, [projects, companyFilter, projectFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    const pushEvent = (date: string, item: CalendarEventItem) => {
      const list = map.get(date) || [];
      list.push(item);
      map.set(date, list);
    };

    if (kindFilter === 'all' || kindFilter === 'tasks') {
      for (const t of filteredTasks) {
        if (t.due_date) {
          pushEvent(t.due_date.slice(0, 10), {
            key: `task-${t.id}`,
            kind: 'task',
            date: t.due_date.slice(0, 10),
            title: t.title,
            subtitle: t.project_name || t.company_name || '',
            task: t,
          });
        }
      }
    }

    if (kindFilter === 'all' || kindFilter === 'projects') {
      for (const p of filteredProjects) {
        if (p.start_date) {
          pushEvent(p.start_date.slice(0, 10), {
            key: `prj-start-${p.id}`,
            kind: 'project_start',
            date: p.start_date.slice(0, 10),
            title: `بدء: ${p.name}`,
            subtitle: p.company_name || '',
            project: p,
          });
        }
        if (p.end_date) {
          pushEvent(p.end_date.slice(0, 10), {
            key: `prj-end-${p.id}`,
            kind: 'project_end',
            date: p.end_date.slice(0, 10),
            title: `تسليم مشروع: ${p.name}`,
            subtitle: p.company_name || '',
            project: p,
          });
        }
      }
    }

    return map;
  }, [filteredTasks, filteredProjects, kindFilter]);

  // Monthly calendar cells (42 cells = 6 weeks starting Saturday)
  const monthDays = useMemo(() => {
    const firstOfMonth = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const offset = getArabicWeekdayIndex(firstOfMonth);
    const gridStart = addDays(firstOfMonth, -offset);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = addDays(gridStart, idx);
      return {
        date: d,
        ymd: toYMD(d),
        inCurrentMonth: d.getMonth() === cursorDate.getMonth(),
      };
    });
  }, [cursorDate]);

  // Weekly calendar days (7 days starting Saturday of cursorDate's week)
  const weekDays = useMemo(() => {
    const offset = getArabicWeekdayIndex(cursorDate);
    const weekStart = addDays(cursorDate, -offset);
    return Array.from({ length: 7 }, (_, idx) => {
      const d = addDays(weekStart, idx);
      return {
        date: d,
        ymd: toYMD(d),
      };
    });
  }, [cursorDate]);

  const navigatePrev = () => {
    if (viewMode === 'month') {
      setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() - 1, 1));
    } else {
      setCursorDate(addDays(cursorDate, -7));
    }
  };

  const navigateNext = () => {
    if (viewMode === 'month') {
      setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 1, 1));
    } else {
      setCursorDate(addDays(cursorDate, 7));
    }
  };

  const goToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDate(toYMD(now));
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];
  const selectedDayActiveProjects = useMemo(() => {
    if (kindFilter === 'tasks') return [];
    return filteredProjects.filter((p) => {
      if (!p.start_date || !p.end_date) return false;
      const start = p.start_date.slice(0, 10);
      const end = p.end_date.slice(0, 10);
      return selectedDate > start && selectedDate < end;
    });
  }, [filteredProjects, selectedDate, kindFilter]);

  const unscheduledTasks = useMemo(
    () => filteredTasks.filter((t) => !t.due_date && t.status !== 'completed'),
    [filteredTasks]
  );

  const rangeLabel = useMemo(() => {
    if (viewMode === 'month') {
      return formatMonthYearAr(cursorDate);
    }
    const start = weekDays[0].date;
    const end = weekDays[6].date;
    const fmt = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' });
    return `${fmt.format(start)} — ${fmt.format(end)} ${end.getFullYear()}`;
  }, [viewMode, cursorDate, weekDays]);

  return (
    <div className="space-y-5 overflow-x-hidden">
      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'month'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              عرض شهري
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'week'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              عرض أسبوعي
            </button>
          </div>

          {/* Item Kind Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {([
              { id: 'all', label: 'الكل' },
              { id: 'tasks', label: 'المهام' },
              { id: 'projects', label: 'المشاريع' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setKindFilter(item.id)}
                className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  kindFilter === item.id
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {currentUser.role === 'super_admin' && companies.length > 0 && (
            <select
              value={companyFilter}
              onChange={(e) => {
                setCompanyFilter(e.target.value);
                setProjectFilter('all');
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="all">كل الشركات</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {projects.length > 0 && (
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200 max-w-[190px]"
            >
              <option value="all">كل المشاريع</option>
              {projects
                .filter((p) => companyFilter === 'all' || p.company_id === companyFilter)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          )}
        </div>

        {/* Date Navigation */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <button
            type="button"
            onClick={goToday}
            className="px-3.5 py-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            اليوم
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={navigatePrev}
              aria-label="الفترة السابقة"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-bold text-slate-900 dark:text-white min-w-[145px] text-center tabular-nums">
              {rangeLabel}
            </span>
            <button
              type="button"
              onClick={navigateNext}
              aria-label="الفترة التالية"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="h-[480px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : viewMode === 'month' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Monthly Grid */}
          <div className="xl:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
              {WEEKDAYS_AR.map((dayName, idx) => (
                <div
                  key={dayName}
                  className="py-2.5 px-0.5 sm:px-2 text-center text-[10px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 truncate"
                >
                  <span className="sm:hidden">{WEEKDAYS_SHORT_AR[idx]}</span>
                  <span className="hidden sm:inline">{dayName}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-x-reverse divide-y divide-slate-100 dark:divide-slate-800">
              {monthDays.map((cell) => {
                const dayEvents = eventsByDate.get(cell.ymd) || [];
                const isToday = cell.ymd === todayYMD;
                const isSelected = cell.ymd === selectedDate;
                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    onClick={() => setSelectedDate(cell.ymd)}
                    className={`min-w-0 overflow-hidden min-h-[76px] sm:min-h-[110px] p-1 sm:p-2 text-right flex flex-col justify-start gap-1 transition-colors cursor-pointer ${
                      !cell.inCurrentMonth ? 'bg-slate-50/70 dark:bg-slate-950/40 opacity-60' : ''
                    } ${
                      isSelected
                        ? 'bg-teal-700/[0.06] dark:bg-teal-500/10 ring-1 ring-inset ring-teal-600/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-0.5">
                      <span
                        className={`w-6 h-6 rounded-lg text-xs font-bold tabular-nums flex items-center justify-center ${
                          isToday
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] text-slate-400 tabular-nums">{dayEvents.length}</span>
                      )}
                    </div>

                    <div className="space-y-1 w-full">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <div
                          key={ev.key}
                          className={`text-[11px] px-1.5 py-0.5 rounded truncate font-medium ${
                            ev.kind === 'task'
                              ? ev.task?.status === 'overdue'
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                : ev.task?.status === 'completed'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 3 && (
                        <p className="text-[10px] text-slate-500 px-1 tabular-nums">
                          +{dayEvents.length - 3} أخرى
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Side Panel */}
          <div className="xl:col-span-4 space-y-4">
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">جدول اليوم المختار</p>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white mt-0.5">
                    {formatDayHeaderAr(new Date(selectedDate + 'T12:00:00'))}
                  </h3>
                </div>
                <CalendarIcon className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              </div>

              <div className="p-4 space-y-3 max-h-[440px] overflow-y-auto">
                {selectedDayEvents.length === 0 && selectedDayActiveProjects.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا توجد مهام مستحقة أو مواعيد مشاريع في هذا اليوم.
                  </div>
                ) : (
                  <>
                    {selectedDayEvents.map((ev) =>
                      ev.kind === 'task' && ev.task ? (
                        <div
                          key={ev.key}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs text-slate-500 truncate">{ev.subtitle}</p>
                              <p className="font-bold text-sm text-slate-900 dark:text-white mt-0.5">{ev.task.title}</p>
                            </div>
                            <span className={`text-xs shrink-0 ${TASK_PRIORITY_CLASSES[ev.task.priority]}`}>
                              {TASK_PRIORITY_LABELS[ev.task.priority]}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-slate-500 tabular-nums">
                              الإنجاز: {ev.task.progress}%
                            </span>
                            <select
                              value={ev.task.status}
                              onChange={(e) => handleTaskStatusChange(ev.task!.id, e.target.value as TaskStatus)}
                              className={`min-h-[34px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs ${TASK_STATUS_CLASSES[ev.task.status]}`}
                            >
                              {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {TASK_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ) : ev.project ? (
                        <div
                          key={ev.key}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                              {ev.kind === 'project_start' ? 'انطلاق مشروع' : 'موعد تسليم مشروع'}
                            </span>
                            <span className={`text-xs ${PROJECT_STATUS_TEXT_CLASSES[ev.project.status]}`}>
                              {PROJECT_STATUS_LABELS[ev.project.status]}
                            </span>
                          </div>
                          <p className="font-bold text-sm text-slate-900 dark:text-white mt-1">{ev.project.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {ev.project.company_name} · الإنجاز {ev.project.progress}%
                          </p>
                        </div>
                      ) : null
                    )}

                    {selectedDayActiveProjects.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <p className="text-xs font-semibold text-slate-500">مشاريع جارية خلال هذا اليوم:</p>
                        {selectedDayActiveProjects.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={onOpenProjectsTab}
                            className="w-full text-right p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs hover:border-teal-600/50 cursor-pointer"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{p.name}</span>
                            <span className="tabular-nums text-teal-700 dark:text-teal-400 shrink-0">{p.progress}%</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Unscheduled Tasks Summary */}
            {unscheduledTasks.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    مهام بدون موعد تسليم ({unscheduledTasks.length})
                  </span>
                  <button
                    type="button"
                    onClick={onOpenTasksTab}
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    جدولة المهام
                  </button>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {unscheduledTasks.slice(0, 5).map((t) => (
                    <div
                      key={t.id}
                      className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                    >
                      <span className="truncate">{t.title}</span>
                      <span className="text-slate-400 shrink-0">{TASK_STATUS_LABELS[t.status]}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      ) : (
        /* Weekly Timeline View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
          {weekDays.map((day, idx) => {
            const dayEvents = eventsByDate.get(day.ymd) || [];
            const isToday = day.ymd === todayYMD;
            const activeProjects =
              kindFilter === 'tasks'
                ? []
                : filteredProjects.filter((p) => {
                    if (!p.start_date || !p.end_date) return false;
                    return day.ymd > p.start_date.slice(0, 10) && day.ymd < p.end_date.slice(0, 10);
                  });

            return (
              <div
                key={day.ymd}
                className={`rounded-2xl bg-white dark:bg-slate-900 border flex flex-col min-h-[260px] ${
                  isToday
                    ? 'border-teal-600 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div
                  className={`px-3.5 py-3 border-b flex items-center justify-between ${
                    isToday
                      ? 'bg-teal-700 text-white border-teal-700 rounded-t-2xl'
                      : 'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <p className={`text-xs ${isToday ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'}`}>
                      {WEEKDAYS_AR[idx]}
                    </p>
                    <p className={`text-sm font-bold tabular-nums ${isToday ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                      {day.date.getDate()} / {day.date.getMonth() + 1}
                    </p>
                  </div>
                  <span
                    className={`text-xs tabular-nums ${
                      isToday ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {dayEvents.length}
                  </span>
                </div>

                <div className="p-2.5 space-y-2 flex-1">
                  {dayEvents.length === 0 && activeProjects.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">لا توجد مواعيد</p>
                  ) : (
                    <>
                      {dayEvents.map((ev) =>
                        ev.kind === 'task' && ev.task ? (
                          <div
                            key={ev.key}
                            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5"
                          >
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <ListChecks className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              <span className="truncate">{ev.subtitle}</span>
                            </div>
                            <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                              {ev.task.title}
                            </p>
                            <div className="flex items-center justify-between gap-1 pt-1">
                              <span className={`text-[11px] ${TASK_STATUS_CLASSES[ev.task.status]}`}>
                                {ev.task.status === 'overdue' && <AlertTriangle className="w-3 h-3 inline ml-0.5" />}
                                {TASK_STATUS_LABELS[ev.task.status]}
                              </span>
                              <span className="text-[11px] tabular-nums text-slate-500">{ev.task.progress}%</span>
                            </div>
                          </div>
                        ) : ev.project ? (
                          <div
                            key={ev.key}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                          >
                            <div className="flex items-center gap-1.5 text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                              <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                              <span>{ev.kind === 'project_start' ? 'بداية مشروع' : 'انتهاء مشروع'}</span>
                            </div>
                            <p className="text-xs font-bold text-slate-900 dark:text-white">{ev.project.name}</p>
                            <p className="text-[11px] text-slate-500 tabular-nums">{ev.project.progress}%</p>
                          </div>
                        ) : null
                      )}

                      {activeProjects.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
                          {activeProjects.map((p) => (
                            <p key={p.id} className="text-[11px] text-slate-500 truncate">
                              مشروع مستمر: {p.name}
                            </p>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
