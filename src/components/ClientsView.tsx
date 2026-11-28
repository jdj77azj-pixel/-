import React, { useEffect, useState } from 'react';
import { ArrowRight, Edit3, Headphones, MessageSquarePlus, Phone, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ConfirmDialog } from './ConfirmDialog';
import {
  CLIENT_STATUS_LABELS,
  formatDateTimeAr,
  INTERACTION_STATUS_LABELS,
  INTERACTION_TYPE_LABELS,
} from '../lib/labels';
import type {
  Client,
  ClientInteraction,
  ClientStatus,
  Company,
  InteractionRequestStatus,
  InteractionType,
  Project,
  User,
} from '../types';

interface ClientsViewProps {
  currentUser: User;
  onRefreshParent: () => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({ currentUser, onRefreshParent }) => {
  const [clients, setClients] = useState<Client[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClientStatus>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ client: Client; interactions: ClientInteraction[] } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [interactionForm, setInteractionForm] = useState({
    interaction_type: 'call' as InteractionType,
    subject: '',
    message: '',
    request_status: 'open' as InteractionRequestStatus,
  });
  const [postingInteraction, setPostingInteraction] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    company_id: currentUser.company_id || '',
    project_id: '',
    name: '',
    organization: '',
    email: '',
    phone: '',
    status: 'active' as ClientStatus,
    notes: '',
  });

  const canManage =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'company_admin' ||
    currentUser.role === 'project_manager';

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [clRes, cRes, pRes] = await Promise.all([
        apiFetch<{ clients: Client[] }>('/api/clients'),
        apiFetch<{ companies: Company[] }>('/api/companies'),
        apiFetch<{ projects: Project[] }>('/api/projects'),
      ]);
      setClients(clRes.clients);
      setCompanies(cRes.companies);
      setProjects(pRes.projects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل العملاء');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    try {
      setLoadingDetail(true);
      const data = await apiFetch<{ client: Client; interactions: ClientInteraction[] }>(`/api/clients/${id}`);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجل العميل');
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
      project_id: '',
      name: '',
      organization: '',
      email: '',
      phone: '',
      status: 'active',
      notes: '',
    });
    setShowModal(true);
  };

  const openEdit = (cl: Client) => {
    setEditing(cl);
    setFormError(null);
    setForm({
      company_id: cl.company_id,
      project_id: cl.project_id || '',
      name: cl.name,
      organization: cl.organization || '',
      email: cl.email || '',
      phone: cl.phone || '',
      status: cl.status,
      notes: cl.notes || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/api/clients/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/clients', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadAll();
      if (selectedId) await loadDetail(selectedId);
      onRefreshParent();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ بيانات العميل');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cl: Client) => {
    setDeleting(true);
    try {
      await apiFetch(`/api/clients/${cl.id}`, { method: 'DELETE' });
      if (selectedId === cl.id) setSelectedId(null);
      setConfirmDelete(null);
      await loadAll();
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف العميل');
    } finally {
      setDeleting(false);
    }
  };

  const handleAddInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setPostingInteraction(true);
    try {
      await apiFetch(`/api/clients/${selectedId}/interactions`, {
        method: 'POST',
        body: JSON.stringify(interactionForm),
      });
      setInteractionForm({
        interaction_type: 'call',
        subject: '',
        message: '',
        request_status: 'open',
      });
      await loadDetail(selectedId);
      await loadAll();
      onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل التواصل');
    } finally {
      setPostingInteraction(false);
    }
  };

  const handleUpdateRequestStatus = async (interactionId: string, request_status: InteractionRequestStatus) => {
    try {
      await apiFetch(`/api/client-interactions/${interactionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ request_status }),
      });
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الطلب');
    }
  };

  const filtered = clients.filter((cl) => {
    if (statusFilter !== 'all' && cl.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        cl.name.toLowerCase().includes(q) ||
        (cl.organization || '').toLowerCase().includes(q) ||
        (cl.project_name || '').toLowerCase().includes(q) ||
        (cl.phone || '').includes(q)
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
            <span>العودة إلى العملاء</span>
          </button>
          {detail && canManage && (
            <button
              type="button"
              onClick={() => openEdit(detail.client)}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تعديل بيانات العميل</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        {loadingDetail || !detail ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-5">
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-xs text-slate-500">
                  {detail.client.company_name_ref} · {detail.client.project_name || 'بدون مشروع محدد'}
                </p>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{detail.client.name}</h2>
                {detail.client.organization && (
                  <p className="text-sm text-slate-600 dark:text-slate-300">{detail.client.organization}</p>
                )}
                <div className="pt-2 space-y-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {detail.client.phone && (
                    <p dir="ltr" className="text-right flex items-center justify-end gap-2">
                      <span>{detail.client.phone}</span>
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                    </p>
                  )}
                  {detail.client.email && (
                    <p dir="ltr" className="text-right">
                      {detail.client.email}
                    </p>
                  )}
                  <p className="text-xs">الحالة: {CLIENT_STATUS_LABELS[detail.client.status]}</p>
                  <p className="text-xs">آخر تواصل: {formatDateTimeAr(detail.client.last_contact_at)}</p>
                </div>
                {detail.client.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {detail.client.notes}
                  </p>
                )}
              </div>

              {/* Log Interaction Form */}
              <form
                onSubmit={handleAddInteraction}
                className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5"
              >
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-teal-700" />
                  <span>تسجيل تواصل أو متابعة طلب</span>
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={interactionForm.interaction_type}
                    onChange={(e) => setInteractionForm({ ...interactionForm, interaction_type: e.target.value as InteractionType })}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    {(Object.keys(INTERACTION_TYPE_LABELS) as InteractionType[]).map((t) => (
                      <option key={t} value={t}>
                        {INTERACTION_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={interactionForm.request_status}
                    onChange={(e) =>
                      setInteractionForm({ ...interactionForm, request_status: e.target.value as InteractionRequestStatus })
                    }
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    {(Object.keys(INTERACTION_STATUS_LABELS) as InteractionRequestStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {INTERACTION_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  required
                  placeholder="موضوع التواصل / الطلب"
                  value={interactionForm.subject}
                  onChange={(e) => setInteractionForm({ ...interactionForm, subject: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
                <textarea
                  required
                  rows={3}
                  placeholder="تفاصيل المحادثة أو الملاحظات..."
                  value={interactionForm.message}
                  onChange={(e) => setInteractionForm({ ...interactionForm, message: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={postingInteraction}
                  className="w-full min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
                >
                  {postingInteraction ? 'جارٍ التسجيل...' : 'حفظ في سجل التواصل'}
                </button>
              </form>
            </div>

            {/* Interactions Timeline */}
            <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">سجل التواصل والطلبات</h3>
                <span className="text-xs text-slate-500 tabular-nums">{detail.interactions.length}</span>
              </div>
              {detail.interactions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">لم يتم تسجيل أي تواصل مع هذا العميل بعد.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.interactions.map((item) => (
                    <div key={item.id} className="p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900 dark:text-white">{item.subject}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {INTERACTION_TYPE_LABELS[item.interaction_type]} · {item.user_name || 'عضو'} ·{' '}
                            {formatDateTimeAr(item.created_at)}
                          </p>
                        </div>
                        <select
                          value={item.request_status}
                          onChange={(e) => handleUpdateRequestStatus(item.id, e.target.value as InteractionRequestStatus)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                        >
                          {(Object.keys(INTERACTION_STATUS_LABELS) as InteractionRequestStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {INTERACTION_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{item.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم العميل أو المشروع..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ClientStatus)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">كل الحالات</option>
            {(Object.keys(CLIENT_STATUS_LABELS) as ClientStatus[]).map((st) => (
              <option key={st} value={st}>
                {CLIENT_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة عميل</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <Headphones className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">لا يوجد عملاء مسجلون</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((cl) => (
            <div
              key={cl.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => setSelectedId(cl.id)} className="text-right min-w-0 cursor-pointer group">
                    <p className="text-xs text-slate-500 truncate">{cl.project_name || cl.company_name_ref}</p>
                    <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate mt-0.5">
                      {cl.name}
                    </h3>
                  </button>
                  <span
                    className={`text-xs shrink-0 ${
                      cl.status === 'pending_issue'
                        ? 'text-amber-700 dark:text-amber-400 font-semibold'
                        : cl.status === 'resolved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {CLIENT_STATUS_LABELS[cl.status]}
                  </span>
                </div>
                <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  {cl.organization && <p>{cl.organization}</p>}
                  {cl.phone && <p dir="ltr" className="text-right">{cl.phone}</p>}
                  <p>آخر تواصل: {formatDateTimeAr(cl.last_contact_at)}</p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(cl.id)}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  سجل التواصل والطلبات
                </button>
                <div className="flex items-center gap-1">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(cl)}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                  {(currentUser.role === 'super_admin' || currentUser.role === 'company_admin') && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(cl)}
                      aria-label={`حذف العميل ${cl.name}`}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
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
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">اسم العميل *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الجهة / المؤسسة</label>
                  <input
                    value={form.organization}
                    onChange={(e) => setForm({ ...form, organization: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">البريد الإلكتروني</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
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
                {currentUser.role === 'super_admin' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">الشركة *</label>
                    <select
                      required
                      disabled={Boolean(editing)}
                      value={form.company_id}
                      onChange={(e) => setForm({ ...form, company_id: e.target.value, project_id: '' })}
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
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">المشروع المرتبط</label>
                  <select
                    value={form.project_id}
                    onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">عام (بدون مشروع محدد)</option>
                    {projects
                      .filter((p) => !form.company_id || p.company_id === form.company_id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">حالة العميل</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {(Object.keys(CLIENT_STATUS_LABELS) as ClientStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {CLIENT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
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
                  {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة العميل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="تأكيد حذف العميل"
        message={`هل أنت متأكد من حذف العميل «${confirmDelete?.name || ''}»؟ سيتم حذف سجل التواصل والمرفقات المرتبطة به نهائياً.`}
        confirmLabel="حذف العميل"
        busy={deleting}
        onCancel={() => !deleting && setConfirmDelete(null)}
        onConfirm={() => confirmDelete && handleDelete(confirmDelete)}
      />
    </div>
  );
};
