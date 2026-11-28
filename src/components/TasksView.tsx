import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  Edit3,
  FileText,
  ListChecks,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadAttachment, fileToBase64 } from '../lib/api';
import {
  formatBytes,
  formatDateAr,
  TASK_PRIORITY_CLASSES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_CLASSES,
  TASK_STATUS_LABELS,
} from '../lib/labels';
import type { Attachment, Company, Project, Task, TaskPriority, TaskStatus, User } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface TasksViewProps {
  currentUser: User;
  onRefreshParent: () => void;
}

export const TasksView: React.FC<TasksViewProps> = ({ currentUser, onRefreshParent }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');

  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [taskDetail, setTaskDetail] = useState<{ task: Task; attachments: Attachment[] } | null>(null);
  const [detailProgress, setDetailProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'task'; item: Task } | { type: 'attachment'; item: Attachment } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    project_id: '',
    title: '',
    description: '',
    priority: 'medium' as TaskPriority,
    status: 'new' as TaskStatus,
    progress: 0,
    due_date: '',
    notes: '',
    assignee_ids: [] as string[],
  });

  const canCreate =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'company_admin' ||
    currentUser.role === 'project_manager';

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [tRes, pRes, cRes, uRes] = await Promise.all([
        apiFetch<{ tasks: Task[] }>('/api/tasks'),
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ companies: Company[] }>('/api/companies'),
        apiFetch<{ users: User[] }>('/api/users'),
      ]);
      setTasks(tRes.tasks);
      setProjects(pRes.projects);
      setCompanies(cRes.companies);
      setUsers(uRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المهام');
    } finally {
      setLoading(false);
    }
  };

  const loadTaskDetail = async (id: string) => {
    try {
      const data = await apiFetch<{ task: Task; attachments: Attachment[] }>(`/api/tasks/${id}`);
      setTaskDetail(data);
      setDetailProgress(data.task.progress);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل المهمة');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (activeTaskId) loadTaskDetail(activeTaskId);
    else setTaskDetail(null);
  }, [activeTaskId]);

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setForm({
      project_id: projects[0]?.id || '',
      title: '',
      description: '',
      priority: 'medium',
      status: 'new',
      progress: 0,
      due_date: '',
      notes: '',
      assignee_ids: [],
    });
    setShowModal(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    setFormError(null);
    setForm({
      project_id: t.project_id,
      title: t.title,
      description: t.description || '',
      priority: t.priority,
      status: t.status,
      progress: t.progress,
      due_date: t.due_date || '',
      notes: t.notes || '',
      assignee_ids: t.assignee_ids || [],
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/api/tasks/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadAll();
      if (activeTaskId) await loadTaskDetail(activeTaskId);
      onRefreshParent();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ المهمة');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdate = async (taskId: string, patch: { status?: TaskStatus; progress?: number; notes?: string }) => {
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadAll();
      if (activeTaskId === taskId) await loadTaskDetail(taskId);
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث المهمة');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      if (deleteTarget.type === 'task') {
        await apiFetch(`/api/tasks/${deleteTarget.item.id}`, { method: 'DELETE' });
        if (activeTaskId === deleteTarget.item.id) setActiveTaskId(null);
        await loadAll();
        onRefreshParent();
      } else {
        await apiFetch(`/api/attachments/${deleteTarget.item.id}`, { method: 'DELETE' });
        if (activeTaskId) await loadTaskDetail(activeTaskId);
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام الحذف');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadAttachment = async (att: Attachment) => {
    try {
      await downloadAttachment(att.id, att.file_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنزيل المرفق');
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeTaskId || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    setUploading(true);
    try {
      const content_base64 = await fileToBase64(file);
      await apiFetch('/api/attachments', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: 'task',
          entity_id: activeTaskId,
          file_name: file.name,
          mime_type: file.type || 'application/octet-stream',
          content_base64,
        }),
      });
      await loadTaskDetail(activeTaskId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع المرفق');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const toggleAssignee = (uid: string) => {
    setForm((prev) => ({
      ...prev,
      assignee_ids: prev.assignee_ids.includes(uid)
        ? prev.assignee_ids.filter((id) => id !== uid)
        : [...prev.assignee_ids, uid],
    }));
  };

  const selectedProject = projects.find((p) => p.id === form.project_id);
  const eligibleUsers = users.filter((u) => !selectedProject || u.company_id === selectedProject.company_id);

  const filtered = tasks.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (projectFilter !== 'all' && t.project_id !== projectFilter) return false;
    if (companyFilter !== 'all' && t.company_id !== companyFilter) return false;
    if (assigneeFilter !== 'all' && !t.assignee_ids.includes(assigneeFilter)) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        (t.project_name || '').toLowerCase().includes(q) ||
        (t.company_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في المهام..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TaskStatus)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">كل الحالات</option>
            {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">كل المشاريع</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {currentUser.role === 'super_admin' && companies.length > 0 && (
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
            >
              <option value="all">كل الشركات</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {users.length > 0 && (
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
            >
              <option value="all">كل الموظفين</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء مهمة جديدة</span>
          </button>
        )}
      </div>

      {/* Tasks List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <ListChecks className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا توجد مهام مطابقة</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <div
              key={t.id}
              className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{t.company_name}</span>
                  <span>·</span>
                  <span>{t.project_name}</span>
                  <span>·</span>
                  <span className={TASK_PRIORITY_CLASSES[t.priority]}>أولوية {TASK_PRIORITY_LABELS[t.priority]}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTaskId(t.id)}
                  className="text-right font-bold text-base text-slate-900 dark:text-white hover:text-teal-700 dark:hover:text-teal-400 mt-1 block cursor-pointer"
                >
                  {t.title}
                </button>

                <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    التسليم: {formatDateAr(t.due_date)}
                  </span>
                  <span>
                    المكلّفون: {t.assignees?.length ? t.assignees.map((a) => a.name).join('، ') : 'غير معيّن'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                <div className="w-28">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-500">الإنجاز</span>
                    <span className="tabular-nums font-semibold text-teal-700 dark:text-teal-400">{t.progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-teal-700 dark:bg-teal-500 rounded-full" style={{ width: `${t.progress}%` }} />
                  </div>
                </div>

                <select
                  value={t.status}
                  onChange={(e) => handleQuickUpdate(t.id, { status: e.target.value as TaskStatus })}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs ${TASK_STATUS_CLASSES[t.status]}`}
                >
                  {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {TASK_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTaskId(t.id)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    تفاصيل
                  </button>
                  {canCreate && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        title="تعديل"
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ type: 'task', item: t })}
                        title="حذف"
                        className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Task Detail Modal */}
      {activeTaskId && taskDetail && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">
                  {taskDetail.task.company_name} · {taskDetail.task.project_name}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">{taskDetail.task.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTaskId(null)}
                className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {taskDetail.task.status === 'overdue' && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>تجاوزت هذه المهمة موعد التسليم المحدد ({formatDateAr(taskDetail.task.due_date)}).</span>
              </div>
            )}

            {taskDetail.task.description && (
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{taskDetail.task.description}</p>
            )}

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">الأولوية</span>
                <span className={`font-semibold ${TASK_PRIORITY_CLASSES[taskDetail.task.priority]}`}>
                  {TASK_PRIORITY_LABELS[taskDetail.task.priority]}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">موعد التسليم</span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatDateAr(taskDetail.task.due_date)}
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-300">تحديث نسبة الإنجاز</span>
                <span className="font-bold text-teal-700 dark:text-teal-400 tabular-nums">{detailProgress}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={detailProgress}
                onChange={(e) => setDetailProgress(Number(e.target.value))}
                onPointerUp={() => {
                  if (detailProgress !== taskDetail.task.progress) {
                    handleQuickUpdate(taskDetail.task.id, { progress: detailProgress });
                  }
                }}
                onKeyUp={() => {
                  if (detailProgress !== taskDetail.task.progress) {
                    handleQuickUpdate(taskDetail.task.id, { progress: detailProgress });
                  }
                }}
                className="w-full accent-teal-700"
              />
            </div>

            {taskDetail.task.notes && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold block mb-1">ملاحظات:</span>
                {taskDetail.task.notes}
              </div>
            )}

            {/* Attachments */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-teal-700" />
                  ملفات المهمة
                </span>
                <label className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'جارٍ الرفع...' : 'إرفاق ملف'}</span>
                  <input type="file" className="hidden" onChange={handleUploadAttachment} disabled={uploading} />
                </label>
              </div>
              {taskDetail.attachments.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد مرفقات لهذه المهمة</p>
              ) : (
                <div className="space-y-2">
                  {taskDetail.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">{att.file_name}</span>
                        <span className="text-slate-400 tabular-nums">({formatBytes(att.file_size)})</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadAttachment(att)}
                          className="text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>تنزيل</span>
                        </button>
                        {(canCreate || att.uploaded_by === currentUser.id) && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'attachment', item: att })}
                            title="حذف المرفق"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'تعديل المهمة' : 'إنشاء مهمة جديدة'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">المشروع *</label>
                <select
                  required
                  disabled={Boolean(editing)}
                  value={form.project_id}
                  onChange={(e) => setForm({ ...form, project_id: e.target.value, assignee_ids: [] })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">اختر المشروع...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.company_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">عنوان المهمة *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">وصف المهمة</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الأولوية</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {(Object.keys(TASK_PRIORITY_LABELS) as TaskPriority[]).map((pr) => (
                      <option key={pr} value={pr}>
                        {TASK_PRIORITY_LABELS[pr]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الحالة</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {TASK_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">موعد التسليم</label>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  <span>نسبة الإنجاز</span>
                  <span className="tabular-nums font-bold text-teal-700 dark:text-teal-400">{form.progress}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={form.progress}
                  onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
                  className="w-full accent-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">تعيين الموظفين</label>
                <div className="max-h-32 overflow-y-auto p-3 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {eligibleUsers.length === 0 ? (
                    <p className="text-xs text-slate-500">لا يوجد موظفون في شركة هذا المشروع</p>
                  ) : (
                    eligibleUsers.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.assignee_ids.includes(u.id)}
                          onChange={() => toggleAssignee(u.id)}
                          className="accent-teal-700"
                        />
                        <span className="truncate">{u.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">ملاحظات</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إنشاء المهمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget?.type === 'task' ? 'حذف المهمة' : 'حذف المرفق'}
        message={
          deleteTarget?.type === 'task'
            ? `هل أنت متأكد من حذف المهمة "${deleteTarget.item.title}"؟`
            : `هل تريد حذف الملف "${deleteTarget?.item.file_name || ''}"؟`
        }
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
