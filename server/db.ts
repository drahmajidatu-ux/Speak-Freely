import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  generateReferenceNumber,
  MESSAGE_CATEGORIES,
  type MessageCategory,
  type PublicationStatus,
  type ReplyStatus,
} from './validation.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'speak_freely.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS company_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    company_name TEXT NOT NULL,
    logo_data_url TEXT,
    updated_at TEXT NOT NULL
  );

  -- Employees table (strictly isolated from anonymous messages table)
  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active'
  );

  CREATE TABLE IF NOT EXISTS employee_sessions (
    token_hash TEXT PRIMARY KEY,
    employee_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
  );

  -- Administrators table
  CREATE TABLE IF NOT EXISTS administrators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'ADMINISTRATOR',
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    administrator_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (administrator_id) REFERENCES administrators(id) ON DELETE CASCADE
  );

  -- Anonymous Messages table: NEVER stores employee_id, username, email, or IP address
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference_number TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    category TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    reply_status TEXT NOT NULL DEFAULT 'Awaiting Response',
    publication_status TEXT NOT NULL DEFAULT 'Pending Review'
  );

  -- Administrator Replies table
  CREATE TABLE IF NOT EXISTS replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    replied_at TEXT NOT NULL,
    updated_at TEXT,
    administrator_id INTEGER,
    publication_status TEXT NOT NULL DEFAULT 'Published',
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
    FOREIGN KEY (administrator_id) REFERENCES administrators(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_reference ON messages(reference_number);
  CREATE INDEX IF NOT EXISTS idx_messages_publication ON messages(publication_status);
  CREATE INDEX IF NOT EXISTS idx_messages_category ON messages(category);
  CREATE INDEX IF NOT EXISTS idx_replies_message_id ON replies(message_id);
  CREATE INDEX IF NOT EXISTS idx_employees_username ON employees(username);
`);

// Safe idempotent migrations for databases created before role separation
function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  const exists = cols.some((col) => String(col['name']) === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

ensureColumn('administrators', 'status', `TEXT NOT NULL DEFAULT 'Active'`);
ensureColumn('replies', 'publication_status', `TEXT NOT NULL DEFAULT 'Published'`);

// Ensure default company settings row exists
const nowIso = new Date().toISOString();
db.prepare(`
  INSERT OR IGNORE INTO company_settings (id, company_name, logo_data_url, updated_at)
  VALUES (1, ?, NULL, ?)
`).run('Speak Freely', nowIso);

// Normalize legacy admin role string to strict enum 'ADMINISTRATOR'
db.prepare(`UPDATE administrators SET role = 'ADMINISTRATOR' WHERE role != 'ADMINISTRATOR'`).run();

// Password hashing via Node crypto scrypt with per-password random salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Seed initial sample threads once so the shared board illustrates how dialogue works
function seedInitialMessagesOnce(): void {
  const flag = db.prepare(`SELECT value FROM app_meta WHERE key = 'initial_seed_v1'`).get();
  if (flag) {
    return;
  }

  const countRow = db.prepare(`SELECT COUNT(*) as total FROM messages`).get() as { total: number } | undefined;
  if (countRow && Number(countRow.total) > 0) {
    db.prepare(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_v1', '1')`).run();
    return;
  }

  const insertMsg = db.prepare(`
    INSERT INTO messages (reference_number, subject, content, category, submitted_at, reply_status, publication_status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertReply = db.prepare(`
    INSERT INTO replies (message_id, content, replied_at, updated_at, administrator_id, publication_status)
    VALUES (?, ?, ?, NULL, NULL, 'Published')
  `);

  const daysAgo = (days: number): string => {
    const date = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    return date.toISOString();
  };

  db.exec('BEGIN');
  try {
    const m1 = insertMsg.run(
      'SF-2026-4K9R2M',
      'Clarifying our hybrid meeting norms across time zones',
      'Teams in later time zones are occasionally expected to join recurring planning meetings at 7:00 PM local time with very short notice. Could leadership establish clearer core overlap hours and encourage async written summaries when meetings fall outside them?',
      'Workplace concerns',
      daysAgo(14),
      'Resolved',
      'Published',
    );
    insertReply.run(
      Number(m1.lastInsertRowid),
      'Thank you for raising this directly. After reviewing the recurring calendars with department leads, we have set core live collaboration hours from 10:00 AM to 2:00 PM GMT and asked managers to record written recaps for any discussion outside that window. This policy takes effect next Monday.',
      daysAgo(11),
    );

    const m2 = insertMsg.run(
      'SF-2026-7W3N8P',
      'Proposal for quarterly engineering learning stipends',
      'Instead of ad-hoc training approvals that often take several weeks, would management consider giving each employee a transparent annual learning allowance for books, workshops, and certifications with fast manager sign-off?',
      'Suggestions',
      daysAgo(9),
      'Replied',
      'Published',
    );
    insertReply.run(
      Number(m2.lastInsertRowid),
      'This is a practical suggestion that removes unnecessary friction. Finance and People Operations are modeling a flat per-employee annual allowance so requests under that threshold can be approved within 48 hours. We expect to share the finalized framework at the next all-hands.',
      daysAgo(6),
    );

    const m3 = insertMsg.run(
      'SF-2026-2H6D5T',
      'How will product priorities shift after the Q2 customer survey?',
      'Several frontline teams noticed customers asking primarily for reliability improvements rather than brand-new modules. Are we adjusting the roadmap for the second half of the year accordingly?',
      'Questions for the boss',
      daysAgo(5),
      'Replied',
      'Published',
    );
    insertReply.run(
      Number(m3.lastInsertRowid),
      'Yes. We are dedicating 40% of Q3 delivery capacity specifically to performance, onboarding stability, and top customer-reported defects before kicking off the next major feature line. The updated roadmap brief will be circulated next week.',
      daysAgo(3),
    );

    insertMsg.run(
      'SF-2026-9C5V4L',
      'Thank you to the facilities team during the renovation',
      'Moving floors during the office upgrade could have been disruptive, yet the facilities coordinators kept signage clear, noise windows predictable, and quiet rooms available every morning. It made a real difference.',
      'Appreciation',
      daysAgo(2),
      'Awaiting Response',
      'Published',
    );

    db.prepare(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_v1', '1')`).run();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    console.error('Failed to seed initial messages:', error);
  }
}

seedInitialMessagesOnce();

const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 hours

// ---------- Employee Accounts & Sessions ----------

export interface EmployeeRecord {
  id: number;
  username: string;
  role: 'EMPLOYEE';
  status: string;
  createdAt: string;
}

export function createEmployee(
  username: string,
  password: string,
): { ok: true; employee: EmployeeRecord } | { ok: false; error: string } {
  const normalized = username.trim().toLowerCase();
  const existing = db.prepare(`SELECT id FROM employees WHERE username = ?`).get(normalized);
  if (existing) {
    return { ok: false, error: 'That username is already registered. Please choose another or sign in.' };
  }
  const passwordHash = hashPassword(password);
  const createdAt = new Date().toISOString();
  try {
    const result = db.prepare(`
      INSERT INTO employees (username, password_hash, created_at, status)
      VALUES (?, ?, ?, 'Active')
    `).run(normalized, passwordHash, createdAt);
    return {
      ok: true,
      employee: {
        id: Number(result.lastInsertRowid),
        username: normalized,
        role: 'EMPLOYEE',
        status: 'Active',
        createdAt,
      },
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('UNIQUE')) {
      return { ok: false, error: 'That username is already registered. Please choose another or sign in.' };
    }
    throw error;
  }
}

export function authenticateEmployee(username: string, password: string): EmployeeRecord | null {
  const normalized = username.trim().toLowerCase();
  const row = db
    .prepare(`SELECT id, username, password_hash, created_at, status FROM employees WHERE username = ?`)
    .get(normalized) as
    | { id: number; username: string; password_hash: string; created_at: string; status: string }
    | undefined;

  if (!row) return null;
  if (String(row.status) !== 'Active') return null;
  if (!verifyPassword(password, String(row.password_hash))) return null;

  return {
    id: Number(row.id),
    username: String(row.username),
    role: 'EMPLOYEE',
    status: String(row.status),
    createdAt: String(row.created_at),
  };
}

export function createEmployeeSession(employeeId: number): { token: string; expiresAt: number } {
  db.prepare(`DELETE FROM employee_sessions WHERE expires_at <= ?`).run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_DURATION_MS;
  db.prepare(`
    INSERT INTO employee_sessions (token_hash, employee_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, employeeId, expiresAt, new Date(now).toISOString());
  return { token, expiresAt };
}

export function verifyEmployeeSession(token: string): EmployeeRecord | null {
  if (!token || token.length < 32) return null;
  const tokenHash = hashSessionToken(token);
  const row = db.prepare(`
    SELECT e.id, e.username, e.status, e.created_at, s.expires_at
    FROM employee_sessions s
    INNER JOIN employees e ON e.id = s.employee_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as
    | { id: number; username: string; status: string; created_at: string; expires_at: number }
    | undefined;

  if (!row) return null;
  if (Date.now() >= Number(row.expires_at) || String(row.status) !== 'Active') {
    db.prepare(`DELETE FROM employee_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return {
    id: Number(row.id),
    username: String(row.username),
    role: 'EMPLOYEE',
    status: String(row.status),
    createdAt: String(row.created_at),
  };
}

export function deleteEmployeeSession(token: string): void {
  if (!token) return;
  db.prepare(`DELETE FROM employee_sessions WHERE token_hash = ?`).run(hashSessionToken(token));
}

// ---------- Administrator Accounts & Sessions ----------

export interface AdminRecord {
  id: number;
  username: string;
  role: 'ADMINISTRATOR';
  status: string;
}

export function getEnvAdminConfig(): { username: string; password: string } | null {
  const password = process.env['ADMIN_PASSWORD'] ?? '';
  if (!password || password.trim().length < 8) {
    return null;
  }
  const username = (process.env['ADMIN_USERNAME'] ?? 'boss').trim().toLowerCase() || 'boss';
  return { username, password };
}

export function getAdminCount(): number {
  const row = db.prepare(`SELECT COUNT(*) as total FROM administrators`).get() as { total: number } | undefined;
  return Number(row?.total ?? 0);
}

export function isInitialAdminSetupAllowed(): boolean {
  if (getEnvAdminConfig()) {
    return false;
  }
  return getAdminCount() === 0;
}

export function createInitialAdministrator(username: string, password: string): AdminRecord {
  const normalized = username.trim().toLowerCase();
  const passwordHash = hashPassword(password);
  const createdAt = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO administrators (username, password_hash, role, status, created_at)
    VALUES (?, ?, 'ADMINISTRATOR', 'Active', ?)
  `).run(normalized, passwordHash, createdAt);
  return {
    id: Number(result.lastInsertRowid),
    username: normalized,
    role: 'ADMINISTRATOR',
    status: 'Active',
  };
}

export function authenticateAdministrator(username: string, password: string): AdminRecord | null {
  const normalized = username.trim().toLowerCase();
  const envCfg = getEnvAdminConfig();

  if (envCfg && normalized === envCfg.username) {
    const providedBuf = Buffer.from(password, 'utf8');
    const expectedBuf = Buffer.from(envCfg.password, 'utf8');
    const isMatch =
      providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);
    if (!isMatch) {
      return null;
    }
    const existing = db
      .prepare(`SELECT id, username, role, status FROM administrators WHERE username = ?`)
      .get(normalized) as
      | { id: number; username: string; role: string; status: string }
      | undefined;
    if (existing) {
      if (String(existing.status) !== 'Active') return null;
      return {
        id: Number(existing.id),
        username: String(existing.username),
        role: 'ADMINISTRATOR',
        status: String(existing.status),
      };
    }
    return createInitialAdministrator(envCfg.username, envCfg.password);
  }

  const row = db
    .prepare(`SELECT id, username, password_hash, role, status FROM administrators WHERE username = ?`)
    .get(normalized) as
    | { id: number; username: string; password_hash: string; role: string; status: string }
    | undefined;

  if (!row) return null;
  if (String(row.status) !== 'Active') return null;
  if (!verifyPassword(password, String(row.password_hash))) return null;

  return {
    id: Number(row.id),
    username: String(row.username),
    role: 'ADMINISTRATOR',
    status: String(row.status),
  };
}

export function createAdminSession(adminId: number): { token: string; expiresAt: number } {
  db.prepare(`DELETE FROM admin_sessions WHERE expires_at <= ?`).run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_DURATION_MS;
  db.prepare(`
    INSERT INTO admin_sessions (token_hash, administrator_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, adminId, expiresAt, new Date(now).toISOString());
  return { token, expiresAt };
}

export function verifyAdminSession(token: string): AdminRecord | null {
  if (!token || token.length < 32) return null;
  const tokenHash = hashSessionToken(token);
  const row = db.prepare(`
    SELECT a.id, a.username, a.role, a.status, s.expires_at
    FROM admin_sessions s
    INNER JOIN administrators a ON a.id = s.administrator_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as
    | { id: number; username: string; role: string; status: string; expires_at: number }
    | undefined;

  if (!row) return null;
  if (Date.now() >= Number(row.expires_at) || String(row.status) !== 'Active') {
    db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return {
    id: Number(row.id),
    username: String(row.username),
    role: 'ADMINISTRATOR',
    status: String(row.status),
  };
}

export function deleteAdminSession(token: string): void {
  if (!token) return;
  db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(hashSessionToken(token));
}

// ---------- Anonymous Messages & Replies ----------

export interface ReplyDTO {
  id: number;
  messageId: number;
  content: string;
  repliedAt: string;
  updatedAt: string | null;
  publicationStatus: PublicationStatus;
}

export interface MessageDTO {
  id: number;
  referenceNumber: string;
  subject: string;
  content: string;
  category: MessageCategory;
  submittedAt: string;
  replyStatus: ReplyStatus;
  publicationStatus: PublicationStatus;
  replies: ReplyDTO[];
}

function mapReplyRow(row: Record<string, unknown>): ReplyDTO {
  return {
    id: Number(row['id']),
    messageId: Number(row['message_id']),
    content: String(row['content']),
    repliedAt: String(row['replied_at']),
    updatedAt: row['updated_at'] ? String(row['updated_at']) : null,
    publicationStatus: String(row['publication_status'] ?? 'Published') as PublicationStatus,
  };
}

function attachReplies(rows: Record<string, unknown>[], onlyPublishedReplies = false): MessageDTO[] {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => Number(row['id']));
  const placeholders = ids.map(() => '?').join(', ');
  const pubClause = onlyPublishedReplies ? `AND publication_status = 'Published'` : '';
  const replyRows = db
    .prepare(
      `SELECT id, message_id, content, replied_at, updated_at, publication_status
       FROM replies
       WHERE message_id IN (${placeholders}) ${pubClause}
       ORDER BY replied_at ASC, id ASC`,
    )
    .all(...ids);

  const byMessageId = new Map<number, ReplyDTO[]>();
  for (const r of replyRows) {
    const dto = mapReplyRow(r);
    const list = byMessageId.get(dto.messageId) ?? [];
    list.push(dto);
    byMessageId.set(dto.messageId, list);
  }

  return rows.map((row) => {
    const id = Number(row['id']);
    return {
      id,
      referenceNumber: String(row['reference_number']),
      subject: String(row['subject'] ?? ''),
      content: String(row['content']),
      category: String(row['category']) as MessageCategory,
      submittedAt: String(row['submitted_at']),
      replyStatus: String(row['reply_status']) as ReplyStatus,
      publicationStatus: String(row['publication_status']) as PublicationStatus,
      replies: byMessageId.get(id) ?? [],
    };
  });
}

// Intentionally accepts NO employeeId, username, email, or IP information
export function createAnonymousMessage(input: {
  subject: string;
  content: string;
  category: MessageCategory;
}): { referenceNumber: string; submittedAt: string; category: MessageCategory; replyStatus: ReplyStatus } {
  const submittedAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO messages (reference_number, subject, content, category, submitted_at, reply_status, publication_status)
    VALUES (?, ?, ?, ?, ?, 'Awaiting Response', 'Pending Review')
  `);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const referenceNumber = generateReferenceNumber();
    try {
      stmt.run(referenceNumber, input.subject, input.content, input.category, submittedAt);
      return {
        referenceNumber,
        submittedAt,
        category: input.category,
        replyStatus: 'Awaiting Response',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('UNIQUE')) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Could not generate a unique reference number.');
}

export function getPublishedMessages(filters: {
  category?: string;
  search?: string;
  sort?: string;
}): MessageDTO[] {
  const where: string[] = [`publication_status = 'Published'`];
  const params: unknown[] = [];

  if (filters.category && filters.category !== 'All') {
    where.push(`category = ?`);
    params.push(filters.category);
  }

  if (filters.search) {
    const like = `%${filters.search}%`;
    where.push(`(reference_number LIKE ? OR subject LIKE ? OR content LIKE ?)`);
    params.push(like, like, like);
  }

  const order = filters.sort === 'oldest' ? 'ASC' : 'DESC';
  const rows = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE ${where.join(' AND ')}
       ORDER BY submitted_at ${order}, id ${order}`,
    )
    .all(...params);

  return attachReplies(rows, true);
}

export function getMessageByReference(referenceNumber: string): MessageDTO | null {
  const normalized = referenceNumber.trim().toUpperCase();
  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE reference_number = ?`,
    )
    .get(normalized);
  if (!row) return null;
  return attachReplies([row], true)[0] ?? null;
}

export function getPublishedMessageById(id: number): MessageDTO | null {
  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ? AND publication_status = 'Published'`,
    )
    .get(id);
  if (!row) return null;
  return attachReplies([row], true)[0] ?? null;
}

export function getAllMessagesForAdmin(filters: {
  category?: string;
  status?: string;
  search?: string;
  sort?: string;
}): MessageDTO[] {
  const where: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (filters.category && filters.category !== 'All') {
    where.push(`category = ?`);
    params.push(filters.category);
  }

  if (filters.status && filters.status !== 'All') {
    where.push(`reply_status = ?`);
    params.push(filters.status);
  }

  if (filters.search) {
    const like = `%${filters.search}%`;
    where.push(`(reference_number LIKE ? OR subject LIKE ? OR content LIKE ?)`);
    params.push(like, like, like);
  }

  const order = filters.sort === 'oldest' ? 'ASC' : 'DESC';
  const rows = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE ${where.join(' AND ')}
       ORDER BY submitted_at ${order}, id ${order}`,
    )
    .all(...params);

  return attachReplies(rows, false);
}

export function addReplyAndPublish(
  messageId: number,
  content: string,
  administratorId: number,
): MessageDTO | null {
  const existing = db.prepare(`SELECT id, reply_status FROM messages WHERE id = ?`).get(messageId) as
    | { id: number; reply_status: string }
    | undefined;
  if (!existing) return null;

  const repliedAt = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO replies (message_id, content, replied_at, updated_at, administrator_id, publication_status)
      VALUES (?, ?, ?, NULL, ?, 'Published')
    `).run(messageId, content, repliedAt, administratorId);

    const nextStatus: ReplyStatus =
      existing.reply_status === 'Resolved' ? 'Resolved' : 'Replied';
    db.prepare(`
      UPDATE messages
      SET reply_status = ?, publication_status = 'Published'
      WHERE id = ?
    `).run(nextStatus, messageId);

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const updated = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ?`,
    )
    .get(messageId);
  return updated ? attachReplies([updated], false)[0] ?? null : null;
}

export function updateReply(replyId: number, content: string): MessageDTO | null {
  const existing = db.prepare(`SELECT message_id FROM replies WHERE id = ?`).get(replyId) as
    | { message_id: number }
    | undefined;
  if (!existing) return null;

  db.prepare(`UPDATE replies SET content = ?, updated_at = ? WHERE id = ?`).run(
    content,
    new Date().toISOString(),
    replyId,
  );

  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ?`,
    )
    .get(Number(existing.message_id));
  return row ? attachReplies([row], false)[0] ?? null : null;
}

export function deleteReply(replyId: number): MessageDTO | null {
  const existing = db.prepare(`SELECT message_id FROM replies WHERE id = ?`).get(replyId) as
    | { message_id: number }
    | undefined;
  if (!existing) return null;

  const messageId = Number(existing.message_id);
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM replies WHERE id = ?`).run(replyId);
    const remaining = db
      .prepare(`SELECT COUNT(*) as total FROM replies WHERE message_id = ?`)
      .get(messageId) as { total: number } | undefined;
    if (Number(remaining?.total ?? 0) === 0) {
      db.prepare(`
        UPDATE messages
        SET reply_status = 'Awaiting Response'
        WHERE id = ? AND reply_status = 'Replied'
      `).run(messageId);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ?`,
    )
    .get(messageId);
  return row ? attachReplies([row], false)[0] ?? null : null;
}

export function updateMessageStatus(messageId: number, replyStatus: ReplyStatus): MessageDTO | null {
  const result = db.prepare(`UPDATE messages SET reply_status = ? WHERE id = ?`).run(replyStatus, messageId);
  if (result.changes === 0) return null;
  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ?`,
    )
    .get(messageId);
  return row ? attachReplies([row], false)[0] ?? null : null;
}

export function updateMessagePublication(
  messageId: number,
  publicationStatus: PublicationStatus,
): MessageDTO | null {
  const result = db
    .prepare(`UPDATE messages SET publication_status = ? WHERE id = ?`)
    .run(publicationStatus, messageId);
  if (result.changes === 0) return null;
  const row = db
    .prepare(
      `SELECT id, reference_number, subject, content, category, submitted_at, reply_status, publication_status
       FROM messages
       WHERE id = ?`,
    )
    .get(messageId);
  return row ? attachReplies([row], false)[0] ?? null : null;
}

export function deleteMessage(messageId: number): boolean {
  const result = db.prepare(`DELETE FROM messages WHERE id = ?`).run(messageId);
  return result.changes > 0;
}

export function getDashboardStats() {
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN reply_status = 'Awaiting Response' THEN 1 ELSE 0 END) as awaiting,
        SUM(CASE WHEN reply_status = 'Replied' THEN 1 ELSE 0 END) as replied,
        SUM(CASE WHEN reply_status = 'Resolved' THEN 1 ELSE 0 END) as resolved,
        SUM(CASE WHEN publication_status = 'Published' THEN 1 ELSE 0 END) as published
       FROM messages`,
    )
    .get() as Record<string, unknown> | undefined;

  const employeeCountRow = db
    .prepare(`SELECT COUNT(*) as total FROM employees WHERE status = 'Active'`)
    .get() as { total: number } | undefined;

  const categoryRows = db
    .prepare(`SELECT category, COUNT(*) as count FROM messages GROUP BY category`)
    .all();

  const countsMap = new Map<string, number>();
  for (const row of categoryRows) {
    countsMap.set(String(row['category']), Number(row['count']));
  }

  const byCategory = MESSAGE_CATEGORIES.map((category) => ({
    category,
    count: countsMap.get(category) ?? 0,
  }));

  return {
    total: Number(totals?.['total'] ?? 0),
    awaiting: Number(totals?.['awaiting'] ?? 0),
    replied: Number(totals?.['replied'] ?? 0),
    resolved: Number(totals?.['resolved'] ?? 0),
    published: Number(totals?.['published'] ?? 0),
    activeEmployees: Number(employeeCountRow?.total ?? 0),
    byCategory,
  };
}

export function getCompanySettings(): { companyName: string; logoUrl: string | null; updatedAt: string } {
  const row = db
    .prepare(`SELECT company_name, logo_data_url, updated_at FROM company_settings WHERE id = 1`)
    .get() as { company_name: string; logo_data_url: string | null; updated_at: string } | undefined;

  return {
    companyName: row?.company_name ?? 'Speak Freely',
    logoUrl: row?.logo_data_url ?? null,
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

export function updateCompanySettings(companyName: string, logoUrl: string | null) {
  const updatedAt = new Date().toISOString();
  db.prepare(`
    UPDATE company_settings
    SET company_name = ?, logo_data_url = ?, updated_at = ?
    WHERE id = 1
  `).run(companyName, logoUrl, updatedAt);
  return { companyName, logoUrl, updatedAt };
}

export function updateAdminPassword(adminId: number, currentPassword: string, newPassword: string): boolean {
  const row = db.prepare(`SELECT password_hash FROM administrators WHERE id = ?`).get(adminId) as
    | { password_hash: string }
    | undefined;
  if (!row) return false;
  if (!verifyPassword(currentPassword, String(row.password_hash))) {
    return false;
  }
  const newHash = hashPassword(newPassword);
  db.prepare(`UPDATE administrators SET password_hash = ? WHERE id = ?`).run(newHash, adminId);
  return true;
}
