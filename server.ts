import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { db, hashPassword, hashToken, initDatabase, newId, UPLOAD_DIR, verifyPassword } from './src/server/db.ts';
import type { User, UserRole } from './src/types.ts';

initDatabase();

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT) || 3000;

interface AuthUser extends User {
  password_hash?: string | null;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  authSource?: 'bearer' | 'cookie';
  sessionTokenHash?: string;
}

// Ephemeral in-memory store for OAuth state CSRF tokens (10-min TTL)
const oauthStates = new Map<string, { createdAt: number; redirectUri: string }>();

function cleanupOauthStates() {
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) {
      oauthStates.delete(k);
    }
  }
}

function getAppUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function setSessionCookie(res: Response, rawToken: string) {
  const maxAge = 30 * 24 * 60 * 60;
  // Use SameSite=None; Secure; Partitioned for iframe preview compatibility, plus HttpOnly
  res.setHeader(
    'Set-Cookie',
    `mahamti_session=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `mahamti_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function createSessionForUser(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).run(
    tokenHash,
    userId,
    expiresAt
  );
  return rawToken;
}

function sanitizeUser(row: Record<string, unknown> | undefined): User | null {
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    avatar_url: row.avatar_url ? String(row.avatar_url) : null,
    phone: row.phone ? String(row.phone) : null,
    job_title: row.job_title ? String(row.job_title) : null,
    department: row.department ? String(row.department) : null,
    role: row.role as UserRole,
    company_id: row.company_id ? String(row.company_id) : null,
    company_name: row.company_name ? String(row.company_name) : null,
    manager_id: row.manager_id ? String(row.manager_id) : null,
    manager_name: row.manager_name ? String(row.manager_name) : null,
    status: (row.status as 'active' | 'disabled') || 'active',
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function getUserById(userId: string): User | null {
  const row = db
    .prepare(
      `SELECT u.*, c.name AS company_name, m.name AS manager_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       LEFT JOIN users m ON m.id = u.manager_id
       WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;
  return sanitizeUser(row);
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function validateUserInCompany(userId: string, companyId: string | null): boolean {
  if (!companyId) return false;
  const row = db
    .prepare(`SELECT id FROM users WHERE id = ? AND company_id = ?`)
    .get(userId, companyId);
  return Boolean(row);
}

function filterValidCompanyUserIds(companyId: string, rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) return [];
  const valid: string[] = [];
  const checkStmt = db.prepare(`SELECT id FROM users WHERE id = ? AND company_id = ?`);
  for (const id of rawIds) {
    if (typeof id === 'string' && id.trim() && checkStmt.get(id.trim(), companyId)) {
      if (!valid.includes(id.trim())) valid.push(id.trim());
    }
  }
  return valid;
}

function deleteEntityAttachments(entityType: 'project' | 'task' | 'client', entityId: string) {
  const rows = db
    .prepare(`SELECT id, stored_name FROM attachments WHERE entity_type = ? AND entity_id = ?`)
    .all(entityType, entityId) as { id: string; stored_name: string }[];
  for (const r of rows) {
    const p = path.resolve(UPLOAD_DIR, r.stored_name);
    if (p.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch {
        // Ignore file unlink failure
      }
    }
  }
  db.prepare(`DELETE FROM attachments WHERE entity_type = ? AND entity_id = ?`).run(entityType, entityId);
}

// Allowlist-based CORS for native Capacitor apps & configured origins
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const appUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : '';
  const currentHostOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : '';
  const allowedOrigins = new Set(
    [
      'capacitor://localhost',
      'http://localhost',
      'https://localhost',
      'http://localhost:3000',
      currentHostOrigin,
      appUrl,
    ].filter(Boolean)
  );

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  let source: 'bearer' | 'cookie' = 'bearer';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
    source = 'bearer';
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.mahamti_session) {
      rawToken = cookies.mahamti_session;
      source = 'cookie';
    }
  }

  if (!rawToken) {
    return res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
  }

  // CSRF check for cookie-authenticated mutations
  if (source === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const customHdr = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.get('host') || '');
    const originMatchesHost =
      origin && expectedHost && (() => {
        try {
          return new URL(origin).host === expectedHost;
        } catch {
          return false;
        }
      })();
    if (customHdr !== 'MahamtiApp' && !originMatchesHost) {
      return res.status(403).json({ error: 'طلب غير مصرح به (تحقق الأمان)' });
    }
  }

  const tokenHash = hashToken(rawToken);
  const sessionRow = db
    .prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`)
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;

  if (!sessionRow || new Date(sessionRow.expires_at).getTime() < Date.now()) {
    if (sessionRow) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    }
    return res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً' });
  }

  const user = getUserById(sessionRow.user_id);
  if (!user) {
    return res.status(401).json({ error: 'الحساب غير موجود' });
  }
  if (user.status === 'disabled') {
    return res.status(403).json({ error: 'تم إيقاف هذا الحساب. يرجى التواصل مع الإدارة.' });
  }

  // Block non-super-admins if their company is disabled or maintenance mode is active
  if (user.role !== 'super_admin') {
    const maint = db.prepare(`SELECT value FROM app_settings WHERE key = 'maintenance_mode'`).get() as { value: string } | undefined;
    if (maint?.value === 'true') {
      return res.status(503).json({ error: 'التطبيق في وضع الصيانة حالياً من قبل مالك التطبيق' });
    }
    if (user.company_id) {
      const comp = db.prepare(`SELECT status FROM companies WHERE id = ?`).get(user.company_id) as { status: string } | undefined;
      if (comp && comp.status === 'disabled') {
        return res.status(403).json({ error: 'تم تعطيل حساب الشركة التابع لها حالياً' });
      }
    }
  }

  req.user = user;
  req.authSource = source;
  req.sessionTokenHash = tokenHash;
  next();
}

function requireRole(roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'ليست لديك الصلاحية لتنفيذ هذا الإجراء' });
    }
    next();
  };
}

function createNotification(params: {
  userId: string;
  title: string;
  message: string;
  type: 'task_assigned' | 'task_updated' | 'deadline_soon' | 'client_update' | 'system';
  relatedType?: string;
  relatedId?: string;
}) {
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, related_type, related_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId('ntf'),
    params.userId,
    params.title,
    params.message,
    params.type,
    params.relatedType || null,
    params.relatedId || null
  );
}

// Sweep overdue tasks and approaching deadlines safely
function runTaskDeadlineSweep() {
  const todayStr = new Date().toISOString().slice(0, 10);
  // Flag overdue tasks
  db.prepare(
    `UPDATE tasks
     SET status = 'overdue', updated_at = datetime('now')
     WHERE due_date IS NOT NULL
       AND due_date != ''
       AND due_date < ?
       AND status IN ('new', 'in_progress', 'review')`
  ).run(todayStr);

  // Check approaching deadlines within configured hours
  const setting = db.prepare(`SELECT value FROM app_settings WHERE key = 'deadline_alert_hours'`).get() as { value: string } | undefined;
  const hours = Math.max(1, Math.min(168, Number(setting?.value || 24)));
  const futureDate = new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 10);

  const approaching = db
    .prepare(
      `SELECT t.id, t.title, t.due_date, p.manager_id
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.due_date IS NOT NULL
         AND t.due_date != ''
         AND t.due_date >= ?
         AND t.due_date <= ?
         AND t.status IN ('new', 'in_progress', 'review')`
    )
    .all(todayStr, futureDate) as { id: string; title: string; due_date: string; manager_id: string | null }[];

  for (const task of approaching) {
    const assignees = db
      .prepare(`SELECT user_id FROM task_assignees WHERE task_id = ?`)
      .all(task.id) as { user_id: string }[];
    const recipients = new Set<string>(assignees.map((a) => a.user_id));
    if (task.manager_id) recipients.add(task.manager_id);

    for (const uid of recipients) {
      const exists = db
        .prepare(
          `SELECT id FROM notifications
           WHERE user_id = ? AND related_id = ? AND type = 'deadline_soon'
             AND created_at >= datetime('now', '-24 hours')`
        )
        .get(uid, task.id);
      if (!exists) {
        createNotification({
          userId: uid,
          title: 'اقتراب موعد تسليم مهمة',
          message: `المهمة "${task.title}" مستحقة التسليم في ${task.due_date}`,
          type: 'deadline_soon',
          relatedType: 'task',
          relatedId: task.id,
        });
      }
    }
  }
}

// Helper: Check if user can access a project
function canAccessProject(user: User, projectId: string): { ok: boolean; project?: Record<string, unknown> } {
  const project = db.prepare(`SELECT * FROM projects WHERE id = ?`).get(projectId) as Record<string, unknown> | undefined;
  if (!project) return { ok: false };
  if (user.role === 'super_admin') return { ok: true, project };
  if (project.company_id !== user.company_id) return { ok: false };
  if (user.role === 'company_admin') return { ok: true, project };
  if (user.role === 'project_manager' && project.manager_id === user.id) return { ok: true, project };
  const isMember = db
    .prepare(`SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?`)
    .get(projectId, user.id);
  if (isMember) return { ok: true, project };
  const hasTask = db
    .prepare(
      `SELECT 1 FROM task_assignees ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE t.project_id = ? AND ta.user_id = ?`
    )
    .get(projectId, user.id);
  return { ok: Boolean(hasTask), project };
}

// Helper: Check if user can access a task
function canAccessTask(user: User, taskId: string): { ok: boolean; task?: Record<string, unknown> } {
  const task = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(taskId) as Record<string, unknown> | undefined;
  if (!task) return { ok: false };
  if (user.role === 'super_admin') return { ok: true, task };
  if (task.company_id !== user.company_id) return { ok: false };
  if (user.role === 'company_admin') return { ok: true, task };
  const proj = db.prepare(`SELECT manager_id FROM projects WHERE id = ?`).get(task.project_id) as { manager_id: string | null } | undefined;
  if (user.role === 'project_manager' && proj?.manager_id === user.id) return { ok: true, task };
  if (task.created_by === user.id) return { ok: true, task };
  const isAssignee = db.prepare(`SELECT 1 FROM task_assignees WHERE task_id = ? AND user_id = ?`).get(taskId, user.id);
  return { ok: Boolean(isAssignee), task };
}

// Helper: Check if user can access a client
function canAccessClient(user: User, clientId: string): { ok: boolean; client?: Record<string, unknown> } {
  const client = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(clientId) as Record<string, unknown> | undefined;
  if (!client) return { ok: false };
  if (user.role === 'super_admin') return { ok: true, client };
  if (!user.company_id || client.company_id !== user.company_id) return { ok: false };
  if (user.role === 'company_admin') return { ok: true, client };
  if (!client.project_id) return { ok: true, client };
  const projAccess = canAccessProject(user, String(client.project_id));
  return { ok: projAccess.ok, client };
}

// ==================== AUTH ROUTES ====================

app.get('/api/auth/bootstrap-status', (req: Request, res: Response) => {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'super_admin'`).get() as { count: number };
  const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const appUrl = getAppUrl(req);
  res.json({
    needsSetup: row.count === 0,
    googleConfigured,
    callbackUrls: {
      current: `${appUrl}/auth/callback`,
    },
  });
});

// One-time atomic Super Admin setup/claim (only works when zero super_admin exists)
app.post('/api/auth/claim-super-admin', (req: Request, res: Response) => {
  const { name, email, password, phone } = req.body || {};
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح' });
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب أن تتكون من 8 أحرف على الأقل' });
  }

  const claimTx = db.transaction(() => {
    const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'super_admin'`).get();
    if (existingAdmin) {
      return { conflict: true as const };
    }
    const cleanEmail = email.trim().toLowerCase();
    const existingByEmail = db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail) as { id: string } | undefined;
    if (existingByEmail) {
      return { emailTaken: true as const };
    }
    const id = newId('usr');
    db.prepare(
      `INSERT INTO users (id, email, name, phone, job_title, department, role, status, password_hash)
       VALUES (?, ?, ?, ?, 'مالك التطبيق والمدير العام', 'الإدارة العليا', 'super_admin', 'active', ?)`
    ).run(id, cleanEmail, name.trim(), phone ? String(phone).trim() : null, hashPassword(password));
    return { id };
  });

  const result = claimTx();
  if ('conflict' in result) {
    return res.status(403).json({ error: 'تم تفعيل حساب مالك التطبيق مسبقاً' });
  }
  if ('emailTaken' in result) {
    return res.status(409).json({ error: 'البريد الإلكتروني مستخدم مسبقاً' });
  }

  const token = createSessionForUser(result.id);
  setSessionCookie(res, token);
  const user = getUserById(result.id);
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body || {};
  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    return res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const row = db
    .prepare(`SELECT id, password_hash, status, role, company_id FROM users WHERE email = ?`)
    .get(cleanEmail) as
    | { id: string; password_hash: string | null; status: string; role: UserRole; company_id: string | null }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
  }

  if (row.status === 'disabled') {
    return res.status(403).json({ error: 'تم إيقاف حسابك. يرجى التواصل مع الإدارة.' });
  }

  if (row.role !== 'super_admin' && row.company_id) {
    const comp = db.prepare(`SELECT status FROM companies WHERE id = ?`).get(row.company_id) as { status: string } | undefined;
    if (comp && comp.status === 'disabled') {
      return res.status(403).json({ error: 'تم تعطيل الشركة التابع لها حسابك حالياً.' });
    }
  }

  const token = createSessionForUser(row.id);
  setSessionCookie(res, token);
  const user = getUserById(row.id);
  res.json({ token, user });
});

// Google OAuth URL Generator (Popup flow directly to Google)
app.get('/api/auth/google/url', (req: Request, res: Response) => {
  const allowSetting = db.prepare(`SELECT value FROM app_settings WHERE key = 'allow_google_login'`).get() as { value: string } | undefined;
  if (allowSetting?.value === 'false') {
    return res.status(403).json({ error: 'تم تعطيل تسجيل الدخول عبر Google من إعدادات التطبيق' });
  }
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res.status(501).json({
      error: 'لم يتم ضبط بيانات اعتماد Google OAuth (GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET) في إعدادات الخادم بعد.',
      needsConfig: true,
    });
  }

  cleanupOauthStates();
  const state = crypto.randomBytes(24).toString('hex');
  const redirectUri = `${getAppUrl(req)}/auth/callback`;
  oauthStates.set(state, { createdAt: Date.now(), redirectUri });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state,
  });

  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

function renderOAuthCallbackHtml(payload: Record<string, unknown>, messageAr: string) {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const safeMsg = messageAr.replace(/[<>&"']/g, '');
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>مهمتي - تسجيل الدخول</title>
  <style>
    body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; text-align: center; padding: 24px; }
    .box { max-width: 420px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; }
  </style>
</head>
<body>
  <div class="box">
    <p>${safeMsg}</p>
  </div>
  <script>
    (function() {
      var data = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(data, '*');
        setTimeout(function() { window.close(); }, 350);
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`;
}

// Handle Google OAuth Callback (both with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  const { code, state, error } = req.query;
  if (error) {
    return res.send(
      renderOAuthCallbackHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'تم إلغاء تسجيل الدخول عبر Google أو تعذر إتمامه' },
        'تعذر إتمام تسجيل الدخول. يمكنك إغلاق هذه النافذة.'
      )
    );
  }

  if (!code || typeof code !== 'string' || !state || typeof state !== 'string') {
    return res
      .status(400)
      .send(
        renderOAuthCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: 'بيانات التحقق من Google غير مكتملة' },
          'بيانات التحقق غير مكتملة.'
        )
      );
  }

  const savedState = oauthStates.get(state);
  oauthStates.delete(state);
  if (!savedState) {
    return res
      .status(400)
      .send(
        renderOAuthCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: 'انتهت صلاحية جلسة التحقق، يرجى المحاولة مجدداً' },
          'انتهت صلاحية التحقق. يرجى المحاولة مجدداً.'
        )
      );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res
      .status(500)
      .send(
        renderOAuthCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: 'إعدادات Google OAuth غير مكتملة على الخادم' },
          'إعدادات OAuth غير مكتملة.'
        )
      );
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: savedState.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error || 'Token exchange failed');
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || !profile.email_verified) {
      return res.send(
        renderOAuthCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: 'البريد الإلكتروني في Google غير موثق' },
          'البريد الإلكتروني في Google غير موثق.'
        )
      );
    }

    const cleanEmail = profile.email.trim().toLowerCase();
    let userRow = db
      .prepare(`SELECT id, status, role, company_id FROM users WHERE google_sub = ? OR email = ?`)
      .get(profile.sub, cleanEmail) as
      | { id: string; status: string; role: UserRole; company_id: string | null }
      | undefined;

    if (!userRow) {
      const adminCount = (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin'`).get() as { c: number }).c;
      const envSuperAdmin = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
      if (adminCount === 0 || (envSuperAdmin && envSuperAdmin === cleanEmail)) {
        const newUserId = newId('usr');
        db.prepare(
          `INSERT INTO users (id, email, name, avatar_url, job_title, department, role, status, google_sub)
           VALUES (?, ?, ?, ?, 'مالك التطبيق والمدير العام', 'الإدارة العليا', 'super_admin', 'active', ?)`
        ).run(newUserId, cleanEmail, profile.name || cleanEmail, profile.picture || null, profile.sub);
        userRow = { id: newUserId, status: 'active', role: 'super_admin', company_id: null };
      } else {
        return res.send(
          renderOAuthCallbackHtml(
            {
              type: 'OAUTH_AUTH_ERROR',
              error: 'هذا البريد غير مسجل في النظام. اطلب من مدير الشركة أو مالك التطبيق إضافتك أولاً.',
            },
            'الحساب غير مسجل في النظام. يرجى مراجعة الإدارة.'
          )
        );
      }
    } else {
      if (userRow.status === 'disabled') {
        return res.send(
          renderOAuthCallbackHtml(
            { type: 'OAUTH_AUTH_ERROR', error: 'تم إيقاف حسابك. يرجى التواصل مع الإدارة.' },
            'تم إيقاف هذا الحساب.'
          )
        );
      }
      if (userRow.role !== 'super_admin' && userRow.company_id) {
        const comp = db.prepare(`SELECT status FROM companies WHERE id = ?`).get(userRow.company_id) as { status: string } | undefined;
        if (comp && comp.status === 'disabled') {
          return res.send(
            renderOAuthCallbackHtml(
              { type: 'OAUTH_AUTH_ERROR', error: 'تم تعطيل الشركة التابع لها حسابك حالياً.' },
              'تم تعطيل الشركة التابع لها حسابك.'
            )
          );
        }
      }
      const safeAvatar = sanitizeHttpUrl(profile.picture);
      db.prepare(`UPDATE users SET google_sub = COALESCE(google_sub, ?), avatar_url = COALESCE(avatar_url, ?), updated_at = datetime('now') WHERE id = ?`).run(
        profile.sub,
        safeAvatar,
        userRow.id
      );
    }

    const sessionToken = createSessionForUser(userRow.id);
    setSessionCookie(res, sessionToken);
    return res.send(
      renderOAuthCallbackHtml(
        { type: 'OAUTH_AUTH_SUCCESS', token: sessionToken },
        'تم تسجيل الدخول بنجاح! جارٍ تحويلك إلى منصة مهمتي...'
      )
    );
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return res.send(
      renderOAuthCallbackHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'حدث خطأ أثناء الاتصال بخدمة Google' },
        'حدث خطأ أثناء تسجيل الدخول عبر Google.'
      )
    );
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    rawToken = cookies.mahamti_session || null;
  }
  if (rawToken) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(rawToken));
  }
  clearSessionCookie(res);
  res.json({ success: true });
});

// ==================== PROFILE & SETTINGS ====================

app.patch('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const { name, phone, job_title, avatar_url, currentPassword, newPassword } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'الاسم مطلوب (حرفان على الأقل)' });
  }

  if (newPassword) {
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
    }
    const existing = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(user.id) as { password_hash: string | null } | undefined;
    if (existing?.password_hash) {
      if (!currentPassword || !verifyPassword(String(currentPassword), existing.password_hash)) {
        return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
      }
    }
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), user.id);
    if (req.sessionTokenHash) {
      db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`).run(user.id, req.sessionTokenHash);
    }
  }

  const nextAvatar =
    avatar_url !== undefined
      ? sanitizeHttpUrl(avatar_url)
      : user.avatar_url;

  db.prepare(
    `UPDATE users SET name = ?, phone = ?, job_title = ?, avatar_url = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    name.trim(),
    phone !== undefined ? (phone ? String(phone).trim() : null) : user.phone,
    job_title !== undefined ? (job_title ? String(job_title).trim() : null) : user.job_title,
    nextAvatar,
    user.id
  );

  res.json({ user: getUserById(user.id) });
});

app.get('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = db.prepare(`SELECT key, value FROM app_settings`).all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  const appUrl = getAppUrl(req);
  res.json({
    settings,
    googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    callbackUrl: `${appUrl}/auth/callback`,
  });
});

app.patch('/api/settings', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const allowed = ['app_name', 'deadline_alert_hours', 'maintenance_mode', 'allow_google_login'];
  const upsert = db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  for (const key of allowed) {
    if (req.body && req.body[key] !== undefined) {
      upsert.run(key, String(req.body[key]));
    }
  }
  const rows = db.prepare(`SELECT key, value FROM app_settings`).all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

// ==================== DASHBOARD STATS ====================

app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  runTaskDeadlineSweep();
  const user = req.user!;

  let totalCompanies = 0;
  let activeCompanies = 0;
  let projects: { id: string; status: string; progress: number }[] = [];
  let employees: { id: string; status: string }[] = [];
  let tasks: { id: string; status: string; progress: number; due_date: string | null }[] = [];
  let clients: { id: string; status: string }[] = [];

  if (user.role === 'super_admin') {
    const compStats = db.prepare(`SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active FROM companies`).get() as { total: number; active: number | null };
    totalCompanies = compStats.total;
    activeCompanies = compStats.active || 0;
    projects = db.prepare(`SELECT id, status, progress FROM projects`).all() as typeof projects;
    employees = db.prepare(`SELECT id, status FROM users WHERE role != 'super_admin'`).all() as typeof employees;
    tasks = db.prepare(`SELECT id, status, progress, due_date FROM tasks`).all() as typeof tasks;
    clients = db.prepare(`SELECT id, status FROM clients`).all() as typeof clients;
  } else if (user.role === 'company_admin' && user.company_id) {
    totalCompanies = 1;
    activeCompanies = 1;
    projects = db.prepare(`SELECT id, status, progress FROM projects WHERE company_id = ?`).all(user.company_id) as typeof projects;
    employees = db.prepare(`SELECT id, status FROM users WHERE company_id = ?`).all(user.company_id) as typeof employees;
    tasks = db.prepare(`SELECT id, status, progress, due_date FROM tasks WHERE company_id = ?`).all(user.company_id) as typeof tasks;
    clients = db.prepare(`SELECT id, status FROM clients WHERE company_id = ?`).all(user.company_id) as typeof clients;
  } else if (user.role === 'project_manager' && user.company_id) {
    totalCompanies = 1;
    activeCompanies = 1;
    projects = db
      .prepare(
        `SELECT DISTINCT p.id, p.status, p.progress FROM projects p
         LEFT JOIN project_members pm ON pm.project_id = p.id
         WHERE p.company_id = ? AND (p.manager_id = ? OR pm.user_id = ?)`
      )
      .all(user.company_id, user.id, user.id) as typeof projects;
    employees = db.prepare(`SELECT id, status FROM users WHERE company_id = ?`).all(user.company_id) as typeof employees;
    const pIds = projects.map((p) => p.id);
    if (pIds.length > 0) {
      const ph = pIds.map(() => '?').join(',');
      tasks = db.prepare(`SELECT id, status, progress, due_date FROM tasks WHERE project_id IN (${ph})`).all(...pIds) as typeof tasks;
      clients = db.prepare(`SELECT id, status FROM clients WHERE company_id = ? AND (project_id IN (${ph}) OR project_id IS NULL)`).all(user.company_id, ...pIds) as typeof clients;
    }
  } else if (user.company_id) {
    totalCompanies = 1;
    activeCompanies = 1;
    projects = db
      .prepare(
        `SELECT DISTINCT p.id, p.status, p.progress FROM projects p
         LEFT JOIN project_members pm ON pm.project_id = p.id
         LEFT JOIN tasks t ON t.project_id = p.id
         LEFT JOIN task_assignees ta ON ta.task_id = t.id
         WHERE p.company_id = ? AND (pm.user_id = ? OR ta.user_id = ?)`
      )
      .all(user.company_id, user.id, user.id) as typeof projects;
    employees = db.prepare(`SELECT id, status FROM users WHERE company_id = ? AND status = 'active'`).all(user.company_id) as typeof employees;
    tasks = db
      .prepare(
        `SELECT DISTINCT t.id, t.status, t.progress, t.due_date FROM tasks t
         JOIN task_assignees ta ON ta.task_id = t.id
         WHERE ta.user_id = ?`
      )
      .all(user.id) as typeof tasks;
    const pIds = projects.map((p) => p.id);
    if (pIds.length > 0) {
      const ph = pIds.map(() => '?').join(',');
      clients = db.prepare(`SELECT id, status FROM clients WHERE project_id IN (${ph})`).all(...pIds) as typeof clients;
    }
  }

  const completedProjects = projects.filter((p) => p.status === 'completed').length;
  const inProgressProjects = projects.filter((p) => p.status === 'in_progress').length;
  const pausedProjects = projects.filter((p) => p.status === 'paused').length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const overdueTasks = tasks.filter((t) => t.status === 'overdue').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'in_progress' || t.status === 'review').length;

  const avgProjectProgress =
    projects.length > 0 ? Math.round(projects.reduce((sum, p) => sum + (p.progress || 0), 0) / projects.length) : 0;
  const taskCompletionRate = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  let recentActivities: { id: string; summary: string; actor_name: string | null; project_name: string | null; created_at: string }[] = [];
  if (user.role === 'super_admin') {
    recentActivities = db
      .prepare(
        `SELECT pu.id, pu.summary, u.name AS actor_name, p.name AS project_name, pu.created_at
         FROM project_updates pu
         LEFT JOIN users u ON u.id = pu.user_id
         LEFT JOIN projects p ON p.id = pu.project_id
         ORDER BY pu.created_at DESC LIMIT 8`
      )
      .all() as typeof recentActivities;
  } else if (projects.length > 0) {
    const ph = projects.map(() => '?').join(',');
    recentActivities = db
      .prepare(
        `SELECT pu.id, pu.summary, u.name AS actor_name, p.name AS project_name, pu.created_at
         FROM project_updates pu
         LEFT JOIN users u ON u.id = pu.user_id
         LEFT JOIN projects p ON p.id = pu.project_id
         WHERE pu.project_id IN (${ph})
         ORDER BY pu.created_at DESC LIMIT 8`
      )
      .all(...projects.map((p) => p.id)) as typeof recentActivities;
  }

  let upcomingDeadlines: Record<string, unknown>[] = [];
  if (tasks.length > 0) {
    const tIds = tasks.map((t) => t.id);
    const ph = tIds.map(() => '?').join(',');
    upcomingDeadlines = db
      .prepare(
        `SELECT t.*, p.name AS project_name, c.name AS company_name
         FROM tasks t
         JOIN projects p ON p.id = t.project_id
         JOIN companies c ON c.id = t.company_id
         WHERE t.id IN (${ph}) AND t.status != 'completed' AND t.due_date IS NOT NULL AND t.due_date != ''
         ORDER BY t.due_date ASC LIMIT 6`
      )
      .all(...tIds) as Record<string, unknown>[];
  }

  res.json({
    totalCompanies,
    activeCompanies,
    totalProjects: projects.length,
    completedProjects,
    inProgressProjects,
    pausedProjects,
    totalEmployees: employees.length,
    activeEmployees: employees.filter((e) => e.status === 'active').length,
    totalTasks: tasks.length,
    completedTasks,
    overdueTasks,
    inProgressTasks,
    totalClients: clients.length,
    pendingClientIssues: clients.filter((c) => c.status === 'pending_issue').length,
    avgProjectProgress,
    taskCompletionRate,
    recentActivities,
    upcomingDeadlines,
  });
});

// ==================== COMPANIES ROUTES ====================

app.get('/api/companies', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const query = `
    SELECT c.*,
      u.name AS admin_name,
      u.email AS admin_email,
      (SELECT COUNT(*) FROM users emp WHERE emp.company_id = c.id) AS employee_count,
      (SELECT COUNT(*) FROM projects pr WHERE pr.company_id = c.id) AS project_count,
      (SELECT COUNT(*) FROM tasks tk WHERE tk.company_id = c.id) AS task_count
    FROM companies c
    LEFT JOIN users u ON u.id = c.admin_user_id
  `;

  if (user.role === 'super_admin') {
    const rows = db.prepare(`${query} ORDER BY c.created_at DESC`).all();
    return res.json({ companies: rows });
  }
  if (!user.company_id) {
    return res.json({ companies: [] });
  }
  const rows = db.prepare(`${query} WHERE c.id = ?`).all(user.company_id);
  res.json({ companies: rows });
});

app.get('/api/companies/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const companyId = req.params.id;
  if (user.role !== 'super_admin' && user.company_id !== companyId) {
    return res.status(403).json({ error: 'لا يمكنك الوصول إلى بيانات شركة أخرى' });
  }

  const company = db
    .prepare(
      `SELECT c.*, u.name AS admin_name, u.email AS admin_email
       FROM companies c
       LEFT JOIN users u ON u.id = c.admin_user_id
       WHERE c.id = ?`
    )
    .get(companyId);
  if (!company) return res.status(404).json({ error: 'الشركة غير موجودة' });

  const employees = db
    .prepare(
      `SELECT id, email, name, avatar_url, phone, job_title, department, role, company_id, manager_id, status, created_at, updated_at
       FROM users WHERE company_id = ? ORDER BY created_at DESC`
    )
    .all(companyId);

  const projects = db
    .prepare(
      `SELECT p.*, u.name AS manager_name,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'completed') AS completed_task_count
       FROM projects p
       LEFT JOIN users u ON u.id = p.manager_id
       WHERE p.company_id = ? ORDER BY p.created_at DESC`
    )
    .all(companyId);

  const tasks = db
    .prepare(
      `SELECT t.*, p.name AS project_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.company_id = ? ORDER BY t.created_at DESC LIMIT 50`
    )
    .all(companyId);

  res.json({ company, employees, projects, tasks });
});

app.post('/api/companies', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const { name, logo_url, industry, email, phone, address, description, adminName, adminEmail, adminPassword, adminPhone } = req.body || {};
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'اسم الشركة مطلوب' });
  }

  const safeLogoUrl = logo_url && String(logo_url).trim() ? sanitizeHttpUrl(logo_url) : null;
  if (logo_url && String(logo_url).trim() && !safeLogoUrl) {
    return res.status(400).json({ error: 'رابط شعار الشركة غير صالح (يجب أن يبدأ بـ http أو https)' });
  }

  const companyId = newId('cmp');
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO companies (id, name, logo_url, industry, email, phone, address, description, admin_user_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'active')`
    ).run(
      companyId,
      name.trim(),
      safeLogoUrl,
      industry ? String(industry).trim() : null,
      email ? String(email).trim() : null,
      phone ? String(phone).trim() : null,
      address ? String(address).trim() : null,
      description ? String(description).trim() : null
    );

    let adminUserId: string | null = null;
    if (adminEmail && typeof adminEmail === 'string' && adminEmail.trim()) {
      const cleanAdminEmail = adminEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanAdminEmail)) {
        throw new Error('البريد الإلكتروني لمدير الشركة غير صحيح');
      }
      const existing = db.prepare(`SELECT id, role FROM users WHERE email = ?`).get(cleanAdminEmail) as { id: string; role: string } | undefined;
      if (existing) {
        if (existing.role === 'super_admin') {
          throw new Error('لا يمكن تحويل حساب مالك التطبيق إلى مدير شركة فقط');
        }
        adminUserId = existing.id;
        db.prepare(`UPDATE users SET company_id = ?, role = 'company_admin', updated_at = datetime('now') WHERE id = ?`).run(
          companyId,
          existing.id
        );
      } else {
        if (!adminPassword || typeof adminPassword !== 'string' || adminPassword.length < 8) {
          throw new Error('كلمة مرور مدير الشركة مطلوبة (8 أحرف على الأقل)');
        }
        adminUserId = newId('usr');
        db.prepare(
          `INSERT INTO users (id, email, name, phone, job_title, department, role, company_id, status, password_hash)
           VALUES (?, ?, ?, ?, 'مدير الشركة', 'الإدارة', 'company_admin', ?, 'active', ?)`
        ).run(
          adminUserId,
          cleanAdminEmail,
          (adminName && String(adminName).trim()) || 'مدير الشركة',
          adminPhone ? String(adminPhone).trim() : null,
          companyId,
          hashPassword(adminPassword)
        );
      }
      db.prepare(`UPDATE companies SET admin_user_id = ? WHERE id = ?`).run(adminUserId, companyId);
    }
  });

  try {
    tx();
    const company = db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId);
    res.status(201).json({ company });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء الشركة' });
  }
});

app.patch('/api/companies/:id', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const companyId = req.params.id;
  if (user.role !== 'super_admin' && user.company_id !== companyId) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذه الشركة' });
  }

  const existing = db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'الشركة غير موجودة' });

  const { name, logo_url, industry, email, phone, address, description, status, admin_user_id } = req.body || {};
  let nextLogo = existing.logo_url;
  if (logo_url !== undefined) {
    if (logo_url && String(logo_url).trim()) {
      const safe = sanitizeHttpUrl(logo_url);
      if (!safe) {
        return res.status(400).json({ error: 'رابط شعار الشركة غير صالح (يجب أن يبدأ بـ http أو https)' });
      }
      nextLogo = safe;
    } else {
      nextLogo = null;
    }
  }

  const nextStatus = user.role === 'super_admin' && (status === 'active' || status === 'disabled') ? status : String(existing.status);
  let nextAdminId = existing.admin_user_id;
  if (user.role === 'super_admin' && admin_user_id !== undefined) {
    if (!admin_user_id) {
      nextAdminId = null;
    } else {
      const adm = db.prepare(`SELECT id, role, company_id FROM users WHERE id = ?`).get(String(admin_user_id)) as
        | { id: string; role: string; company_id: string | null }
        | undefined;
      if (!adm || adm.role === 'super_admin' || (adm.company_id && adm.company_id !== companyId)) {
        return res.status(400).json({ error: 'المستخدم المختار كمدير غير صالح لهذه الشركة' });
      }
      nextAdminId = adm.id;
      db.prepare(`UPDATE users SET company_id = ?, role = 'company_admin', updated_at = datetime('now') WHERE id = ?`).run(
        companyId,
        adm.id
      );
    }
  }

  db.prepare(
    `UPDATE companies
     SET name = ?, logo_url = ?, industry = ?, email = ?, phone = ?, address = ?, description = ?, status = ?, admin_user_id = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name && String(name).trim() ? String(name).trim() : String(existing.name),
    nextLogo,
    industry !== undefined ? (industry ? String(industry).trim() : null) : existing.industry,
    email !== undefined ? (email ? String(email).trim() : null) : existing.email,
    phone !== undefined ? (phone ? String(phone).trim() : null) : existing.phone,
    address !== undefined ? (address ? String(address).trim() : null) : existing.address,
    description !== undefined ? (description ? String(description).trim() : null) : existing.description,
    nextStatus,
    nextAdminId,
    companyId
  );

  const updated = db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId);
  res.json({ company: updated });
});

app.delete('/api/companies/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const companyId = req.params.id;
  const exists = db.prepare(`SELECT id FROM companies WHERE id = ?`).get(companyId);
  if (!exists) return res.status(404).json({ error: 'الشركة غير موجودة' });

  const tx = db.transaction(() => {
    const compProjects = db.prepare(`SELECT id FROM projects WHERE company_id = ?`).all(companyId) as { id: string }[];
    for (const p of compProjects) deleteEntityAttachments('project', p.id);
    const compTasks = db.prepare(`SELECT id FROM tasks WHERE company_id = ?`).all(companyId) as { id: string }[];
    for (const t of compTasks) deleteEntityAttachments('task', t.id);
    const compClients = db.prepare(`SELECT id FROM clients WHERE company_id = ?`).all(companyId) as { id: string }[];
    for (const cl of compClients) deleteEntityAttachments('client', cl.id);

    db.prepare(`DELETE FROM companies WHERE id = ?`).run(companyId);
  });

  tx();
  res.json({ success: true });
});

// ==================== EMPLOYEES / USERS ROUTES ====================

app.get('/api/users', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const companyFilter = req.query.companyId ? String(req.query.companyId) : null;

  const baseQuery = `
    SELECT u.id, u.email, u.name, u.avatar_url, u.phone, u.job_title, u.department, u.role, u.company_id,
           u.manager_id, u.status, u.created_at, u.updated_at,
           c.name AS company_name, m.name AS manager_name
    FROM users u
    LEFT JOIN companies c ON c.id = u.company_id
    LEFT JOIN users m ON m.id = u.manager_id
  `;

  if (user.role === 'super_admin') {
    const rows = companyFilter
      ? db.prepare(`${baseQuery} WHERE u.company_id = ? ORDER BY u.created_at DESC`).all(companyFilter)
      : db.prepare(`${baseQuery} ORDER BY u.created_at DESC`).all();
    return res.json({ users: rows });
  }
  if (!user.company_id) return res.json({ users: [] });
  const rows = db.prepare(`${baseQuery} WHERE u.company_id = ? ORDER BY u.created_at DESC`).all(user.company_id);
  res.json({ users: rows });
});

app.get('/api/users/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const requester = req.user!;
  const target = getUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'الموظف غير موجود' });

  if (requester.role !== 'super_admin' && target.company_id !== requester.company_id) {
    return res.status(403).json({ error: 'لا يمكنك عرض بيانات موظف في شركة أخرى' });
  }

  const projects = db
    .prepare(
      `SELECT DISTINCT p.* FROM projects p
       LEFT JOIN project_members pm ON pm.project_id = p.id
       WHERE p.manager_id = ? OR pm.user_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(target.id, target.id);

  const tasks = db
    .prepare(
      `SELECT DISTINCT t.*, p.name AS project_name
       FROM tasks t
       JOIN task_assignees ta ON ta.task_id = t.id
       JOIN projects p ON p.id = t.project_id
       WHERE ta.user_id = ?
       ORDER BY t.created_at DESC`
    )
    .all(target.id);

  res.json({ user: target, projects, tasks });
});

app.post('/api/users', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const { name, email, password, phone, job_title, department, role, company_id, manager_id, avatar_url } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'اسم الموظف مطلوب' });
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'كلمة المرور المبدئية مطلوبة (8 أحرف على الأقل)' });
  }

  const targetRole: UserRole =
    role === 'super_admin' && actor.role === 'super_admin'
      ? 'super_admin'
      : role === 'company_admin' || role === 'project_manager' || role === 'employee'
      ? role
      : 'employee';

  const targetCompanyId = actor.role === 'super_admin' ? (company_id || null) : actor.company_id;
  if (targetRole !== 'super_admin' && !targetCompanyId) {
    return res.status(400).json({ error: 'يرجى تحديد الشركة التابع لها الموظف' });
  }
  if (targetCompanyId && !db.prepare(`SELECT id FROM companies WHERE id = ?`).get(targetCompanyId)) {
    return res.status(404).json({ error: 'الشركة المحددة غير موجودة' });
  }
  if (manager_id) {
    if (!targetCompanyId || !validateUserInCompany(String(manager_id), targetCompanyId)) {
      return res.status(400).json({ error: 'المدير المسؤول المحدد لا ينتمي لنفس الشركة' });
    }
  }
  const safeAvatar = avatar_url && String(avatar_url).trim() ? sanitizeHttpUrl(avatar_url) : null;
  if (avatar_url && String(avatar_url).trim() && !safeAvatar) {
    return res.status(400).json({ error: 'رابط الصورة الشخصية غير صالح (يجب أن يبدأ بـ http أو https)' });
  }

  if (actor.role !== 'super_admin' && targetRole === 'company_admin' && actor.role !== 'company_admin') {
    return res.status(403).json({ error: 'صلاحية غير كافية لتعيين مدير شركة' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const exists = db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail);
  if (exists) {
    return res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً' });
  }

  const id = newId('usr');
  db.prepare(
    `INSERT INTO users (id, email, name, avatar_url, phone, job_title, department, role, company_id, manager_id, status, password_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(
    id,
    cleanEmail,
    name.trim(),
    safeAvatar,
    phone ? String(phone).trim() : null,
    job_title ? String(job_title).trim() : null,
    department ? String(department).trim() : null,
    targetRole,
    targetCompanyId,
    manager_id ? String(manager_id) : null,
    hashPassword(password)
  );

  // If company_admin is assigned and company has no admin yet, link it
  if (targetRole === 'company_admin' && targetCompanyId) {
    db.prepare(`UPDATE companies SET admin_user_id = COALESCE(admin_user_id, ?) WHERE id = ?`).run(id, targetCompanyId);
  }

  res.status(201).json({ user: getUserById(id) });
});

app.patch('/api/users/:id', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const target = getUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'الموظف غير موجود' });

  // Protect super_admin from anyone except another super_admin (and prevent disabling self)
  if (target.role === 'super_admin' && actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'لا يمكن تعديل صلاحيات أو بيانات مالك التطبيق' });
  }
  if (actor.role !== 'super_admin' && target.company_id !== actor.company_id) {
    return res.status(403).json({ error: 'لا يمكنك تعديل موظف من شركة أخرى' });
  }

  const { name, phone, job_title, department, role, company_id, manager_id, status, password, avatar_url } = req.body || {};

  if (target.id === actor.id && status === 'disabled') {
    return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول' });
  }

  let nextRole = target.role;
  if (role) {
    if (role === 'super_admin' && actor.role !== 'super_admin') {
      return res.status(403).json({ error: 'فقط مالك التطبيق يمكنه منح صلاحية Super Admin' });
    }
    if (['super_admin', 'company_admin', 'project_manager', 'employee'].includes(role)) {
      nextRole = role;
    }
  }

  const nextCompany = actor.role === 'super_admin' && company_id !== undefined ? company_id || null : target.company_id;
  if (nextCompany && !db.prepare(`SELECT id FROM companies WHERE id = ?`).get(nextCompany)) {
    return res.status(404).json({ error: 'الشركة المحددة غير موجودة' });
  }
  const nextManagerId = manager_id !== undefined ? manager_id || null : target.manager_id;
  if (nextManagerId) {
    if (nextManagerId === target.id) {
      return res.status(400).json({ error: 'لا يمكن تعيين الموظف كمدير لنفسه' });
    }
    if (!validateUserInCompany(String(nextManagerId), nextCompany)) {
      return res.status(400).json({ error: 'المدير المسؤول المحدد لا ينتمي لنفس الشركة' });
    }
  }

  let nextAvatar = target.avatar_url;
  if (avatar_url !== undefined) {
    if (avatar_url && String(avatar_url).trim()) {
      const safe = sanitizeHttpUrl(avatar_url);
      if (!safe) {
        return res.status(400).json({ error: 'رابط الصورة الشخصية غير صالح (يجب أن يبدأ بـ http أو https)' });
      }
      nextAvatar = safe;
    } else {
      nextAvatar = null;
    }
  }

  const nextStatus = status === 'active' || status === 'disabled' ? status : target.status;

  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, job_title = ?, department = ?, role = ?, company_id = ?, manager_id = ?, status = ?, avatar_url = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name && String(name).trim() ? String(name).trim() : target.name,
    phone !== undefined ? (phone ? String(phone).trim() : null) : target.phone,
    job_title !== undefined ? (job_title ? String(job_title).trim() : null) : target.job_title,
    department !== undefined ? (department ? String(department).trim() : null) : target.department,
    nextRole,
    nextCompany,
    nextManagerId,
    nextStatus,
    nextAvatar,
    target.id
  );

  if (password && typeof password === 'string') {
    if (password.length < 8) {
      return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
    }
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(password), target.id);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(target.id);
  }

  if (nextStatus === 'disabled') {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(target.id);
  }

  res.json({ user: getUserById(target.id) });
});

app.delete('/api/users/:id', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const target = getUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'الموظف غير موجود' });
  if (target.role === 'super_admin') {
    return res.status(403).json({ error: 'لا يمكن حذف حساب مالك التطبيق' });
  }
  if (target.id === actor.id) {
    return res.status(400).json({ error: 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول' });
  }
  if (actor.role !== 'super_admin' && target.company_id !== actor.company_id) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  db.prepare(`DELETE FROM users WHERE id = ?`).run(target.id);
  res.json({ success: true });
});

// ==================== PROJECTS ROUTES ====================

function hydrateProjects(rows: Record<string, unknown>[]) {
  const membersStmt = db.prepare(
    `SELECT u.id, u.name, u.job_title, u.avatar_url
     FROM project_members pm
     JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = ?`
  );
  return rows.map((r) => {
    const members = membersStmt.all(String(r.id)) as { id: string; name: string; job_title: string | null; avatar_url: string | null }[];
    return {
      ...r,
      member_ids: members.map((m) => m.id),
      member_names: members,
    };
  });
}

app.get('/api/projects', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const companyFilter = req.query.companyId ? String(req.query.companyId) : null;

  const baseSelect = `
    SELECT p.*, c.name AS company_name, u.name AS manager_name,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'completed') AS completed_task_count
    FROM projects p
    JOIN companies c ON c.id = p.company_id
    LEFT JOIN users u ON u.id = p.manager_id
  `;

  let rows: Record<string, unknown>[] = [];
  if (user.role === 'super_admin') {
    rows = (companyFilter
      ? db.prepare(`${baseSelect} WHERE p.company_id = ? ORDER BY p.created_at DESC`).all(companyFilter)
      : db.prepare(`${baseSelect} ORDER BY p.created_at DESC`).all()) as Record<string, unknown>[];
  } else if (user.role === 'company_admin' && user.company_id) {
    rows = db.prepare(`${baseSelect} WHERE p.company_id = ? ORDER BY p.created_at DESC`).all(user.company_id) as Record<string, unknown>[];
  } else if (user.role === 'project_manager' && user.company_id) {
    rows = db
      .prepare(
        `SELECT DISTINCT sub.* FROM (${baseSelect}) sub
         LEFT JOIN project_members pm ON pm.project_id = sub.id
         WHERE sub.company_id = ? AND (sub.manager_id = ? OR pm.user_id = ?)
         ORDER BY sub.created_at DESC`
      )
      .all(user.company_id, user.id, user.id) as Record<string, unknown>[];
  } else if (user.company_id) {
    rows = db
      .prepare(
        `SELECT DISTINCT sub.* FROM (${baseSelect}) sub
         LEFT JOIN project_members pm ON pm.project_id = sub.id
         LEFT JOIN tasks t ON t.project_id = sub.id
         LEFT JOIN task_assignees ta ON ta.task_id = t.id
         WHERE sub.company_id = ? AND (pm.user_id = ? OR ta.user_id = ?)
         ORDER BY sub.created_at DESC`
      )
      .all(user.company_id, user.id, user.id) as Record<string, unknown>[];
  }

  res.json({ projects: hydrateProjects(rows) });
});

app.get('/api/projects/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const access = canAccessProject(user, req.params.id);
  if (!access.ok) return res.status(403).json({ error: 'لا تملك صلاحية عرض هذا المشروع أو المشروع غير موجود' });

  const row = db
    .prepare(
      `SELECT p.*, c.name AS company_name, u.name AS manager_name,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'completed') AS completed_task_count
       FROM projects p
       JOIN companies c ON c.id = p.company_id
       LEFT JOIN users u ON u.id = p.manager_id
       WHERE p.id = ?`
    )
    .get(req.params.id) as Record<string, unknown>;

  const [project] = hydrateProjects([row]);
  const updates = db
    .prepare(
      `SELECT pu.*, u.name AS user_name
       FROM project_updates pu
       LEFT JOIN users u ON u.id = pu.user_id
       WHERE pu.project_id = ?
       ORDER BY pu.created_at DESC`
    )
    .all(req.params.id);

  const tasks = db
    .prepare(
      `SELECT t.*, p.name AS project_name, c.name AS company_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN companies c ON c.id = t.company_id
       WHERE t.project_id = ? ORDER BY t.created_at DESC`
    )
    .all(req.params.id) as Record<string, unknown>[];

  const attachments = db
    .prepare(
      `SELECT a.id, a.entity_type, a.entity_id, a.file_name, a.mime_type, a.file_size, a.uploaded_by, u.name AS uploader_name, a.created_at
       FROM attachments a
       LEFT JOIN users u ON u.id = a.uploaded_by
       WHERE a.entity_type = 'project' AND a.entity_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(req.params.id);

  res.json({ project, updates, tasks: hydrateTasks(tasks), attachments });
});

app.post('/api/projects', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const { company_id, name, description, start_date, end_date, status, manager_id, progress, notes, member_ids } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'اسم المشروع مطلوب' });
  }
  const targetCompanyId = actor.role === 'super_admin' ? company_id : actor.company_id;
  if (!targetCompanyId) {
    return res.status(400).json({ error: 'يرجى تحديد الشركة التابع لها المشروع' });
  }

  const companyExists = db.prepare(`SELECT id FROM companies WHERE id = ?`).get(targetCompanyId);
  if (!companyExists) return res.status(404).json({ error: 'الشركة المحددة غير موجودة' });

  const finalManagerId = manager_id ? String(manager_id) : actor.role === 'project_manager' ? actor.id : null;
  if (finalManagerId && !validateUserInCompany(finalManagerId, targetCompanyId)) {
    return res.status(400).json({ error: 'مدير المشروع المحدد لا ينتمي لهذه الشركة' });
  }

  const validMembers = filterValidCompanyUserIds(targetCompanyId, member_ids);
  if (finalManagerId && !validMembers.includes(finalManagerId)) {
    validMembers.push(finalManagerId);
  }

  const id = newId('prj');
  const validStatuses = ['not_started', 'in_progress', 'paused', 'completed', 'cancelled'];
  const nextStatus = validStatuses.includes(status) ? status : 'not_started';
  const nextProgress = Math.max(0, Math.min(100, Number(progress || 0)));

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO projects (id, company_id, name, description, start_date, end_date, status, manager_id, progress, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      targetCompanyId,
      name.trim(),
      description ? String(description).trim() : null,
      start_date || null,
      end_date || null,
      nextStatus,
      finalManagerId,
      nextProgress,
      notes ? String(notes).trim() : null
    );

    const insMember = db.prepare(`INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)`);
    for (const uid of validMembers) {
      insMember.run(id, uid);
    }

    db.prepare(
      `INSERT INTO project_updates (id, project_id, user_id, summary, old_status, new_status, old_progress, new_progress)
       VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)`
    ).run(newId('upd'), id, actor.id, `تم إنشاء المشروع "${name.trim()}"`, nextStatus, nextProgress);
  });

  tx();
  res.status(201).json({ id });
});

app.patch('/api/projects/:id', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const access = canAccessProject(actor, req.params.id);
  if (!access.ok || !access.project) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذا المشروع' });
  }
  const existing = access.project;
  if (actor.role === 'project_manager' && existing.manager_id !== actor.id) {
    return res.status(403).json({ error: 'فقط مدير المشروع أو إدارة الشركة يمكنهم تعديل المشروع' });
  }

  const { name, description, start_date, end_date, status, manager_id, progress, notes, member_ids, update_summary } = req.body || {};
  const companyId = String(existing.company_id);
  const nextManagerId = manager_id !== undefined ? (manager_id ? String(manager_id) : null) : existing.manager_id;
  if (nextManagerId && !validateUserInCompany(String(nextManagerId), companyId)) {
    return res.status(400).json({ error: 'مدير المشروع المحدد لا ينتمي لهذه الشركة' });
  }

  const validStatuses = ['not_started', 'in_progress', 'paused', 'completed', 'cancelled'];
  const nextStatus = status && validStatuses.includes(status) ? status : String(existing.status);
  const nextProgress = progress !== undefined ? Math.max(0, Math.min(100, Number(progress))) : Number(existing.progress);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE projects
       SET name = ?, description = ?, start_date = ?, end_date = ?, status = ?, manager_id = ?, progress = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name && String(name).trim() ? String(name).trim() : String(existing.name),
      description !== undefined ? (description ? String(description).trim() : null) : existing.description,
      start_date !== undefined ? start_date || null : existing.start_date,
      end_date !== undefined ? end_date || null : existing.end_date,
      nextStatus,
      nextManagerId,
      nextProgress,
      notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
      req.params.id
    );

    if (Array.isArray(member_ids)) {
      const validMembers = filterValidCompanyUserIds(companyId, member_ids);
      db.prepare(`DELETE FROM project_members WHERE project_id = ?`).run(req.params.id);
      const ins = db.prepare(`INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)`);
      for (const uid of validMembers) {
        ins.run(req.params.id, uid);
      }
    }

    const summaryText =
      update_summary && String(update_summary).trim()
        ? String(update_summary).trim()
        : `تحديث المشروع: الحالة (${nextStatus}) · نسبة الإنجاز ${nextProgress}%`;

    db.prepare(
      `INSERT INTO project_updates (id, project_id, user_id, summary, old_status, new_status, old_progress, new_progress)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('upd'),
      req.params.id,
      actor.id,
      summaryText,
      String(existing.status),
      nextStatus,
      Number(existing.progress),
      nextProgress
    );
  });

  tx();
  res.json({ success: true });
});

app.delete('/api/projects/:id', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const project = db.prepare(`SELECT company_id FROM projects WHERE id = ?`).get(req.params.id) as { company_id: string } | undefined;
  if (!project) return res.status(404).json({ error: 'المشروع غير موجود' });
  if (actor.role !== 'super_admin' && project.company_id !== actor.company_id) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  const tx = db.transaction(() => {
    deleteEntityAttachments('project', req.params.id);
    const prjTasks = db.prepare(`SELECT id FROM tasks WHERE project_id = ?`).all(req.params.id) as { id: string }[];
    for (const t of prjTasks) deleteEntityAttachments('task', t.id);
    db.prepare(`DELETE FROM projects WHERE id = ?`).run(req.params.id);
  });
  tx();
  res.json({ success: true });
});

// ==================== TASKS ROUTES ====================

function hydrateTasks(rows: Record<string, unknown>[]) {
  const assignStmt = db.prepare(
    `SELECT u.id, u.name, u.avatar_url, u.job_title
     FROM task_assignees ta
     JOIN users u ON u.id = ta.user_id
     WHERE ta.task_id = ?`
  );
  return rows.map((r) => {
    const assignees = assignStmt.all(String(r.id)) as { id: string; name: string; avatar_url: string | null; job_title: string | null }[];
    return {
      ...r,
      assignee_ids: assignees.map((a) => a.id),
      assignees,
    };
  });
}

app.get('/api/tasks', requireAuth, (req: AuthedRequest, res: Response) => {
  runTaskDeadlineSweep();
  const user = req.user!;
  const projectFilter = req.query.projectId ? String(req.query.projectId) : null;
  const companyFilter = req.query.companyId ? String(req.query.companyId) : null;
  const assigneeFilter = req.query.assigneeId ? String(req.query.assigneeId) : null;

  const baseSelect = `
    SELECT t.*, p.name AS project_name, c.name AS company_name, cu.name AS creator_name
    FROM tasks t
    JOIN projects p ON p.id = t.project_id
    JOIN companies c ON c.id = t.company_id
    LEFT JOIN users cu ON cu.id = t.created_by
  `;

  let rows: Record<string, unknown>[] = [];
  if (user.role === 'super_admin') {
    rows = db.prepare(`${baseSelect} ORDER BY t.created_at DESC`).all() as Record<string, unknown>[];
  } else if (user.role === 'company_admin' && user.company_id) {
    rows = db.prepare(`${baseSelect} WHERE t.company_id = ? ORDER BY t.created_at DESC`).all(user.company_id) as Record<string, unknown>[];
  } else if (user.role === 'project_manager' && user.company_id) {
    rows = db
      .prepare(
        `SELECT DISTINCT sub.* FROM (${baseSelect}) sub
         JOIN projects pr ON pr.id = sub.project_id
         LEFT JOIN project_members pm ON pm.project_id = pr.id
         LEFT JOIN task_assignees ta ON ta.task_id = sub.id
         WHERE sub.company_id = ? AND (pr.manager_id = ? OR pm.user_id = ? OR ta.user_id = ?)
         ORDER BY sub.created_at DESC`
      )
      .all(user.company_id, user.id, user.id, user.id) as Record<string, unknown>[];
  } else if (user.company_id) {
    rows = db
      .prepare(
        `SELECT DISTINCT sub.* FROM (${baseSelect}) sub
         JOIN task_assignees ta ON ta.task_id = sub.id
         WHERE ta.user_id = ?
         ORDER BY sub.created_at DESC`
      )
      .all(user.id) as Record<string, unknown>[];
  }

  let hydrated = hydrateTasks(rows);
  if (projectFilter) hydrated = hydrated.filter((t: Record<string, unknown>) => t.project_id === projectFilter);
  if (companyFilter) hydrated = hydrated.filter((t: Record<string, unknown>) => t.company_id === companyFilter);
  if (assigneeFilter) hydrated = hydrated.filter((t: { assignee_ids: string[] }) => t.assignee_ids.includes(assigneeFilter));

  res.json({ tasks: hydrated });
});

app.get('/api/tasks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const access = canAccessTask(req.user!, req.params.id);
  if (!access.ok) return res.status(403).json({ error: 'لا تملك صلاحية عرض هذه المهمة' });

  const row = db
    .prepare(
      `SELECT t.*, p.name AS project_name, c.name AS company_name, cu.name AS creator_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN companies c ON c.id = t.company_id
       LEFT JOIN users cu ON cu.id = t.created_by
       WHERE t.id = ?`
    )
    .get(req.params.id) as Record<string, unknown>;
  const [task] = hydrateTasks([row]);
  const attachments = db
    .prepare(
      `SELECT a.id, a.entity_type, a.entity_id, a.file_name, a.mime_type, a.file_size, a.uploaded_by, u.name AS uploader_name, a.created_at
       FROM attachments a
       LEFT JOIN users u ON u.id = a.uploaded_by
       WHERE a.entity_type = 'task' AND a.entity_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(req.params.id);

  res.json({ task, attachments });
});

app.post('/api/tasks', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const { project_id, title, description, priority, status, progress, due_date, notes, assignee_ids } = req.body || {};

  if (!project_id || typeof project_id !== 'string') {
    return res.status(400).json({ error: 'يرجى تحديد المشروع المرتبط بالمهمة' });
  }
  if (!title || typeof title !== 'string' || title.trim().length < 2) {
    return res.status(400).json({ error: 'عنوان المهمة مطلوب' });
  }

  const projAccess = canAccessProject(actor, project_id);
  if (!projAccess.ok || !projAccess.project) {
    return res.status(403).json({ error: 'لا تملك صلاحية إضافة مهام لهذا المشروع' });
  }

  const companyId = String(projAccess.project.company_id);
  const validPriorities = ['low', 'medium', 'high', 'urgent'];
  const validStatuses = ['new', 'in_progress', 'review', 'completed', 'overdue'];
  const nextPriority = validPriorities.includes(priority) ? priority : 'medium';
  const nextStatus = validStatuses.includes(status) ? status : 'new';
  const nextProgress = nextStatus === 'completed' ? 100 : Math.max(0, Math.min(100, Number(progress || 0)));
  const taskId = newId('tsk');

  const assignees = filterValidCompanyUserIds(companyId, assignee_ids);
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO tasks (id, company_id, project_id, title, description, priority, status, progress, due_date, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      taskId,
      companyId,
      project_id,
      title.trim(),
      description ? String(description).trim() : null,
      nextPriority,
      nextStatus,
      nextProgress,
      due_date || null,
      notes ? String(notes).trim() : null,
      actor.id
    );

    const insAssign = db.prepare(`INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?, ?)`);
    for (const uid of assignees) {
      insAssign.run(taskId, uid);
      if (uid !== actor.id) {
        createNotification({
          userId: uid,
          title: 'مهمة جديدة مسندة إليك',
          message: `تم تعيين مهمة "${title.trim()}" لك ضمن مشروع ${String(projAccess.project!.name)}`,
          type: 'task_assigned',
          relatedType: 'task',
          relatedId: taskId,
        });
      }
    }

    db.prepare(
      `INSERT INTO project_updates (id, project_id, user_id, summary) VALUES (?, ?, ?, ?)`
    ).run(newId('upd'), project_id, actor.id, `إضافة مهمة جديدة: "${title.trim()}"`);
  });

  tx();
  res.status(201).json({ id: taskId });
});

app.patch('/api/tasks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const access = canAccessTask(actor, req.params.id);
  if (!access.ok || !access.task) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذه المهمة' });
  }

  const existing = access.task;
  const companyId = String(existing.company_id);
  const { title, description, priority, status, progress, due_date, notes, assignee_ids } = req.body || {};
  const validStatuses = ['new', 'in_progress', 'review', 'completed', 'overdue'];
  const validPriorities = ['low', 'medium', 'high', 'urgent'];

  const proj = db.prepare(`SELECT manager_id FROM projects WHERE id = ?`).get(existing.project_id) as { manager_id: string | null } | undefined;
  const isManagerOrAdmin =
    actor.role === 'super_admin' ||
    actor.role === 'company_admin' ||
    (actor.role === 'project_manager' && (proj?.manager_id === actor.id || existing.created_by === actor.id));

  const nextStatus = status && validStatuses.includes(status) ? status : String(existing.status);
  let nextProgress = progress !== undefined ? Math.max(0, Math.min(100, Number(progress))) : Number(existing.progress);
  if (nextStatus === 'completed') nextProgress = 100;

  const tx = db.transaction(() => {
    if (isManagerOrAdmin) {
      db.prepare(
        `UPDATE tasks
         SET title = ?, description = ?, priority = ?, status = ?, progress = ?, due_date = ?, notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        title && String(title).trim() ? String(title).trim() : String(existing.title),
        description !== undefined ? (description ? String(description).trim() : null) : existing.description,
        priority && validPriorities.includes(priority) ? priority : String(existing.priority),
        nextStatus,
        nextProgress,
        due_date !== undefined ? due_date || null : existing.due_date,
        notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
        req.params.id
      );

      if (Array.isArray(assignee_ids)) {
        const validAssignees = filterValidCompanyUserIds(companyId, assignee_ids);
        const oldAssignees = (db.prepare(`SELECT user_id FROM task_assignees WHERE task_id = ?`).all(req.params.id) as { user_id: string }[]).map((x) => x.user_id);
        db.prepare(`DELETE FROM task_assignees WHERE task_id = ?`).run(req.params.id);
        const ins = db.prepare(`INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?, ?)`);
        for (const uid of validAssignees) {
          ins.run(req.params.id, uid);
          if (!oldAssignees.includes(uid) && uid !== actor.id) {
            createNotification({
              userId: uid,
              title: 'تم إسناد مهمة لك',
              message: `أُسندت إليك المهمة "${title && String(title).trim() ? String(title).trim() : String(existing.title)}"`,
              type: 'task_assigned',
              relatedType: 'task',
              relatedId: req.params.id,
            });
          }
        }
      }
    } else {
      // Employee or non-managing PM assignee can update status, progress, and notes
      db.prepare(
        `UPDATE tasks SET status = ?, progress = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(
        nextStatus,
        nextProgress,
        notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
        req.params.id
      );
    }

    // Notify assignees/creator about task updates
    const notifyRows = db.prepare(`SELECT user_id FROM task_assignees WHERE task_id = ?`).all(req.params.id) as { user_id: string }[];
    const recipients = new Set<string>(notifyRows.map((r) => r.user_id));
    if (existing.created_by) recipients.add(String(existing.created_by));
    recipients.delete(actor.id);
    for (const uid of recipients) {
      createNotification({
        userId: uid,
        title: 'تحديث على مهمة',
        message: `قام ${actor.name} بتحديث المهمة "${String(existing.title)}" (${nextProgress}%)`,
        type: 'task_updated',
        relatedType: 'task',
        relatedId: req.params.id,
      });
    }
  });

  tx();
  res.json({ success: true });
});

app.delete('/api/tasks/:id', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const access = canAccessTask(req.user!, req.params.id);
  if (!access.ok || !access.task) return res.status(403).json({ error: 'صلاحية غير كافية' });
  const tx = db.transaction(() => {
    deleteEntityAttachments('task', req.params.id);
    db.prepare(`DELETE FROM tasks WHERE id = ?`).run(req.params.id);
  });
  tx();
  res.json({ success: true });
});

// ==================== ATTACHMENTS ROUTES (SAFE UPLOAD & DOWNLOAD) ====================

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
]);

app.post('/api/attachments', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const { entity_type, entity_id, file_name, mime_type, content_base64 } = req.body || {};

  if (!['project', 'task', 'client'].includes(entity_type) || !entity_id || typeof entity_id !== 'string') {
    return res.status(400).json({ error: 'بيانات المرفق غير مكتملة' });
  }

  if (entity_type === 'project' && !canAccessProject(user, entity_id).ok) {
    return res.status(403).json({ error: 'لا تملك صلاحية رفع ملف لهذا المشروع' });
  }
  if (entity_type === 'task' && !canAccessTask(user, entity_id).ok) {
    return res.status(403).json({ error: 'لا تملك صلاحية رفع ملف لهذه المهمة' });
  }
  if (entity_type === 'client' && !canAccessClient(user, entity_id).ok) {
    return res.status(403).json({ error: 'لا تملك صلاحية رفع ملف لهذا العميل' });
  }

  if (!file_name || typeof file_name !== 'string' || !content_base64 || typeof content_base64 !== 'string') {
    return res.status(400).json({ error: 'يرجى اختيار ملف صالح' });
  }

  const cleanMime = String(mime_type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
    return res.status(400).json({ error: 'نوع الملف غير مدعوم. الأنواع المسموحة: PDF, صور, Word, Excel, نصوص, ZIP.' });
  }

  const base64Body = content_base64.includes(',') ? content_base64.split(',')[1] : content_base64;
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'حجم الملف يجب ألا يتجاوز 5 ميجابايت' });
  }

  const safeBaseName = path.basename(file_name).replace(/[^\p{L}\p{N}._\- ]/gu, '_').slice(0, 120) || 'file';
  const storedName = `${crypto.randomUUID()}_${safeBaseName}`;
  const targetPath = path.resolve(UPLOAD_DIR, storedName);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    return res.status(400).json({ error: 'مسار الملف غير صالح' });
  }

  fs.writeFileSync(targetPath, buf);
  const attId = newId('att');
  db.prepare(
    `INSERT INTO attachments (id, entity_type, entity_id, file_name, stored_name, mime_type, file_size, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(attId, entity_type, entity_id, safeBaseName, storedName, cleanMime, buf.length, user.id);

  res.status(201).json({
    attachment: {
      id: attId,
      entity_type,
      entity_id,
      file_name: safeBaseName,
      mime_type: cleanMime,
      file_size: buf.length,
      uploaded_by: user.id,
      uploader_name: user.name,
      created_at: new Date().toISOString(),
    },
  });
});

app.get('/api/attachments/:id/download', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const att = db.prepare(`SELECT * FROM attachments WHERE id = ?`).get(req.params.id) as
    | { id: string; entity_type: string; entity_id: string; file_name: string; stored_name: string; mime_type: string }
    | undefined;
  if (!att) return res.status(404).json({ error: 'الملف غير موجود' });

  if (att.entity_type === 'project' && !canAccessProject(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  if (att.entity_type === 'task' && !canAccessTask(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  if (att.entity_type === 'client' && !canAccessClient(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }

  const resolvedPath = path.resolve(UPLOAD_DIR, att.stored_name);
  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'الملف غير متوفر على الخادم' });
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', att.mime_type);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(att.file_name)}`);
  fs.createReadStream(resolvedPath).pipe(res);
});

app.delete('/api/attachments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const att = db.prepare(`SELECT * FROM attachments WHERE id = ?`).get(req.params.id) as
    | { id: string; entity_type: string; entity_id: string; stored_name: string; uploaded_by: string | null }
    | undefined;
  if (!att) return res.status(404).json({ error: 'المرفق غير موجود' });

  if (att.entity_type === 'project' && !canAccessProject(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  if (att.entity_type === 'task' && !canAccessTask(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  if (att.entity_type === 'client' && !canAccessClient(user, att.entity_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }

  const isPrivileged = user.role === 'super_admin' || user.role === 'company_admin' || user.role === 'project_manager';
  if (!isPrivileged && att.uploaded_by !== user.id) {
    return res.status(403).json({ error: 'لا يمكنك حذف مرفق لم تقم برفعه' });
  }

  const resolvedPath = path.resolve(UPLOAD_DIR, att.stored_name);
  if (resolvedPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolvedPath)) {
    try {
      fs.unlinkSync(resolvedPath);
    } catch {
      // Ignore unlink failure
    }
  }
  db.prepare(`DELETE FROM attachments WHERE id = ?`).run(att.id);
  res.json({ success: true });
});

// ==================== CLIENTS & INTERACTIONS ROUTES ====================

app.get('/api/clients', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const baseSelect = `
    SELECT cl.*, c.name AS company_name_ref, p.name AS project_name
    FROM clients cl
    JOIN companies c ON c.id = cl.company_id
    LEFT JOIN projects p ON p.id = cl.project_id
  `;

  if (user.role === 'super_admin') {
    const rows = db.prepare(`${baseSelect} ORDER BY cl.created_at DESC`).all();
    return res.json({ clients: rows });
  }
  if (!user.company_id) return res.json({ clients: [] });
  if (user.role === 'company_admin') {
    const rows = db.prepare(`${baseSelect} WHERE cl.company_id = ? ORDER BY cl.created_at DESC`).all(user.company_id);
    return res.json({ clients: rows });
  }

  // Project managers and employees see general company clients or clients of projects they are involved in
  const rows = db
    .prepare(
      `SELECT DISTINCT sub.* FROM (${baseSelect}) sub
       LEFT JOIN projects pr ON pr.id = sub.project_id
       LEFT JOIN project_members pm ON pm.project_id = pr.id
       LEFT JOIN tasks t ON t.project_id = pr.id
       LEFT JOIN task_assignees ta ON ta.task_id = t.id
       WHERE sub.company_id = ? AND (sub.project_id IS NULL OR pr.manager_id = ? OR pm.user_id = ? OR ta.user_id = ?)
       ORDER BY sub.created_at DESC`
    )
    .all(user.company_id, user.id, user.id, user.id);
  res.json({ clients: rows });
});

app.get('/api/clients/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const access = canAccessClient(req.user!, req.params.id);
  if (!access.client) return res.status(404).json({ error: 'العميل غير موجود' });
  if (!access.ok) {
    return res.status(403).json({ error: 'لا تملك صلاحية عرض بيانات هذا العميل' });
  }

  const client = db
    .prepare(
      `SELECT cl.*, c.name AS company_name_ref, p.name AS project_name
       FROM clients cl
       JOIN companies c ON c.id = cl.company_id
       LEFT JOIN projects p ON p.id = cl.project_id
       WHERE cl.id = ?`
    )
    .get(req.params.id);

  const interactions = db
    .prepare(
      `SELECT ci.*, u.name AS user_name
       FROM client_interactions ci
       LEFT JOIN users u ON u.id = ci.user_id
       WHERE ci.client_id = ?
       ORDER BY ci.created_at DESC`
    )
    .all(req.params.id);

  res.json({ client, interactions });
});

app.post('/api/clients', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const { company_id, project_id, name, organization, email, phone, status, notes } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'اسم العميل مطلوب' });
  }
  const targetCompanyId = actor.role === 'super_admin' ? company_id : actor.company_id;
  if (!targetCompanyId) {
    return res.status(400).json({ error: 'يرجى تحديد الشركة المرتبطة بالعميل' });
  }
  if (!db.prepare(`SELECT id FROM companies WHERE id = ?`).get(targetCompanyId)) {
    return res.status(404).json({ error: 'الشركة المحددة غير موجودة' });
  }
  if (project_id) {
    const proj = db.prepare(`SELECT company_id FROM projects WHERE id = ?`).get(String(project_id)) as { company_id: string } | undefined;
    if (!proj || proj.company_id !== targetCompanyId) {
      return res.status(400).json({ error: 'المشروع المحدد غير صالح لهذه الشركة' });
    }
    if (actor.role === 'project_manager' && !canAccessProject(actor, String(project_id)).ok) {
      return res.status(403).json({ error: 'لا تملك صلاحية ربط العميل بهذا المشروع' });
    }
  }

  const validStatuses = ['lead', 'active', 'pending_issue', 'resolved', 'archived'];
  const nextStatus = validStatuses.includes(status) ? status : 'active';
  const id = newId('cln');

  db.prepare(
    `INSERT INTO clients (id, company_id, project_id, name, organization, email, phone, status, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    targetCompanyId,
    project_id || null,
    name.trim(),
    organization ? String(organization).trim() : null,
    email ? String(email).trim() : null,
    phone ? String(phone).trim() : null,
    nextStatus,
    notes ? String(notes).trim() : null,
    actor.id
  );

  res.status(201).json({ id });
});

app.patch('/api/clients/:id', requireAuth, requireRole(['super_admin', 'company_admin', 'project_manager']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const access = canAccessClient(actor, req.params.id);
  if (!access.client) return res.status(404).json({ error: 'العميل غير موجود' });
  if (!access.ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  const existing = access.client;

  const { project_id, name, organization, email, phone, status, notes } = req.body || {};
  if (project_id !== undefined && project_id) {
    const proj = db.prepare(`SELECT company_id FROM projects WHERE id = ?`).get(String(project_id)) as { company_id: string } | undefined;
    if (!proj || proj.company_id !== String(existing.company_id)) {
      return res.status(400).json({ error: 'المشروع المحدد غير صالح لهذه الشركة' });
    }
  }

  const validStatuses = ['lead', 'active', 'pending_issue', 'resolved', 'archived'];
  const nextStatus = status && validStatuses.includes(status) ? status : String(existing.status);

  db.prepare(
    `UPDATE clients
     SET project_id = ?, name = ?, organization = ?, email = ?, phone = ?, status = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    project_id !== undefined ? project_id || null : existing.project_id,
    name && String(name).trim() ? String(name).trim() : String(existing.name),
    organization !== undefined ? (organization ? String(organization).trim() : null) : existing.organization,
    email !== undefined ? (email ? String(email).trim() : null) : existing.email,
    phone !== undefined ? (phone ? String(phone).trim() : null) : existing.phone,
    nextStatus,
    notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
    req.params.id
  );

  res.json({ success: true });
});

app.post('/api/clients/:id/interactions', requireAuth, (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const access = canAccessClient(actor, req.params.id);
  if (!access.client) return res.status(404).json({ error: 'العميل غير موجود' });
  if (!access.ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  const client = access.client;

  const { interaction_type, subject, message, request_status } = req.body || {};
  if (!subject || typeof subject !== 'string' || !message || typeof message !== 'string') {
    return res.status(400).json({ error: 'عنوان ومحتوى التواصل مطلوبان' });
  }

  const validTypes = ['call', 'email', 'meeting', 'support_ticket', 'note'];
  const validReqStatuses = ['open', 'in_progress', 'resolved'];
  const nextType = validTypes.includes(interaction_type) ? interaction_type : 'note';
  const nextReqStatus = validReqStatuses.includes(request_status) ? request_status : 'open';

  const id = newId('int');
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO client_interactions (id, client_id, project_id, user_id, interaction_type, subject, message, request_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.params.id, client.project_id || null, actor.id, nextType, subject.trim(), message.trim(), nextReqStatus);

    const nextClientStatus = nextReqStatus === 'open' && nextType === 'support_ticket' ? 'pending_issue' : nextReqStatus === 'resolved' ? 'resolved' : String(client.status);
    db.prepare(`UPDATE clients SET last_contact_at = datetime('now'), status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextClientStatus,
      req.params.id
    );
  });

  tx();
  res.status(201).json({ id });
});

app.patch('/api/client-interactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const row = db
    .prepare(`SELECT id, client_id FROM client_interactions WHERE id = ?`)
    .get(req.params.id) as { id: string; client_id: string } | undefined;
  if (!row) return res.status(404).json({ error: 'السجل غير موجود' });
  if (!canAccessClient(actor, row.client_id).ok) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }

  const { request_status } = req.body || {};
  if (!['open', 'in_progress', 'resolved'].includes(request_status)) {
    return res.status(400).json({ error: 'حالة غير صالحة' });
  }
  db.prepare(`UPDATE client_interactions SET request_status = ? WHERE id = ?`).run(request_status, req.params.id);
  res.json({ success: true });
});

app.delete('/api/clients/:id', requireAuth, requireRole(['super_admin', 'company_admin']), (req: AuthedRequest, res: Response) => {
  const actor = req.user!;
  const existing = db.prepare(`SELECT company_id FROM clients WHERE id = ?`).get(req.params.id) as { company_id: string } | undefined;
  if (!existing) return res.status(404).json({ error: 'العميل غير موجود' });
  if (actor.role !== 'super_admin' && existing.company_id !== actor.company_id) {
    return res.status(403).json({ error: 'صلاحية غير كافية' });
  }
  const tx = db.transaction(() => {
    deleteEntityAttachments('client', req.params.id);
    db.prepare(`DELETE FROM clients WHERE id = ?`).run(req.params.id);
  });
  tx();
  res.json({ success: true });
});

// ==================== NOTIFICATIONS ROUTES ====================

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  runTaskDeadlineSweep();
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40`)
    .all(req.user!.id);
  const unreadCount = (db.prepare(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0`).get(req.user!.id) as { c: number }).c;
  res.json({ notifications: rows, unreadCount });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  res.json({ success: true });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
  res.json({ success: true });
});

// ==================== VITE / STATIC SERVER SETUP ====================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mahamti server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
