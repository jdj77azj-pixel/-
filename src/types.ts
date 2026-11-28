export type UserRole = 'super_admin' | 'company_admin' | 'project_manager' | 'employee';
export type AccountStatus = 'active' | 'disabled';
export type CompanyStatus = 'active' | 'disabled';
export type ProjectStatus = 'not_started' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'new' | 'in_progress' | 'review' | 'completed' | 'overdue';
export type ClientStatus = 'lead' | 'active' | 'pending_issue' | 'resolved' | 'archived';
export type InteractionType = 'call' | 'email' | 'meeting' | 'support_ticket' | 'note';
export type InteractionRequestStatus = 'open' | 'in_progress' | 'resolved';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  phone: string | null;
  job_title: string | null;
  department: string | null;
  role: UserRole;
  company_id: string | null;
  company_name?: string | null;
  manager_id: string | null;
  manager_name?: string | null;
  status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface Company {
  id: string;
  name: string;
  logo_url: string | null;
  industry: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  description: string | null;
  admin_user_id: string | null;
  admin_name?: string | null;
  admin_email?: string | null;
  status: CompanyStatus;
  employee_count?: number;
  project_count?: number;
  task_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  company_id: string;
  company_name?: string;
  name: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  manager_id: string | null;
  manager_name?: string | null;
  progress: number;
  notes: string | null;
  member_ids: string[];
  member_names?: { id: string; name: string; job_title: string | null; avatar_url: string | null }[];
  task_count?: number;
  completed_task_count?: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectUpdateLog {
  id: string;
  project_id: string;
  user_id: string | null;
  user_name?: string | null;
  summary: string;
  old_status: string | null;
  new_status: string | null;
  old_progress: number | null;
  new_progress: number | null;
  created_at: string;
}

export interface Task {
  id: string;
  company_id: string;
  company_name?: string;
  project_id: string;
  project_name?: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  due_date: string | null;
  notes: string | null;
  created_by: string | null;
  creator_name?: string | null;
  assignee_ids: string[];
  assignees?: { id: string; name: string; avatar_url: string | null; job_title: string | null }[];
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: string;
  entity_type: 'project' | 'task' | 'client';
  entity_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string | null;
  uploader_name?: string | null;
  created_at: string;
}

export interface Client {
  id: string;
  company_id: string;
  company_name_ref?: string;
  project_id: string | null;
  project_name?: string | null;
  name: string;
  organization: string | null;
  email: string | null;
  phone: string | null;
  status: ClientStatus;
  last_contact_at: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientInteraction {
  id: string;
  client_id: string;
  project_id: string | null;
  user_id: string | null;
  user_name?: string | null;
  interaction_type: InteractionType;
  subject: string;
  message: string;
  request_status: InteractionRequestStatus;
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'task_assigned' | 'task_updated' | 'deadline_soon' | 'client_update' | 'system';
  related_type: string | null;
  related_id: string | null;
  is_read: number;
  created_at: string;
}

export interface DashboardStats {
  totalCompanies: number;
  activeCompanies: number;
  totalProjects: number;
  completedProjects: number;
  inProgressProjects: number;
  pausedProjects: number;
  totalEmployees: number;
  activeEmployees: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  inProgressTasks: number;
  totalClients: number;
  pendingClientIssues: number;
  avgProjectProgress: number;
  taskCompletionRate: number;
  recentActivities: {
    id: string;
    summary: string;
    actor_name: string | null;
    project_name: string | null;
    created_at: string;
  }[];
  upcomingDeadlines: Task[];
}

export interface AppSettings {
  app_name: string;
  deadline_alert_hours: string;
  maintenance_mode: string;
  allow_google_login: string;
}
