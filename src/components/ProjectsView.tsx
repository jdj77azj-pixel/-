import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Download,
  Edit3,
  FileText,
  FolderKanban,
  History,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, downloadAttachment, fileToBase64 } from '../lib/api';
import {
  formatBytes,
  formatDateAr,
  formatDateTimeAr,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TEXT_CLASSES,
  TASK_STATUS_CLASSES,
  TASK_STATUS_LABELS,
} from '../lib/labels';
import type { Attachment, Company, Project, ProjectStatus, ProjectUpdateLog, Task, User } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface ProjectsViewProps {
  currentUser: User;
  onRefreshParent: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({ currentUser, onRefreshParent }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    project: Project;
    updates: ProjectUpdateLog[];
    tasks: Task[];
    attachments: Attachment[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'project'; item: Project } | { type: 'attachment'; item: Attachment } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    company_id: currentUser.company_id || '',
    name: '',
    description: '',
    start_date: '',
    end_date: '',
    status: 'not_started' as ProjectStatus,
    manager_id: '',
    progress: 0,
    notes: '',
    member_ids: [] as string[],
    update_summary: '',
  });

  const canCreateOrEdit =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'company_admin' ||
    currentUser.role === 'project_manager';

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [pRes, cRes, uRes] = await Promise.all([
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ companies: Company[] }>('/api/companies'),
        apiFetch<{ users: User[] }>('/api/users'),
      ]);
      setProjects(pRes.projects);
      setCompanies(cRes.companies);
      setUsers(uRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المشاريع');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    try {
      setLoadingDetail(true);
      const data = await apiFetch<{
        project: Project;
        updates: ProjectUpdateLog[];
        tasks: Task[];
        attachments: Attachment[];
      }>(`/api/projects/${id}`);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل المشروع');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setForm({
      company_id: currentUser.company_id || (companies[0]?.id ?? ''),
      name: '',
      description: '',
      start_date: '',
      end_date: '',
      status: 'not_started',
      manager_id: currentUser.role === 'project_manager' ? currentUser.id : '',
      progress: 0,
      notes: '',
      member_ids: [],
      update_summary: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setFormError(null);
    setForm({
      company_id: p.company_id,
      name: p.name,
      description: p.description || '',
      start_date: p.start_date || '',
      end_date: p.end_date || '',
      status: p.status,
      manager_id: p.manager_id || '',
      progress: p.progress,
      notes: p.notes || '',
      member_ids: p.member_ids || [],
      update_summary: '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/api/projects/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/projects', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadAll();
      if (selectedId) await loadDetail(selectedId);
      onRefreshParent();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ المشروع');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      if (deleteTarget.type === 'project') {
        await apiFetch(`/api/projects/${deleteTarget.item.id}`, { method: 'DELETE' });
        if (selectedId === deleteTarget.item.id) setSelectedId(null);
        await loadAll();
        onRefreshParent();
      } else {
        await apiFetch(`/api/attachments/${deleteTarget.item.id}`, { method: 'DELETE' });
        if (selectedId) await loadDetail(selectedId);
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
      setError(err instanceof Error ? err.message : 'تعذر تنزيل الملف');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedId || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    setUploadingFile(true);
    try {
      const content_base64 = await fileToBase64(file);
      await apiFetch('/api/attachments', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: 'project',
          entity_id: selectedId,
          file_name: file.name,
          mime_type: file.type || 'application/octet-stream',
          content_base64,
        }),
      });
      await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع الملف');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const toggleMember = (uid: string) => {
    setForm((prev) => ({
      ...prev,
      member_ids: prev.member_ids.includes(uid)
        ? prev.member_ids.filter((id) => id !== uid)
        : [...prev.member_ids, uid],
    }));
  };

  const filtered = projects.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (companyFilter !== 'all' && p.company_id !== companyFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.company_name || '').toLowerCase().includes(q) ||
        (p.manager_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const companyEmployees = users.filter((u) => !form.company_id || u.company_id === form.company_id);

  if (selectedId) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 min-h-[44px] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة إلى المشاريع</span>
          </button>
          {detail && canCreateOrEdit && (
            <button
              type="button"
              onClick={() => openEdit(detail.project)}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تحديث المشروع</span>
            </button>
          )}
        </div>

        {loadingDetail || !detail ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ) : (
          <>
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {detail.project.company_name} · مدير المشروع: {detail.project.manager_name || 'غير محدد'}
                  </p>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">{detail.project.name}</h2>
                  {detail.project.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {detail.project.description}
                    </p>
                  )}
                </div>
                <div className="text-right sm:text-left shrink-0">
                  <p className={`text-sm font-semibold ${PROJECT_STATUS_TEXT_CLASSES[detail.project.status]}`}>
                    {PROJECT_STATUS_LABELS[detail.project.status]}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {formatDateAr(detail.project.start_date)} — {formatDateAr(detail.project.end_date)}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-600 dark:text-slate-400">نسبة الإنجاز الكلية</span>
                  <span className="font-bold text-teal-700 dark:text-teal-400 tabular-nums">{detail.project.progress}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-teal-700 dark:bg-teal-500 rounded-full" style={{ width: `${detail.project.progress}%` }} />
                </div>
              </div>

              {detail.project.notes && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white block mb-1">ملاحظات المشروع:</span>
                  {detail.project.notes}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Team + Files */}
              <div className="space-y-6">
                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-teal-700" />
                      فريق المشروع
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">{detail.project.member_names?.length || 0}</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {!detail.project.member_names?.length ? (
                      <p className="p-5 text-xs text-center text-slate-500">لم يتم تعيين أعضاء بعد</p>
                    ) : (
                      detail.project.member_names.map((m) => (
                        <div key={m.id} className="px-5 py-3">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{m.name}</p>
                          <p className="text-xs text-slate-500">{m.job_title || 'عضو مشروع'}</p>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Paperclip className="w-4 h-4 text-teal-700" />
                      الملفات والمرفقات
                    </span>
                    <label className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer inline-flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingFile ? 'جارٍ الرفع...' : 'رفع ملف'}</span>
                      <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploadingFile} />
                    </label>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detail.attachments.length === 0 ? (
                      <p className="p-5 text-xs text-center text-slate-500">لا توجد ملفات مرفقة</p>
                    ) : (
                      detail.attachments.map((att) => (
                        <div key={att.id} className="px-5 py-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{att.file_name}</span>
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {formatBytes(att.file_size)} · {att.uploader_name || 'عضو'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDownloadAttachment(att)}
                              className="p-2 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="تنزيل الملف"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            {(canCreateOrEdit || att.uploaded_by === currentUser.id) && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'attachment', item: att })}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title="حذف المرفق"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Project Tasks */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">المهام التابعة للمشروع</span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.tasks.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                  {detail.tasks.length === 0 ? (
                    <p className="p-6 text-xs text-center text-slate-500">لا توجد مهام مسجلة في هذا المشروع</p>
                  ) : (
                    detail.tasks.map((t) => (
                      <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{t.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {t.progress}% · {formatDateAr(t.due_date)}
                          </p>
                        </div>
                        <span className={`text-xs shrink-0 ${TASK_STATUS_CLASSES[t.status]}`}>
                          {TASK_STATUS_LABELS[t.status]}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Updates & Audit History */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <History className="w-4 h-4 text-teal-700" />
                  <span className="font-bold text-sm text-slate-900 dark:text-white">سجل التحديثات والتغييرات</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                  {detail.updates.length === 0 ? (
                    <p className="p-6 text-xs text-center text-slate-500">لا توجد تحديثات مسجلة</p>
                  ) : (
                    detail.updates.map((upd) => (
                      <div key={upd.id} className="px-5 py-3.5">
                        <p className="text-sm text-slate-800 dark:text-slate-200">{upd.summary}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {upd.user_name || 'النظام'} · {formatDateTimeAr(upd.created_at)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </>
        )}
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={deleteTarget?.type === 'project' ? 'حذف المشروع' : 'حذف الملف المرفق'}
          message={
            deleteTarget?.type === 'project'
              ? `هل أنت متأكد من حذف مشروع "${deleteTarget.item.name}" وجميع مهامه وسجلاته؟`
              : `هل تريد حذف الملف "${deleteTarget?.item.file_name || ''}"؟`
          }
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المشروع أو المدير..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">كل الحالات</option>
            {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((st) => (
              <option key={st} value={st}>
                {PROJECT_STATUS_LABELS[st]}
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
        </div>

        {canCreateOrEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مشروع جديد</span>
          </button>
        )}
      </div>

      {/* Projects Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <FolderKanban className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا توجد مشاريع مطابقة</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {canCreateOrEdit ? 'أنشئ مشروعاً جديداً ووزّع فريق العمل والمهام عليه.' : 'لا توجد مشاريع مسندة إليك حالياً.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className="text-right min-w-0 cursor-pointer group"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{p.company_name}</p>
                    <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate mt-0.5">
                      {p.name}
                    </h3>
                  </button>
                  <span className={`text-xs shrink-0 ${PROJECT_STATUS_TEXT_CLASSES[p.status]}`}>
                    {PROJECT_STATUS_LABELS[p.status]}
                  </span>
                </div>

                {p.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                    {p.description}
                  </p>
                )}

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-500">الإنجاز</span>
                    <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">{p.progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-teal-700 dark:bg-teal-500 rounded-full" style={{ width: `${p.progress}%` }} />
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                  <span className="truncate">المدير: {p.manager_name || '—'}</span>
                  <span className="tabular-nums shrink-0 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatDateAr(p.end_date)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  تفاصيل وسجل التغييرات ({p.task_count || 0} مهام)
                </button>
                <div className="flex items-center gap-1">
                  {canCreateOrEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      title="تعديل"
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                  {(currentUser.role === 'super_admin' || currentUser.role === 'company_admin') && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ type: 'project', item: p })}
                      title="حذف"
                      className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'تحديث بيانات المشروع' : 'إنشاء مشروع جديد'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">اسم المشروع *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                {currentUser.role === 'super_admin' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الشركة *</label>
                    <select
                      required
                      disabled={Boolean(editing)}
                      value={form.company_id}
                      onChange={(e) => setForm({ ...form, company_id: e.target.value, member_ids: [], manager_id: '' })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">اختر الشركة...</option>
                      {companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">حالة المشروع</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {PROJECT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">مدير المشروع</label>
                  <select
                    value={form.manager_id}
                    onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">بدون تحديد</option>
                    {companyEmployees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.job_title || u.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">تاريخ البدء</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">تاريخ الانتهاء المتوقع</label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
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
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">وصف المشروع</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">ملاحظات داخلية</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">الموظفون المشاركون</label>
                <div className="max-h-36 overflow-y-auto p-3 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {companyEmployees.length === 0 ? (
                    <p className="text-xs text-slate-500">لا يوجد موظفون في هذه الشركة</p>
                  ) : (
                    companyEmployees.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.member_ids.includes(u.id)}
                          onChange={() => toggleMember(u.id)}
                          className="accent-teal-700"
                        />
                        <span className="truncate">{u.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              {editing && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ملخص التعديل (يُحفظ في سجل التغييرات)
                  </label>
                  <input
                    value={form.update_summary}
                    onChange={(e) => setForm({ ...form, update_summary: e.target.value })}
                    placeholder="مثال: تحديث المرحلة الأولى وإضافة فريق التصميم"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              )}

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
                  {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التغييرات' : 'إنشاء المشروع'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف المشروع"
        message={`هل أنت متأكد من حذف مشروع "${deleteTarget?.type === 'project' ? deleteTarget.item.name : ''}" وجميع مهامه ومرفقاته؟`}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
