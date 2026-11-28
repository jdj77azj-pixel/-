import React, { useEffect, useState } from 'react';
import { ArrowRight, Edit3, FolderKanban, ListChecks, Plus, Power, Search, Trash2, Users, X } from 'lucide-react';
import { apiFetch, safeMediaUrl } from '../lib/api';
import { formatDateAr, PROJECT_STATUS_LABELS, ROLE_LABELS, TASK_STATUS_CLASSES, TASK_STATUS_LABELS } from '../lib/labels';
import type { Company, Project, Task, User, UserRole } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface EmployeesViewProps {
  currentUser: User;
  onRefreshParent: () => void;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({ currentUser, onRefreshParent }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ user: User; projects: Project[]; tasks: Task[] } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    job_title: '',
    department: '',
    role: 'employee' as UserRole,
    company_id: currentUser.company_id || '',
    manager_id: '',
    avatar_url: '',
  });

  const canManage = currentUser.role === 'super_admin' || currentUser.role === 'company_admin';

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [uRes, cRes] = await Promise.all([
        apiFetch<{ users: User[] }>('/api/users'),
        apiFetch<{ companies: Company[] }>('/api/companies'),
      ]);
      setUsers(uRes.users);
      setCompanies(cRes.companies);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الموظفين');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    try {
      setLoadingDetail(true);
      const data = await apiFetch<{ user: User; projects: Project[]; tasks: Task[] }>(`/api/users/${id}`);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل ملف الموظف');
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
      name: '',
      email: '',
      password: '',
      phone: '',
      job_title: '',
      department: '',
      role: 'employee',
      company_id: currentUser.company_id || (companies[0]?.id ?? ''),
      manager_id: '',
      avatar_url: '',
    });
    setShowModal(true);
  };

  const openEdit = (u: User) => {
    setEditing(u);
    setFormError(null);
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      phone: u.phone || '',
      job_title: u.job_title || '',
      department: u.department || '',
      role: u.role,
      company_id: u.company_id || '',
      manager_id: u.manager_id || '',
      avatar_url: u.avatar_url || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/api/users/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            phone: form.phone,
            job_title: form.job_title,
            department: form.department,
            role: form.role,
            company_id: form.company_id || null,
            manager_id: form.manager_id || null,
            avatar_url: form.avatar_url || null,
            ...(form.password ? { password: form.password } : {}),
          }),
        });
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadAll();
      if (selectedId) await loadDetail(selectedId);
      onRefreshParent();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الموظف');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (u: User) => {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: u.status === 'active' ? 'disabled' : 'active' }),
      });
      await loadAll();
      if (selectedId === u.id) await loadDetail(u.id);
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير حالة الحساب');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await apiFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      await loadAll();
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الموظف');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    if (companyFilter !== 'all' && u.company_id !== companyFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.job_title || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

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
            <span>العودة إلى الموظفين</span>
          </button>
          {detail && canManage && (detail.user.role !== 'super_admin' || currentUser.role === 'super_admin') && (
            <button
              type="button"
              onClick={() => openEdit(detail.user)}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تعديل بيانات الموظف</span>
            </button>
          )}
        </div>

        {loadingDetail || !detail ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ) : (
          <>
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-teal-700/10 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                  {safeMediaUrl(detail.user.avatar_url) ? (
                    <img src={safeMediaUrl(detail.user.avatar_url)!} alt={detail.user.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    detail.user.name.slice(0, 1)
                  )}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">{detail.user.name}</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    {detail.user.job_title || ROLE_LABELS[detail.user.role]} · {detail.user.department || 'عام'} ·{' '}
                    {detail.user.company_name || 'مالك المنصة'}
                  </p>
                </div>
              </div>
              <div className="text-sm text-slate-600 dark:text-slate-400 space-y-1">
                <p dir="ltr" className="text-right">{detail.user.email}</p>
                {detail.user.phone && <p dir="ltr" className="text-right">{detail.user.phone}</p>}
                <p className="text-xs">
                  المدير المباشر: {detail.user.manager_name || '—'} ·{' '}
                  <span className={detail.user.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                    {detail.user.status === 'active' ? 'حساب نشط' : 'حساب معطل'}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-teal-700" />
                    المشاريع المشارك بها
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.projects.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.projects.length === 0 ? (
                    <p className="p-6 text-xs text-center text-slate-500">لا توجد مشاريع مسندة لهذا الموظف</p>
                  ) : (
                    detail.projects.map((p) => (
                      <div key={p.id} className="px-5 py-3.5 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{p.name}</p>
                          <p className="text-xs text-slate-500">{PROJECT_STATUS_LABELS[p.status]}</p>
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-teal-700 dark:text-teal-400">{p.progress}%</span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-teal-700" />
                    المهام المسندة
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.tasks.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.tasks.length === 0 ? (
                    <p className="p-6 text-xs text-center text-slate-500">لا توجد مهام مسندة لهذا الموظف</p>
                  ) : (
                    detail.tasks.map((t) => (
                      <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{t.title}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {t.project_name} · {formatDateAr(t.due_date)}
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
            </div>
          </>
        )}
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
              placeholder="بحث بالاسم، البريد، القسم..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">كل الصلاحيات</option>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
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

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة موظف</span>
          </button>
        )}
      </div>

      {/* Employees Table / Cards */}
      {loading ? (
        <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <Users className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا يوجد موظفون مطابقون</p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (Samsung / Android friendly) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map((u) => {
              const avatar = safeMediaUrl(u.avatar_url);
              return (
                <div
                  key={u.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedId(u.id)}
                      className="flex items-center gap-3 text-right min-w-0 cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-teal-700/10 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                        {avatar ? (
                          <img src={avatar} alt={u.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          u.name.slice(0, 1)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{u.name}</p>
                        <p className="text-xs text-slate-500 truncate" dir="ltr">
                          {u.email}
                        </p>
                      </div>
                    </button>
                    <span className={`text-xs shrink-0 ${u.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-700 dark:text-rose-400 font-medium'}`}>
                      {u.status === 'active' ? 'نشط' : 'موقوف'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <p>{u.job_title || '—'} · {u.department || 'عام'}</p>
                    <p>{u.company_name || 'مالك المنصة'} · {ROLE_LABELS[u.role]}</p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(u.id)}
                      className="text-xs font-semibold text-teal-700 dark:text-teal-400 min-h-[36px]"
                    >
                      عرض الملف والمهام
                    </button>
                    <div className="flex items-center gap-1">
                      {canManage && (u.role !== 'super_admin' || currentUser.role === 'super_admin') && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            title="تعديل"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {u.id !== currentUser.id && u.role !== 'super_admin' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u)}
                                title={u.status === 'active' ? 'تعطيل الحساب' : 'إعادة تفعيل'}
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Power className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                title="حذف"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">الموظف</th>
                    <th className="py-3.5 px-4">المسمى والقسم</th>
                    <th className="py-3.5 px-4">الشركة</th>
                    <th className="py-3.5 px-4">الصلاحية</th>
                    <th className="py-3.5 px-4">الحالة</th>
                    <th className="py-3.5 px-4 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filtered.map((u) => {
                    const avatar = safeMediaUrl(u.avatar_url);
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setSelectedId(u.id)}
                            className="flex items-center gap-3 text-right cursor-pointer group"
                          >
                            <div className="w-9 h-9 rounded-full bg-teal-700/10 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                              {avatar ? (
                                <img src={avatar} alt={u.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                              ) : (
                                u.name.slice(0, 1)
                              )}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-400">
                                {u.name}
                              </p>
                              <p className="text-xs text-slate-500" dir="ltr">
                                {u.email}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          <p>{u.job_title || '—'}</p>
                          <p className="text-xs text-slate-500">{u.department || '—'}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{u.company_name || 'مالك المنصة'}</td>
                        <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{ROLE_LABELS[u.role]}</td>
                        <td className="py-3 px-4 text-xs">
                          <span className={u.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-700 dark:text-rose-400 font-medium'}>
                            {u.status === 'active' ? 'نشط' : 'موقوف'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {canManage && (u.role !== 'super_admin' || currentUser.role === 'super_admin') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(u)}
                                  title="تعديل"
                                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {u.id !== currentUser.id && u.role !== 'super_admin' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleStatus(u)}
                                      title={u.status === 'active' ? 'تعطيل الحساب' : 'إعادة تفعيل'}
                                      className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Power className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(u)}
                                      title="حذف"
                                      className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'تعديل بيانات الموظف' : 'إضافة موظف جديد'}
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
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الاسم الكامل *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">البريد الإلكتروني *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editing)}
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {editing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور * (8 أحرف+)'}
                  </label>
                  <input
                    type="password"
                    required={!editing}
                    minLength={editing ? undefined : 8}
                    dir="ltr"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">رقم الهاتف</label>
                  <input
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">المسمى الوظيفي</label>
                  <input
                    value={form.job_title}
                    onChange={(e) => setForm({ ...form, job_title: e.target.value })}
                    placeholder="مطور برمجيات، محاسب..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">القسم</label>
                  <input
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder="التقنية، المبيعات..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الدور والصلاحية</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {currentUser.role === 'super_admin' && <option value="super_admin">{ROLE_LABELS.super_admin}</option>}
                    <option value="company_admin">{ROLE_LABELS.company_admin}</option>
                    <option value="project_manager">{ROLE_LABELS.project_manager}</option>
                    <option value="employee">{ROLE_LABELS.employee}</option>
                  </select>
                </div>

                {currentUser.role === 'super_admin' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الشركة</label>
                    <select
                      value={form.company_id}
                      onChange={(e) => setForm({ ...form, company_id: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">بدون شركة (إدارة المنصة)</option>
                      {companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">المدير المسؤول</label>
                  <select
                    value={form.manager_id}
                    onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">بدون</option>
                    {users
                      .filter((u) => u.id !== editing?.id && (!form.company_id || u.company_id === form.company_id))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">رابط الصورة الشخصية</label>
                  <input
                    type="url"
                    dir="ltr"
                    value={form.avatar_url}
                    onChange={(e) => setForm({ ...form, avatar_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                  />
                </div>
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
                  {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة الموظف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف حساب الموظف"
        message={`هل أنت متأكد من حذف حساب "${deleteTarget?.name || ''}" نهائياً؟`}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
