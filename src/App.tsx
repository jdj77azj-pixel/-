import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarDays,
  FolderKanban,
  Headphones,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CalendarView } from './components/CalendarView';
import { ClientsView } from './components/ClientsView';
import { CompaniesView } from './components/CompaniesView';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { NotificationsView } from './components/NotificationsView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsProfileView } from './components/SettingsProfileView';
import { TasksView } from './components/TasksView';
import { apiFetch, safeMediaUrl, setAuthToken, setUnauthorizedHandler } from './lib/api';
import { ROLE_LABELS } from './lib/labels';
import type { DashboardStats, User } from './types';
import appIconImg from './assets/images/mahamti_app_icon_1795826395938.jpg';

type TabId = 'dashboard' | 'companies' | 'projects' | 'employees' | 'tasks' | 'calendar' | 'clients' | 'notifications' | 'settings';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  const refreshDashboardAndNotifications = useCallback(async () => {
    try {
      setLoadingStats(true);
      const [dash, ntf] = await Promise.all([
        apiFetch<DashboardStats>('/api/dashboard'),
        apiFetch<{ unreadCount: number }>('/api/notifications'),
      ]);
      setStats(dash);
      setUnreadCount(ntf.unreadCount);
    } catch {
      // Ignore transient errors during refresh
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setStats(null);
      setActiveTab('dashboard');
    });
    apiFetch<{ user: User }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (user) {
      refreshDashboardAndNotifications();
    }
  }, [user, refreshDashboardAndNotifications]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Continue clearing local session
    }
    setAuthToken(null);
    setUser(null);
    setStats(null);
    setActiveTab('dashboard');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6">
        <img
          src={appIconImg}
          alt="مهمتي"
          referrerPolicy="no-referrer"
          className="w-14 h-14 rounded-2xl mb-4 animate-pulse"
        />
        <p className="text-sm text-slate-600 dark:text-slate-400">جارٍ التحقق من الجلسة...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSuccess={(u) => setUser(u)} />;
  }

  const navItems: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'companies', label: user.role === 'super_admin' ? 'الشركات' : 'شركتي', icon: Building2 },
    { id: 'projects', label: 'المشاريع', icon: FolderKanban },
    { id: 'employees', label: 'الموظفون', icon: Users },
    { id: 'tasks', label: 'المهام', icon: ListChecks },
    { id: 'calendar', label: 'التقويم', icon: CalendarDays },
    { id: 'clients', label: 'العملاء', icon: Headphones },
    { id: 'notifications', label: 'الإشعارات', icon: Bell },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  const mobileBottomTabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'projects', label: 'المشاريع', icon: FolderKanban },
    { id: 'tasks', label: 'المهام', icon: ListChecks },
    { id: 'calendar', label: 'التقويم', icon: CalendarDays },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  const currentNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  const safeAvatar = safeMediaUrl(user.avatar_url);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (RTL Right) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 sticky top-0 h-dvh">
        <div className="px-5 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <img
            src={appIconImg}
            alt="شعار مهمتي"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="font-bold text-base text-slate-900 dark:text-white truncate">مهمتي · Mahamti</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.company_name || 'إدارة المنصة'}
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span
                    className={`text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-teal-700/10 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
              {safeAvatar ? (
                <img src={safeAvatar} alt={user.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                user.name.slice(0, 1)
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{user.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{ROLE_LABELS[user.role]}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Bar (3 clean zones) */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 pt-safe">
          {/* Zone 1: Page Title / Mobile Drawer Trigger */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {currentNav.label}
            </h1>
          </div>

          {/* Zone 2: User context label (hidden on very small screens) */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{user.name}</span>
            <span>·</span>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>

          {/* Zone 3: Quick actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="تبديل المظهر"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label="الإشعارات"
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              user={user}
              stats={stats}
              loading={loadingStats}
              onNavigate={(tab) => setActiveTab(tab as TabId)}
            />
          )}
          {activeTab === 'companies' && (
            <CompaniesView currentUser={user} onRefreshParent={refreshDashboardAndNotifications} />
          )}
          {activeTab === 'projects' && (
            <ProjectsView currentUser={user} onRefreshParent={refreshDashboardAndNotifications} />
          )}
          {activeTab === 'employees' && (
            <EmployeesView currentUser={user} onRefreshParent={refreshDashboardAndNotifications} />
          )}
          {activeTab === 'tasks' && (
            <TasksView currentUser={user} onRefreshParent={refreshDashboardAndNotifications} />
          )}
          {activeTab === 'calendar' && (
            <CalendarView
              currentUser={user}
              onRefreshParent={refreshDashboardAndNotifications}
              onOpenTasksTab={() => setActiveTab('tasks')}
              onOpenProjectsTab={() => setActiveTab('projects')}
            />
          )}
          {activeTab === 'clients' && (
            <ClientsView currentUser={user} onRefreshParent={refreshDashboardAndNotifications} />
          )}
          {activeTab === 'notifications' && (
            <NotificationsView onUnreadChange={(c) => setUnreadCount(c)} />
          )}
          {activeTab === 'settings' && (
            <SettingsProfileView
              user={user}
              darkMode={darkMode}
              onToggleDark={toggleDarkMode}
              onUserUpdated={(updated) => setUser(updated)}
            />
          )}
        </main>
      </div>

      {/* Mobile Slide-Over Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/50 backdrop-blur-sm flex">
          <div className="w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800">
            <div className="px-4 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={appIconImg}
                  alt="مهمتي"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg"
                />
                <span className="font-bold text-slate-900 dark:text-white">مهمتي</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between ${
                      active ? 'bg-teal-700 text-white' : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="text-xs font-bold tabular-nums px-1.5 py-0.5 rounded bg-rose-600 text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-rose-700 dark:text-rose-400 flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Mobile Bottom Tab Bar (Thumb-zone navigation, <= 15% height cap) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe">
        <div className="grid grid-cols-5 h-16">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
                  active ? 'text-teal-700 dark:text-teal-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
