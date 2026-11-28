import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, Edit3, FolderKanban, ListChecks, Plus, Power, Search, Trash2, Users, X } from 'lucide-react';
import { apiFetch, safeMediaUrl } from '../lib/api';
import { PROJECT_STATUS_LABELS, ROLE_LABELS, TASK_STATUS_LABELS } from '../lib/labels';
import type { Company, Project, Task, User } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface CompaniesViewProps {
  currentUser: User;
  onRefreshParent: () => void;
}

export const CompaniesView: React.FC<CompaniesViewProps> = ({ currentUser, onRefreshParent }) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    company: Company;
    employees: User[];
    projects: Project[];
    tasks: Task[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    industry: '',
    email: '',
    phone: '',
    address: '',
    logo_url: '',
    description: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminPassword: '',
  });

  const loadCompanies = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<{ companies: Company[] }>('/api/companies');
      setCompanies(data.companies);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الشركات');
    } finally {
      setLoading(false);
    }
  };

  const loadCompanyDetail = async (id: string) => {
    try {
      setLoadingDetail(true);
      const data = await apiFetch<{ company: Company; employees: User[]; projects: Project[]; tasks: Task[] }>(
        `/api/companies/${id}`
      );
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل الشركة');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    if (selectedId) loadCompanyDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const openCreate = () => {
    setEditingCompany(null);
    setFormError(null);
    setForm({
      name: '',
      industry: '',
      email: '',
      phone: '',
      address: '',
      logo_url: '',
      description: '',
      adminName: '',
      adminEmail: '',
      adminPhone: '',
      adminPassword: '',
    });
    setShowModal(true);
  };

  const openEdit = (company: Company) => {
    setEditingCompany(company);
    setFormError(null);
    setForm({
      name: company.name,
      industry: company.industry || '',
      email: company.email || '',
      phone: company.phone || '',
      address: company.address || '',
      logo_url: company.logo_url || '',
      description: company.description || '',
      adminName: '',
      adminEmail: '',
      adminPhone: '',
      adminPassword: '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingCompany) {
        await apiFetch(`/api/companies/${editingCompany.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            industry: form.industry,
            email: form.email,
            phone: form.phone,
            address: form.address,
            logo_url: form.logo_url,
            description: form.description,
          }),
        });
      } else {
        await apiFetch('/api/companies', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadCompanies();
      if (selectedId) await loadCompanyDetail(selectedId);
      onRefreshParent();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الشركة');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (company: Company) => {
    const nextStatus = company.status === 'active' ? 'disabled' : 'active';
    try {
      await apiFetch(`/api/companies/${company.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadCompanies();
      if (selectedId === company.id) await loadCompanyDetail(company.id);
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الشركة');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await apiFetch(`/api/companies/${deleteTarget.id}`, { method: 'DELETE' });
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      await loadCompanies();
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الشركة');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = companies.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.industry || '').toLowerCase().includes(q) ||
        (c.admin_name || '').toLowerCase().includes(q)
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
            <span>العودة إلى الشركات</span>
          </button>
          {detail && (currentUser.role === 'super_admin' || currentUser.role === 'company_admin') && (
            <button
              type="button"
              onClick={() => openEdit(detail.company)}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تعديل بيانات الشركة</span>
            </button>
          )}
        </div>

        {loadingDetail || !detail ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ) : (
          <>
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-teal-700/10 dark:bg-teal-500/10 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0 overflow-hidden">
                    {safeMediaUrl(detail.company.logo_url) ? (
                      <img src={safeMediaUrl(detail.company.logo_url)!} alt={detail.company.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <Building2 className="w-7 h-7" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{detail.company.name}</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      {detail.company.industry || 'شركة مسجلة'} · المدير: {detail.company.admin_name || 'غير محدد'} ·{' '}
                      <span className={detail.company.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                        {detail.company.status === 'active' ? 'نشطة' : 'معطلة'}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="text-sm text-slate-600 dark:text-slate-400 space-y-1">
                  {detail.company.email && <p dir="ltr" className="text-right">{detail.company.email}</p>}
                  {detail.company.phone && <p dir="ltr" className="text-right">{detail.company.phone}</p>}
                </div>
              </div>
              {detail.company.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                  {detail.company.description}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-700" />
                    الموظفون
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.employees.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {detail.employees.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">لا يوجد موظفون مسجلون</p>
                  ) : (
                    detail.employees.map((emp) => (
                      <div key={emp.id} className="px-5 py-3">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">{emp.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {emp.job_title || ROLE_LABELS[emp.role]} · {emp.status === 'active' ? 'نشط' : 'موقوف'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-teal-700" />
                    المشاريع
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.projects.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {detail.projects.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">لا توجد مشاريع</p>
                  ) : (
                    detail.projects.map((p) => (
                      <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{p.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{PROJECT_STATUS_LABELS[p.status]}</p>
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
                    المهام
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{detail.tasks.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {detail.tasks.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">لا توجد مهام</p>
                  ) : (
                    detail.tasks.map((t) => (
                      <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{t.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{t.project_name}</p>
                        </div>
                        <span className="text-xs text-slate-600 dark:text-slate-300 shrink-0">{TASK_STATUS_LABELS[t.status]}</span>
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الشركة أو النشاط..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            {(['all', 'active', 'disabled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'all' ? 'الكل' : st === 'active' ? 'النشطة' : 'المعطلة'}
              </button>
            ))}
          </div>
        </div>

        {currentUser.role === 'super_admin' && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل شركة جديدة</span>
          </button>
        )}
      </div>

      {/* Companies Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا توجد شركات مطابقة</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {currentUser.role === 'super_admin'
              ? 'ابدأ بتسجيل أول شركة وإسناد مدير لها لإدارة مشاريعها وموظفيها.'
              : 'لم يتم ربط حسابك بشركة بعد.'}
          </p>
          {currentUser.role === 'super_admin' && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium cursor-pointer"
            >
              تسجيل شركة الآن
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((company) => (
            <div
              key={company.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(company.id)}
                    className="flex items-center gap-3 text-right min-w-0 cursor-pointer group"
                  >
                    <div className="w-11 h-11 rounded-xl bg-teal-700/10 dark:bg-teal-500/10 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0 overflow-hidden">
                      {safeMediaUrl(company.logo_url) ? (
                        <img src={safeMediaUrl(company.logo_url)!} alt={company.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      ) : (
                        <Building2 className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate">
                        {company.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {company.industry || 'شركة'} ·{' '}
                        <span className={company.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {company.status === 'active' ? 'نشطة' : 'معطلة'}
                        </span>
                      </p>
                    </div>
                  </button>
                </div>

                <div className="mt-4 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <p>المدير: {company.admin_name || 'غير معيّن'}</p>
                  <p className="tabular-nums">
                    {company.project_count || 0} مشروع · {company.employee_count || 0} موظف · {company.task_count || 0} مهمة
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(company.id)}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  فتح صفحة الشركة
                </button>
                <div className="flex items-center gap-1">
                  {(currentUser.role === 'super_admin' || currentUser.role === 'company_admin') && (
                    <button
                      type="button"
                      onClick={() => openEdit(company)}
                      title="تعديل"
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                  {currentUser.role === 'super_admin' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(company)}
                        title={company.status === 'active' ? 'تعطيل الشركة' : 'تفعيل الشركة'}
                        className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(company)}
                        title="حذف الشركة"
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

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingCompany ? 'تعديل بيانات الشركة' : 'تسجيل شركة جديدة'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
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
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">اسم الشركة *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">القطاع / النشاط</label>
                  <input
                    value={form.industry}
                    onChange={(e) => setForm({ ...form, industry: e.target.value })}
                    placeholder="تقنية المعلومات، مقاولات..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">بريد الشركة</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">هاتف الشركة</label>
                  <input
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">العنوان</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">رابط الشعار (اختياري)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={form.logo_url}
                  onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">نبذة عن الشركة</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {!editingCompany && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">بيانات مدير الشركة (اختياري أو إنشاء فوري)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      placeholder="اسم مدير الشركة"
                      value={form.adminName}
                      onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                    />
                    <input
                      type="email"
                      dir="ltr"
                      placeholder="بريد المدير الإلكتروني"
                      value={form.adminEmail}
                      onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                    />
                    <input
                      placeholder="هاتف المدير"
                      dir="ltr"
                      value={form.adminPhone}
                      onChange={(e) => setForm({ ...form, adminPhone: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                    />
                    <input
                      type="password"
                      dir="ltr"
                      placeholder="كلمة مرور المدير (8 أحرف+)"
                      value={form.adminPassword}
                      onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-right text-slate-900 dark:text-white"
                    />
                  </div>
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
                  {saving ? 'جارٍ الحفظ...' : editingCompany ? 'حفظ التعديلات' : 'إنشاء الشركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف الشركة نهائياً"
        message={`هل أنت متأكد من حذف شركة "${deleteTarget?.name || ''}"؟ سيتم حذف جميع المشاريع والمهام والموظفين والعملاء المرتبطين بها.`}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
