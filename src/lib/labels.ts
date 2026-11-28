import type {
  ClientStatus,
  InteractionRequestStatus,
  InteractionType,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  UserRole,
} from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'مالك التطبيق (Super Admin)',
  company_admin: 'مدير الشركة',
  project_manager: 'مدير مشروع',
  employee: 'موظف',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  not_started: 'لم يبدأ',
  in_progress: 'قيد التنفيذ',
  paused: 'متوقف',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

export const PROJECT_STATUS_TEXT_CLASSES: Record<ProjectStatus, string> = {
  not_started: 'text-slate-600 dark:text-slate-400',
  in_progress: 'text-teal-700 dark:text-teal-400',
  paused: 'text-amber-700 dark:text-amber-400',
  completed: 'text-emerald-700 dark:text-emerald-400',
  cancelled: 'text-rose-700 dark:text-rose-400',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  new: 'جديدة',
  in_progress: 'قيد التنفيذ',
  review: 'تحتاج مراجعة',
  completed: 'مكتملة',
  overdue: 'متأخرة',
};

export const TASK_STATUS_CLASSES: Record<TaskStatus, string> = {
  new: 'text-slate-700 dark:text-slate-300',
  in_progress: 'text-teal-700 dark:text-teal-400',
  review: 'text-amber-700 dark:text-amber-400',
  completed: 'text-emerald-700 dark:text-emerald-400',
  overdue: 'text-rose-700 dark:text-rose-400 font-semibold',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'عالية',
  urgent: 'عاجلة',
};

export const TASK_PRIORITY_CLASSES: Record<TaskPriority, string> = {
  low: 'text-slate-500 dark:text-slate-400',
  medium: 'text-sky-700 dark:text-sky-400',
  high: 'text-amber-700 dark:text-amber-400',
  urgent: 'text-rose-700 dark:text-rose-400 font-semibold',
};

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  lead: 'عميل محتمل',
  active: 'نشط',
  pending_issue: 'مشكلة قيد المتابعة',
  resolved: 'تم الحل',
  archived: 'مؤرشف',
};

export const INTERACTION_TYPE_LABELS: Record<InteractionType, string> = {
  call: 'مكالمة هاتفية',
  email: 'بريد إلكتروني',
  meeting: 'اجتماع',
  support_ticket: 'طلب / تذكرة دعم',
  note: 'ملاحظة داخلية',
};

export const INTERACTION_STATUS_LABELS: Record<InteractionRequestStatus, string> = {
  open: 'مفتوح',
  in_progress: 'قيد المعالجة',
  resolved: 'تم الحل',
};

export function formatDateAr(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function formatDateTimeAr(value: string | null | undefined): string {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('ar-SA', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
