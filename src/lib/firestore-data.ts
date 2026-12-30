import type { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  MESSAGE_CATEGORIES,
  MESSAGE_DEPARTMENTS,
  MESSAGE_PRIORITIES,
  type AdminAccountStatus,
  type AdminInvite,
  type AdminRecord,
  type AdminRoleType,
  type AdminUser,
  type CompanySettings,
  type DashboardStats,
  type FeedbackMessage,
  type FollowUpItem,
  type MessageCategory,
  type MessageDepartment,
  type MessagePriority,
  type MessageStatusSummary,
  type MessageTrackingResult,
  type PublicationStatus,
  type ReplyItem,
  type ReplyStatus,
  type ReplyVisibility,
} from '../types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

// Synchronised verbatim with firebase-blueprint.json & firestore.rules
export const PRIMARY_BOOTSTRAPPED_ADMINS = [
  'drahmajidatu@gmail.com',
  'collinsdrah37@gmail.com',
] as const;

export const DEPARTMENT_OPTIONS = [
  'Human Resources',
  'Finance',
  'Operations',
  'Production',
  'Sales and Marketing',
  'Management',
] as const;

export const ADMIN_ROLE_LABELS: Record<AdminRoleType, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMINISTRATOR: 'Super Admin',
  DEPARTMENT_ADMIN: 'Department Admin',
  MANAGEMENT_VIEWER: 'Management Viewer',
};

export function isPrimaryBootstrappedAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (PRIMARY_BOOTSTRAPPED_ADMINS as readonly string[]).includes(normalized);
}

export function isSuperAdminRole(role: AdminRoleType | string | null | undefined): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMINISTRATOR';
}

export function isMessageAdminRole(role: AdminRoleType | string | null | undefined): boolean {
  return isSuperAdminRole(role) || role === 'DEPARTMENT_ADMIN';
}

export function getAdminRoleLabel(role: AdminRoleType): string {
  return ADMIN_ROLE_LABELS[role] ?? 'Administrator';
}

function normalizeAdminRole(value: unknown): AdminRoleType {
  if (
    value === 'SUPER_ADMIN' ||
    value === 'ADMINISTRATOR' ||
    value === 'DEPARTMENT_ADMIN' ||
    value === 'MANAGEMENT_VIEWER'
  ) {
    return value;
  }
  return 'MANAGEMENT_VIEWER';
}

function normalizeAdminStatus(value: unknown): AdminAccountStatus {
  return value === 'Suspended' ? 'Suspended' : 'Active';
}

function normalizeDepartments(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim())
    .slice(0, 10);
}

export const REFERENCE_PATTERN = /^SF-[0-9]{4}-[A-Z0-9]{6}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_LOGO_DATA_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

const COMPANY_NAME_MIN = 2;
const COMPANY_NAME_MAX = 80;
const LOGO_URL_MAX = 450000;
const SUBJECT_MAX = 160;
const CONTENT_MIN = 10;
const CONTENT_MAX = 4000;
const REPLY_MIN = 2;
const REPLY_MAX = 4000;

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const dt = value.toDate() as Date;
    return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function toOptionalIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return toIsoString(value);
}

function isValidCategoryValue(value: unknown): value is MessageCategory {
  return (
    typeof value === 'string' &&
    (MESSAGE_CATEGORIES as readonly string[]).includes(value)
  );
}

function isValidLogoUrl(url: string): boolean {
  if (url.length === 0) return true;
  if (url.length > LOGO_URL_MAX) return false;
  if (SAFE_LOGO_DATA_PATTERN.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (typeof parsed?.error === 'string') {
        const lower = parsed.error.toLowerCase();
        if (lower.includes('quota exceeded')) {
          return 'Daily free-tier database quota exceeded. It resets at midnight Pacific time.';
        }
        if (lower.includes('insufficient permissions')) {
          return 'You do not have permission to perform this action.';
        }
        return parsed.error;
      }
    } catch {
      // Plain error message
    }
    return err.message || fallback;
  }
  return fallback;
}

function mapReplyDoc(id: string, messageId: string, data: DocumentData): ReplyItem {
  const isPrivate = data.visibility === 'Private' || data.publicationStatus === 'Hidden';
  return {
    id,
    messageId,
    content: typeof data.content === 'string' ? data.content : '',
    repliedAt: toIsoString(data.repliedAt),
    updatedAt: toOptionalIsoString(data.updatedAt),
    publicationStatus: isPrivate ? 'Hidden' : 'Published',
    visibility: isPrivate ? 'Private' : 'Public',
    adminUid: typeof data.adminUid === 'string' ? data.adminUid : undefined,
  };
}

function mapPrivateReplyDoc(id: string, messageId: string, data: DocumentData): ReplyItem {
  return {
    id,
    messageId,
    content: typeof data.content === 'string' ? data.content : '',
    repliedAt: toIsoString(data.repliedAt),
    updatedAt: toOptionalIsoString(data.updatedAt),
    publicationStatus: 'Hidden',
    visibility: 'Private',
    adminUid: typeof data.adminUid === 'string' ? data.adminUid : undefined,
  };
}

function sortRepliesChronologically(replies: ReplyItem[]): ReplyItem[] {
  return [...replies].sort(
    (a, b) => new Date(a.repliedAt).getTime() - new Date(b.repliedAt).getTime(),
  );
}

function mapMessageDoc(
  id: string,
  data: DocumentData,
  replies: ReplyItem[] = [],
): FeedbackMessage {
  const category = isValidCategoryValue(data.category) ? data.category : 'General feedback';
  const replyStatus: ReplyStatus =
    data.replyStatus === 'Replied' || data.replyStatus === 'Resolved'
      ? data.replyStatus
      : 'Awaiting Response';
  const publicationStatus: PublicationStatus =
    data.publicationStatus === 'Published' || data.publicationStatus === 'Hidden'
      ? data.publicationStatus
      : 'Pending Review';

  return {
    id,
    referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : id,
    subject: typeof data.subject === 'string' ? data.subject : '',
    content: typeof data.content === 'string' ? data.content : '',
    category,
    submittedAt: toIsoString(data.submittedAt),
    replyStatus,
    publicationStatus,
    replyCount: typeof data.replyCount === 'number' ? data.replyCount : replies.length,
    latestReplyAt: toOptionalIsoString(data.latestReplyAt),
    receiptHash: typeof data.receiptHash === 'string' && /^[a-f0-9]{64}$/.test(data.receiptHash)
      ? data.receiptHash
      : null,
    department: normalizeMessageDepartment(data.department),
    priority: normalizeMessagePriority(data.priority),
    replies: sortRepliesChronologically(replies),
  };
}

const PRIORITY_RANK: Record<MessagePriority, number> = {
  Urgent: 4,
  High: 3,
  Normal: 2,
  Low: 1,
};

function normalizeMessageDepartment(value: unknown): MessageDepartment {
  if (typeof value === 'string' && (MESSAGE_DEPARTMENTS as readonly string[]).includes(value)) {
    return value as MessageDepartment;
  }
  return 'Unassigned';
}

function normalizeMessagePriority(value: unknown): MessagePriority {
  if (typeof value === 'string' && (MESSAGE_PRIORITIES as readonly string[]).includes(value)) {
    return value as MessagePriority;
  }
  return 'Normal';
}

function mapFollowUpDoc(id: string, data: DocumentData): FollowUpItem {
  return {
    id,
    referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : '',
    content: typeof data.content === 'string' ? data.content : '',
    sentAt: toIsoString(data.sentAt),
    sender: 'Employee',
  };
}

function sortFollowUpsChronologically(items: FollowUpItem[]): FollowUpItem[] {
  return [...items].sort(
    (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
  );
}

export function filterAndSortMessages(
  items: FeedbackMessage[],
  options: {
    category?: string;
    status?: string;
    department?: string;
    priority?: string;
    search?: string;
    sort?: 'newest' | 'oldest' | 'priority';
  },
): FeedbackMessage[] {
  const cat = options.category?.trim() ?? 'All';
  const status = options.status?.trim() ?? 'All';
  const dept = options.department?.trim() ?? 'All';
  const priority = options.priority?.trim() ?? 'All';
  const term = options.search?.trim().toLowerCase() ?? '';
  const sortOrder = options.sort ?? 'newest';

  return items
    .filter((item) => {
      if (cat !== 'All' && item.category !== cat) return false;
      if (dept !== 'All' && item.department !== dept) return false;
      if (priority !== 'All' && item.priority !== priority) return false;
      if (status === 'Has Follow-Up') {
        if (!item.followUps || item.followUps.length === 0) return false;
      } else if (status !== 'All' && item.replyStatus !== status) {
        return false;
      }
      if (term) {
        const followUpText = (item.followUps ?? []).map((f) => f.content).join(' ');
        const hay = `${item.referenceNumber} ${item.subject} ${item.content} ${item.category} ${item.department} ${item.priority} ${item.replies.map((r) => r.content).join(' ')} ${followUpText}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortOrder === 'priority') {
        const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (pDiff !== 0) return pDiff;
      }
      const diff = new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
      return sortOrder === 'oldest' ? diff : -diff;
    });
}

export function computeDashboardStats(items: FeedbackMessage[]): DashboardStats {
  const counts = new Map<MessageCategory, number>();
  for (const cat of MESSAGE_CATEGORIES) {
    counts.set(cat, 0);
  }
  const deptCounts = new Map<MessageDepartment, number>();
  for (const dept of MESSAGE_DEPARTMENTS) {
    deptCounts.set(dept, 0);
  }

  let awaiting = 0;
  let replied = 0;
  let resolved = 0;
  let published = 0;
  let urgent = 0;
  let high = 0;
  let unassigned = 0;

  for (const msg of items) {
    if (msg.replyStatus === 'Awaiting Response') awaiting += 1;
    else if (msg.replyStatus === 'Replied') replied += 1;
    else if (msg.replyStatus === 'Resolved') resolved += 1;

    if (msg.publicationStatus === 'Published') published += 1;
    if (msg.priority === 'Urgent') urgent += 1;
    else if (msg.priority === 'High') high += 1;
    if (msg.department === 'Unassigned') unassigned += 1;

    counts.set(msg.category, (counts.get(msg.category) ?? 0) + 1);
    deptCounts.set(msg.department, (deptCounts.get(msg.department) ?? 0) + 1);
  }

  return {
    total: items.length,
    awaiting,
    replied,
    resolved,
    published,
    urgent,
    high,
    unassigned,
    byCategory: MESSAGE_CATEGORIES.map((category) => ({
      category,
      count: counts.get(category) ?? 0,
    })),
    byDepartment: MESSAGE_DEPARTMENTS.map((department) => ({
      department,
      count: deptCounts.get(department) ?? 0,
    })),
  };
}

export function generateReferenceNumber(): string {
  const year = new Date().getFullYear();
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (const b of bytes) {
    suffix += REF_ALPHABET[b % REF_ALPHABET.length];
  }
  return `SF-${year}-${suffix}`;
}

export function generateTrackingKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (const b of bytes) {
    raw += REF_ALPHABET[b % REF_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

export function normalizeTrackingKey(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function computeReceiptHash(
  referenceNumber: string,
  rawTrackingKey: string,
): Promise<string> {
  const normalizedRef = referenceNumber.trim().toUpperCase();
  const normalizedKey = normalizeTrackingKey(rawTrackingKey);
  const payload = new TextEncoder().encode(`${normalizedRef}:${normalizedKey}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('code' in error && error.code === 'permission-denied') return true;
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes('missing or insufficient permissions') || msg.includes('permission-denied');
  }
  return false;
}

// ---------- Company Settings ----------

export async function fetchCompanySettings(): Promise<CompanySettings> {
  const path = 'settings/company';
  try {
    const snap = await getDoc(doc(db, 'settings', 'company'));
    if (!snap.exists()) {
      return {
        companyName: 'Speak Freely',
        logoUrl: null,
        updatedAt: new Date().toISOString(),
      };
    }
    const data = snap.data();
    const rawLogo = typeof data.logoUrl === 'string' && data.logoUrl.length > 0 ? data.logoUrl : null;
    return {
      companyName:
        typeof data.companyName === 'string' && data.companyName.trim().length >= COMPANY_NAME_MIN
          ? data.companyName
          : 'Speak Freely',
      logoUrl: rawLogo,
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompanySettings(input: {
  companyName: string;
  logoUrl: string | null;
}): Promise<CompanySettings> {
  const companyName = input.companyName.trim();
  if (companyName.length < COMPANY_NAME_MIN || companyName.length > COMPANY_NAME_MAX) {
    throw new Error(`Company name must be between ${COMPANY_NAME_MIN} and ${COMPANY_NAME_MAX} characters.`);
  }

  const normalizedLogo = input.logoUrl ? input.logoUrl.trim() : '';
  if (!isValidLogoUrl(normalizedLogo)) {
    throw new Error('Logo must be a PNG, JPG, or WebP upload (under 300 KB) or a valid https/http image URL.');
  }

  const path = 'settings/company';
  try {
    await setDoc(doc(db, 'settings', 'company'), {
      companyName,
      logoUrl: normalizedLogo,
      updatedAt: serverTimestamp(),
    });
    return {
      companyName,
      logoUrl: normalizedLogo || null,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Anonymous Employee Submission ----------

export async function submitAnonymousMessage(input: {
  category: MessageCategory;
  subject: string;
  content: string;
}): Promise<{
  referenceNumber: string;
  trackingKey: string;
  submittedAt: string;
  category: MessageCategory;
}> {
  const category = input.category;
  if (!isValidCategoryValue(category)) {
    throw new Error('Please select a valid feedback category.');
  }

  const subject = input.subject.trim().slice(0, SUBJECT_MAX);
  const content = input.content.trim();
  if (content.length < CONTENT_MIN) {
    throw new Error(`Please write at least ${CONTENT_MIN} characters.`);
  }
  if (content.length > CONTENT_MAX) {
    throw new Error(`Message must not exceed ${CONTENT_MAX} characters.`);
  }

  const trackingKey = generateTrackingKey();

  // Write atomically without pre-reading /messages/{ref} (pending docs are non-readable publicly).
  // A rare collision triggers permission-denied on allow update, which retries with a fresh reference number.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const referenceNumber = generateReferenceNumber();
    const receiptHash = await computeReceiptHash(referenceNumber, trackingKey);
    const messageRef = doc(db, 'messages', referenceNumber);
    const statusRef = doc(db, 'messageStatus', receiptHash);
    const receiptRef = doc(db, 'messageReceipts', referenceNumber);
    const path = `messages/${referenceNumber}`;

    try {
      const batch = writeBatch(db);
      // Do NOT store receiptHash on /messages/{ref} so published messages never expose the tracking capability
      batch.set(messageRef, {
        referenceNumber,
        subject,
        content,
        category,
        submittedAt: serverTimestamp(),
        replyStatus: 'Awaiting Response',
        publicationStatus: 'Pending Review',
        replyCount: 0,
      });
      batch.set(statusRef, {
        referenceNumber,
        category,
        submittedAt: serverTimestamp(),
        replyStatus: 'Awaiting Response',
        publicationStatus: 'Pending Review',
        replyCount: 0,
      });
      batch.set(receiptRef, {
        referenceNumber,
        receiptHash,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        referenceNumber,
        trackingKey,
        submittedAt: new Date().toISOString(),
        category,
      };
    } catch (error) {
      if (isPermissionDeniedError(error) && attempt < 4) {
        continue;
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  throw new Error('Unable to generate a unique reference number. Please try submitting again.');
}

// ---------- Public Message Board & Tracking ----------

async function fetchPublishedRepliesForMessage(referenceNumber: string): Promise<ReplyItem[]> {
  const path = `messages/${referenceNumber}/replies`;
  try {
    const q = query(
      collection(db, 'messages', referenceNumber, 'replies'),
      where('publicationStatus', '==', 'Published'),
      limit(50),
    );
    const snapshot = await getDocs(q);
    return sortRepliesChronologically(
      snapshot.docs.map((snap) => mapReplyDoc(snap.id, referenceNumber, snap.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublishedMessages(): Promise<FeedbackMessage[]> {
  const path = 'messages';
  try {
    const q = query(
      collection(db, path),
      where('publicationStatus', '==', 'Published'),
      limit(100),
    );
    const snapshot = await getDocs(q);
    const results = await Promise.all(
      snapshot.docs.map(async (snap) => {
        const data = snap.data();
        const count = typeof data.replyCount === 'number' ? data.replyCount : 0;
        const replies = count > 0 ? await fetchPublishedRepliesForMessage(snap.id) : [];
        return mapMessageDoc(snap.id, data, replies);
      }),
    );
    return filterAndSortMessages(results, { sort: 'newest' });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribePublishedMessages(
  onMessages: (messages: FeedbackMessage[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const path = 'messages';
  const replyCache = new Map<string, { sig: string; replies: ReplyItem[] }>();
  let active = true;
  let seq = 0;

  const q = query(
    collection(db, path),
    where('publicationStatus', '==', 'Published'),
    limit(100),
  );

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const currentSeq = ++seq;
      void (async () => {
        try {
          const presentIds = new Set<string>();
          const resolved = await Promise.all(
            snapshot.docs.map(async (snap) => {
              presentIds.add(snap.id);
              const data = snap.data();
              const count = typeof data.replyCount === 'number' ? data.replyCount : 0;
              if (count === 0) {
                replyCache.delete(snap.id);
                return mapMessageDoc(snap.id, data, []);
              }
              const latestIso = toOptionalIsoString(data.latestReplyAt) ?? '';
              const sig = `${count}|${latestIso}`;
              const cached = replyCache.get(snap.id);
              if (cached && cached.sig === sig) {
                return mapMessageDoc(snap.id, data, cached.replies);
              }
              const replies = await fetchPublishedRepliesForMessage(snap.id);
              replyCache.set(snap.id, { sig, replies });
              return mapMessageDoc(snap.id, data, replies);
            }),
          );

          for (const cachedId of replyCache.keys()) {
            if (!presentIds.has(cachedId)) {
              replyCache.delete(cachedId);
            }
          }

          if (active && currentSeq === seq) {
            onMessages(filterAndSortMessages(resolved, { sort: 'newest' }));
          }
        } catch (err) {
          if (active && onError && err instanceof Error) {
            onError(err);
          }
        }
      })();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (active && onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );

  return () => {
    active = false;
    unsubscribe();
  };
}

function mapStatusSummaryDoc(data: DocumentData): MessageStatusSummary {
  const category = isValidCategoryValue(data.category) ? data.category : 'General feedback';
  const replyStatus: ReplyStatus =
    data.replyStatus === 'Replied' || data.replyStatus === 'Resolved'
      ? data.replyStatus
      : 'Awaiting Response';
  const publicationStatus: PublicationStatus =
    data.publicationStatus === 'Published' || data.publicationStatus === 'Hidden'
      ? data.publicationStatus
      : 'Pending Review';

  return {
    referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : '',
    category,
    submittedAt: toIsoString(data.submittedAt),
    replyStatus,
    publicationStatus,
    replyCount: typeof data.replyCount === 'number' ? data.replyCount : 0,
    latestReplyAt: toOptionalIsoString(data.latestReplyAt),
  };
}

const NON_ENUMERATING_TRACK_ERROR =
  'No published message matches that reference number. If your message is still private or under review, enter your private tracking key to check its status.';

async function fetchPrivateRepliesForReceipt(
  receiptHash: string,
  referenceNumber: string,
): Promise<ReplyItem[]> {
  const path = `messageStatus/${receiptHash}/privateReplies`;
  try {
    const q = query(collection(db, 'messageStatus', receiptHash, 'privateReplies'), limit(50));
    const snapshot = await getDocs(q);
    return sortRepliesChronologically(
      snapshot.docs.map((snap) => mapPrivateReplyDoc(snap.id, referenceNumber, snap.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function fetchFollowUpsForReceipt(
  receiptHash: string,
  referenceNumber: string,
): Promise<FollowUpItem[]> {
  const path = `messageStatus/${receiptHash}/followUps`;
  try {
    const q = query(collection(db, 'messageStatus', receiptHash, 'followUps'), limit(50));
    const snapshot = await getDocs(q);
    return sortFollowUpsChronologically(
      snapshot.docs
        .map((snap) => mapFollowUpDoc(snap.id, snap.data()))
        .filter((item) => item.referenceNumber === referenceNumber),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitEmployeeFollowUp(
  rawReference: string,
  rawTrackingKey: string,
  rawContent: string,
): Promise<FollowUpItem> {
  const referenceNumber = rawReference.trim().toUpperCase();
  if (!REFERENCE_PATTERN.test(referenceNumber)) {
    throw new Error('Please enter a valid reference number in the format SF-YYYY-XXXXXX.');
  }
  const trimmedKey = rawTrackingKey.trim();
  if (!trimmedKey) {
    throw new Error('Your private tracking key is required to send a follow-up.');
  }
  const content = rawContent.trim();
  if (content.length < REPLY_MIN) {
    throw new Error(`Follow-up must be at least ${REPLY_MIN} characters.`);
  }
  if (content.length > REPLY_MAX) {
    throw new Error(`Follow-up must not exceed ${REPLY_MAX} characters.`);
  }

  const receiptHash = await computeReceiptHash(referenceNumber, trimmedKey);
  const followUpRef = doc(collection(db, 'messageStatus', receiptHash, 'followUps'));
  const path = `messageStatus/${receiptHash}/followUps/${followUpRef.id}`;

  try {
    await setDoc(followUpRef, {
      referenceNumber,
      content,
      sentAt: serverTimestamp(),
      sender: 'Employee',
    });
    return {
      id: followUpRef.id,
      referenceNumber,
      content,
      sentAt: new Date().toISOString(),
      sender: 'Employee',
    };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error(
        'Could not verify your reference number and private tracking key. Please check both values and try again.',
      );
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function trackMessageByReference(
  rawReference: string,
  rawTrackingKey?: string,
): Promise<MessageTrackingResult> {
  const normalized = rawReference.trim().toUpperCase();
  if (!REFERENCE_PATTERN.test(normalized)) {
    throw new Error('Please enter a valid reference number in the format SF-YYYY-XXXXXX.');
  }

  const trimmedKey = rawTrackingKey?.trim() ?? '';
  if (trimmedKey.length > 0) {
    const receiptHash = await computeReceiptHash(normalized, trimmedKey);
    const receiptPath = `messageStatus/${receiptHash}`;
    try {
      const receiptSnap = await getDoc(doc(db, 'messageStatus', receiptHash));
      if (!receiptSnap.exists()) {
        throw new Error(
          'No message matched that reference number and private tracking key. Please check both values and try again.',
        );
      }
      const status = mapStatusSummaryDoc(receiptSnap.data());
      const [privateReplies, followUps] = await Promise.all([
        status.replyCount > 0
          ? fetchPrivateRepliesForReceipt(receiptHash, normalized)
          : Promise.resolve([]),
        fetchFollowUpsForReceipt(receiptHash, normalized),
      ]);

      if (status.publicationStatus === 'Published') {
        try {
          const msgSnap = await getDoc(doc(db, 'messages', normalized));
          if (msgSnap.exists()) {
            const msgData = msgSnap.data();
            const hasReplies = typeof msgData.replyCount === 'number' && msgData.replyCount > 0;
            const replies = hasReplies ? await fetchPublishedRepliesForMessage(normalized) : [];
            return {
              kind: 'published',
              message: mapMessageDoc(msgSnap.id, msgData, replies),
              privateReplies,
              followUps,
              canFollowUp: true,
            };
          }
        } catch (err) {
          if (!isPermissionDeniedError(err)) {
            throw err;
          }
        }
      }
      return { kind: 'status-only', status, privateReplies, followUps, canFollowUp: true };
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith('No message matched that reference number')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, receiptPath);
    }
  }

  const path = `messages/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'messages', normalized));
    if (!snap.exists()) {
      throw new Error(NON_ENUMERATING_TRACK_ERROR);
    }
    const data = snap.data();
    const isPublished = data.publicationStatus === 'Published';
    if (!isPublished) {
      throw new Error(NON_ENUMERATING_TRACK_ERROR);
    }
    const hasReplies = typeof data.replyCount === 'number' && data.replyCount > 0;
    const replies = hasReplies ? await fetchPublishedRepliesForMessage(normalized) : [];
    return {
      kind: 'published',
      message: mapMessageDoc(snap.id, data, replies),
      privateReplies: [],
      followUps: [],
      canFollowUp: false,
    };
  } catch (error) {
    if (error instanceof Error && error.message === NON_ENUMERATING_TRACK_ERROR) {
      throw error;
    }
    if (isPermissionDeniedError(error)) {
      throw new Error(NON_ENUMERATING_TRACK_ERROR);
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ---------- Administrator Auth, Provisioning & Role Management ----------

function mapAdminRecordDoc(uid: string, data: DocumentData): AdminRecord {
  return {
    uid,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : null,
    role: normalizeAdminRole(data.role),
    status: normalizeAdminStatus(data.status),
    departments: normalizeDepartments(data.departments),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toOptionalIsoString(data.updatedAt),
    invitedBy: typeof data.invitedBy === 'string' ? data.invitedBy : null,
  };
}

function mapAdminInviteDoc(emailKey: string, data: DocumentData): AdminInvite {
  const status: AdminInvite['status'] =
    data.status === 'Claimed' || data.status === 'Revoked' ? data.status : 'Pending';
  return {
    email: typeof data.email === 'string' ? data.email : emailKey,
    role: normalizeAdminRole(data.role),
    departments: normalizeDepartments(data.departments),
    status,
    createdAt: toIsoString(data.createdAt),
    invitedBy: typeof data.invitedBy === 'string' ? data.invitedBy : '',
    claimedByUid: typeof data.claimedByUid === 'string' ? data.claimedByUid : null,
    claimedAt: toOptionalIsoString(data.claimedAt),
  };
}

export async function resolveAndSyncAdminUser(user: User | null): Promise<AdminUser | null> {
  if (!user || !user.email || !user.emailVerified) return null;

  const normalizedEmail = user.email.trim().toLowerCase();
  const displayName = user.displayName ? user.displayName.trim().slice(0, 120) : null;
  const isBootstrapped = isPrimaryBootstrappedAdmin(normalizedEmail);
  const adminRef = doc(db, 'admins', user.uid);
  const adminPath = `admins/${user.uid}`;

  try {
    const existingSnap = await getDoc(adminRef);

    if (existingSnap.exists()) {
      const record = mapAdminRecordDoc(user.uid, existingSnap.data());

      // Keep display name synced when the user has a Google profile name
      if (displayName && displayName !== record.displayName && (record.status === 'Active' || isBootstrapped)) {
        try {
          await updateDoc(adminRef, {
            displayName,
            updatedAt: serverTimestamp(),
          });
        } catch (syncErr) {
          if (!isPermissionDeniedError(syncErr)) {
            console.warn('Unable to sync administrator display name:', syncErr);
          }
        }
      }

      if (isBootstrapped) {
        // Security rules guarantee full SUPER_ADMIN access for both primary bootstrapped accounts
        return {
          uid: user.uid,
          email: normalizedEmail,
          displayName: displayName ?? record.displayName,
          role: isSuperAdminRole(record.role) ? record.role : 'SUPER_ADMIN',
          status: 'Active',
          departments: [],
        };
      }

      if (record.status === 'Suspended') {
        return null;
      }

      return {
        uid: user.uid,
        email: normalizedEmail,
        displayName: displayName ?? record.displayName,
        role: record.role,
        status: record.status,
        departments: record.departments,
      };
    }

    // First sign-in for either primary bootstrapped administrator: register their UID document
    if (isBootstrapped) {
      await setDoc(adminRef, {
        role: 'SUPER_ADMIN',
        email: normalizedEmail,
        displayName,
        status: 'Active',
        departments: [],
        createdAt: serverTimestamp(),
        updatedAt: null,
        invitedBy: 'system-bootstrap',
      });

      return {
        uid: user.uid,
        email: normalizedEmail,
        displayName,
        role: 'SUPER_ADMIN',
        status: 'Active',
        departments: [],
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminPath);
  }

  // Non-bootstrapped user: check for a pending Super Admin invitation and claim atomically
  const inviteRef = doc(db, 'adminInvites', normalizedEmail);
  const invitePath = `adminInvites/${normalizedEmail}`;
  try {
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      return null;
    }

    const invite = mapAdminInviteDoc(normalizedEmail, inviteSnap.data());
    if (invite.status !== 'Pending') {
      return null;
    }

    const assignedDepartments = isSuperAdminRole(invite.role) ? [] : invite.departments;
    const batch = writeBatch(db);
    batch.set(adminRef, {
      role: invite.role,
      email: normalizedEmail,
      displayName,
      status: 'Active',
      departments: assignedDepartments,
      createdAt: serverTimestamp(),
      updatedAt: null,
      invitedBy: invite.invitedBy || null,
    });
    batch.update(inviteRef, {
      status: 'Claimed',
      claimedByUid: user.uid,
      claimedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      uid: user.uid,
      email: normalizedEmail,
      displayName,
      role: invite.role,
      status: 'Active',
      departments: assignedDepartments,
    };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function fetchAdminRecords(): Promise<AdminRecord[]> {
  const path = 'admins';
  try {
    const snapshot = await getDocs(query(collection(db, path), limit(100)));
    return snapshot.docs
      .map((snap) => mapAdminRecordDoc(snap.id, snap.data()))
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminInvites(): Promise<AdminInvite[]> {
  const path = 'adminInvites';
  try {
    const snapshot = await getDocs(query(collection(db, path), limit(100)));
    return snapshot.docs
      .map((snap) => mapAdminInviteDoc(snap.id, snap.data()))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAdminInvite(input: {
  email: string;
  role: AdminRoleType;
  departments: string[];
  invitedBy: string;
}): Promise<AdminInvite> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length < 5 || normalizedEmail.length > 254) {
    throw new Error('Please enter a valid Google email address.');
  }
  if (isPrimaryBootstrappedAdmin(normalizedEmail)) {
    throw new Error('This email is already authorised as a primary Super Administrator.');
  }

  const normalizedRole =
    input.role === 'ADMINISTRATOR' ? 'SUPER_ADMIN' : input.role;
  const assignedDepartments =
    normalizedRole === 'DEPARTMENT_ADMIN'
      ? Array.from(new Set(input.departments.map((d) => d.trim()).filter(Boolean))).slice(0, 10)
      : [];

  if (normalizedRole === 'DEPARTMENT_ADMIN' && assignedDepartments.length === 0) {
    throw new Error('Select at least one department for a Department Admin invitation.');
  }

  const inviteRef = doc(db, 'adminInvites', normalizedEmail);
  const path = `adminInvites/${normalizedEmail}`;
  try {
    const existing = await getDoc(inviteRef);
    if (existing.exists()) {
      const current = mapAdminInviteDoc(normalizedEmail, existing.data());
      if (current.status === 'Pending') {
        throw new Error('A pending invitation already exists for this email address.');
      }
      if (current.status === 'Claimed') {
        throw new Error('This email has already claimed an administrator invitation.');
      }
      // Re-open revoked invitation cleanly
      await updateDoc(inviteRef, {
        role: normalizedRole,
        departments: assignedDepartments,
        status: 'Pending',
      });
      return {
        ...current,
        role: normalizedRole,
        departments: assignedDepartments,
        status: 'Pending',
      };
    }

    await setDoc(inviteRef, {
      email: normalizedEmail,
      role: normalizedRole,
      departments: assignedDepartments,
      status: 'Pending',
      createdAt: serverTimestamp(),
      invitedBy: input.invitedBy.trim().toLowerCase().slice(0, 254),
    });

    return {
      email: normalizedEmail,
      role: normalizedRole,
      departments: assignedDepartments,
      status: 'Pending',
      createdAt: new Date().toISOString(),
      invitedBy: input.invitedBy.trim().toLowerCase(),
      claimedByUid: null,
      claimedAt: null,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already exists') ||
        error.message.includes('already claimed'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeAdminInvite(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const path = `adminInvites/${normalizedEmail}`;
  try {
    await updateDoc(doc(db, 'adminInvites', normalizedEmail), {
      status: 'Revoked',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAdminInvite(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const path = `adminInvites/${normalizedEmail}`;
  try {
    await deleteDoc(doc(db, 'adminInvites', normalizedEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateAdminRecord(
  target: AdminRecord,
  updates: {
    role: AdminRoleType;
    status: AdminAccountStatus;
    departments: string[];
  },
  activeSuperAdminCount: number,
): Promise<AdminRecord> {
  const targetEmail = target.email.trim().toLowerCase();
  const isPrimary = isPrimaryBootstrappedAdmin(targetEmail);
  const nextRole = updates.role === 'ADMINISTRATOR' ? 'SUPER_ADMIN' : updates.role;
  const nextDepartments =
    nextRole === 'DEPARTMENT_ADMIN'
      ? Array.from(new Set(updates.departments.map((d) => d.trim()).filter(Boolean))).slice(0, 10)
      : [];

  if (isPrimary && (!isSuperAdminRole(nextRole) || updates.status !== 'Active')) {
    throw new Error('Primary authorised administrators cannot be demoted or suspended.');
  }

  const isCurrentlyActiveSuper = target.status === 'Active' && isSuperAdminRole(target.role);
  const willBeActiveSuper = updates.status === 'Active' && isSuperAdminRole(nextRole);
  if (isCurrentlyActiveSuper && !willBeActiveSuper && activeSuperAdminCount <= 1) {
    throw new Error('At least one active Super Administrator must remain.');
  }

  if (nextRole === 'DEPARTMENT_ADMIN' && nextDepartments.length === 0) {
    throw new Error('Select at least one department for a Department Admin.');
  }

  const path = `admins/${target.uid}`;
  try {
    await updateDoc(doc(db, 'admins', target.uid), {
      role: nextRole,
      status: updates.status,
      departments: nextDepartments,
      updatedAt: serverTimestamp(),
    });
    return {
      ...target,
      role: nextRole,
      status: updates.status,
      departments: nextDepartments,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAdminRecord(
  target: AdminRecord,
  activeSuperAdminCount: number,
): Promise<void> {
  if (isPrimaryBootstrappedAdmin(target.email)) {
    throw new Error('Primary authorised administrators are protected and cannot be removed.');
  }
  const isCurrentlyActiveSuper = target.status === 'Active' && isSuperAdminRole(target.role);
  if (isCurrentlyActiveSuper && activeSuperAdminCount <= 1) {
    throw new Error('Cannot remove the last active Super Administrator.');
  }

  const path = `admins/${target.uid}`;
  try {
    await deleteDoc(doc(db, 'admins', target.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Administrator Message Management ----------

async function fetchAdminRepliesForMessage(referenceNumber: string): Promise<ReplyItem[]> {
  const path = `messages/${referenceNumber}/replies`;
  try {
    const q = query(collection(db, 'messages', referenceNumber, 'replies'), limit(50));
    const snapshot = await getDocs(q);
    return sortRepliesChronologically(
      snapshot.docs.map((snap) => mapReplyDoc(snap.id, referenceNumber, snap.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllAdminMessages(adminUser?: AdminUser): Promise<FeedbackMessage[]> {
  const path = 'messages';
  const isDeptScoped = adminUser?.role === 'DEPARTMENT_ADMIN';
  try {
    if (isDeptScoped && (!adminUser.departments || adminUser.departments.length === 0)) {
      return [];
    }

    const msgQuery = isDeptScoped
      ? query(
          collection(db, path),
          where('department', 'in', adminUser.departments.slice(0, 10)),
          limit(200),
        )
      : query(collection(db, path), limit(200));

    const [msgSnapshot, receiptsSnapshot, followUpsSnapshot] = await Promise.all([
      getDocs(msgQuery),
      isDeptScoped
        ? Promise.resolve(null)
        : getDocs(query(collection(db, 'messageReceipts'), limit(200))).catch(() => null),
      isDeptScoped
        ? Promise.resolve(null)
        : getDocs(query(collectionGroup(db, 'followUps'), limit(200))).catch(() => null),
    ]);

    const receiptMap = new Map<string, string>();
    if (receiptsSnapshot) {
      for (const rSnap of receiptsSnapshot.docs) {
        const h = rSnap.data().receiptHash;
        if (typeof h === 'string' && /^[a-f0-9]{64}$/.test(h)) {
          receiptMap.set(rSnap.id, h);
        }
      }
    }

    const followUpMap = new Map<string, FollowUpItem[]>();
    if (followUpsSnapshot) {
      for (const fSnap of followUpsSnapshot.docs) {
        const item = mapFollowUpDoc(fSnap.id, fSnap.data());
        if (!item.referenceNumber) continue;
        const list = followUpMap.get(item.referenceNumber) ?? [];
        list.push(item);
        followUpMap.set(item.referenceNumber, list);
      }
    }

    const items = await Promise.all(
      msgSnapshot.docs.map(async (snap) => {
        const data = snap.data();
        const count = typeof data.replyCount === 'number' ? data.replyCount : 0;
        const replies = count > 0 ? await fetchAdminRepliesForMessage(snap.id) : [];
        const base = mapMessageDoc(snap.id, data, replies);

        let isolatedHash = receiptMap.get(snap.id) ?? base.receiptHash ?? null;
        let followUps = sortFollowUpsChronologically(followUpMap.get(snap.id) ?? []);

        // Department-scoped admins load receipt pointer & follow-ups per authorised message only
        if (isDeptScoped && !isolatedHash) {
          try {
            const rSnap = await getDoc(doc(db, 'messageReceipts', snap.id));
            if (rSnap.exists()) {
              const h = rSnap.data().receiptHash;
              if (typeof h === 'string' && /^[a-f0-9]{64}$/.test(h)) {
                isolatedHash = h;
              }
            }
          } catch {
            // Optional legacy/missing receipt pointer
          }
        }
        if (isDeptScoped && isolatedHash) {
          try {
            followUps = await fetchFollowUpsForReceipt(isolatedHash, snap.id);
          } catch {
            followUps = [];
          }
        }

        return {
          ...base,
          receiptHash: isolatedHash,
          followUps,
        };
      }),
    );
    return filterAndSortMessages(items, { sort: 'newest' });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateMessageDepartment(
  message: FeedbackMessage,
  department: MessageDepartment,
): Promise<FeedbackMessage> {
  if (!(MESSAGE_DEPARTMENTS as readonly string[]).includes(department)) {
    throw new Error('Please choose a valid department.');
  }
  const path = `messages/${message.referenceNumber}`;
  try {
    await updateDoc(doc(db, 'messages', message.referenceNumber), {
      department,
    });
    return {
      ...message,
      department,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMessagePriority(
  message: FeedbackMessage,
  priority: MessagePriority,
): Promise<FeedbackMessage> {
  if (!(MESSAGE_PRIORITIES as readonly string[]).includes(priority)) {
    throw new Error('Please choose a valid priority level.');
  }
  const path = `messages/${message.referenceNumber}`;
  try {
    await updateDoc(doc(db, 'messages', message.referenceNumber), {
      priority,
    });
    return {
      ...message,
      priority,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishAdminReply(
  message: FeedbackMessage,
  rawContent: string,
  adminUid: string,
  visibility: ReplyVisibility = 'Public',
): Promise<FeedbackMessage> {
  const content = rawContent.trim();
  if (content.length < REPLY_MIN) {
    throw new Error(`Reply must be at least ${REPLY_MIN} characters.`);
  }
  if (content.length > REPLY_MAX) {
    throw new Error(`Reply must not exceed ${REPLY_MAX} characters.`);
  }

  const isPublic = visibility === 'Public';
  const replyPublicationStatus: 'Published' | 'Hidden' = isPublic ? 'Published' : 'Hidden';
  const nextParentPublication: PublicationStatus = isPublic
    ? 'Published'
    : message.publicationStatus;

  const replyRef = doc(collection(db, 'messages', message.referenceNumber, 'replies'));
  const messageRef = doc(db, 'messages', message.referenceNumber);
  const nextReplyStatus: ReplyStatus =
    message.replyStatus === 'Resolved' ? 'Resolved' : 'Replied';
  const nextReplyCount = Math.min(1000, message.replies.length + 1);
  const nowIso = new Date().toISOString();

  const path = `messages/${message.referenceNumber}/replies/${replyRef.id}`;
  try {
    const batch = writeBatch(db);
    if (isPublic) {
      // Atomic guarantee: parent message MUST be Published when creating a Public reply
      batch.update(messageRef, {
        replyStatus: nextReplyStatus,
        publicationStatus: 'Published',
        replyCount: nextReplyCount,
        latestReplyAt: serverTimestamp(),
      });
      if (message.receiptHash) {
        batch.update(doc(db, 'messageStatus', message.receiptHash), {
          replyStatus: nextReplyStatus,
          publicationStatus: 'Published',
          replyCount: nextReplyCount,
          latestReplyAt: serverTimestamp(),
        });
      }
    } else {
      // Private reply: do NOT publish the parent message; mirror reply into capability-gated receipt subcollection
      batch.update(messageRef, {
        replyStatus: nextReplyStatus,
        replyCount: nextReplyCount,
        latestReplyAt: serverTimestamp(),
      });
      if (message.receiptHash) {
        batch.update(doc(db, 'messageStatus', message.receiptHash), {
          replyStatus: nextReplyStatus,
          replyCount: nextReplyCount,
          latestReplyAt: serverTimestamp(),
        });
        batch.set(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', replyRef.id), {
          content,
          repliedAt: serverTimestamp(),
          updatedAt: null,
          adminUid,
        });
      }
    }

    batch.set(replyRef, {
      content,
      repliedAt: serverTimestamp(),
      updatedAt: null,
      publicationStatus: replyPublicationStatus,
      visibility,
      adminUid,
    });
    await batch.commit();

    const newReply: ReplyItem = {
      id: replyRef.id,
      messageId: message.referenceNumber,
      content,
      repliedAt: nowIso,
      updatedAt: null,
      publicationStatus: replyPublicationStatus,
      visibility,
      adminUid,
    };

    return {
      ...message,
      replyStatus: nextReplyStatus,
      publicationStatus: nextParentPublication,
      replyCount: nextReplyCount,
      latestReplyAt: nowIso,
      replies: [...message.replies, newReply],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function editAdminReply(
  message: FeedbackMessage,
  replyId: string,
  rawContent: string,
): Promise<FeedbackMessage> {
  const content = rawContent.trim();
  if (content.length < REPLY_MIN) {
    throw new Error(`Reply must be at least ${REPLY_MIN} characters.`);
  }
  if (content.length > REPLY_MAX) {
    throw new Error(`Reply must not exceed ${REPLY_MAX} characters.`);
  }

  const target = message.replies.find((item) => item.id === replyId);
  const visibility: ReplyVisibility = target?.visibility === 'Private' ? 'Private' : 'Public';
  const publicationStatus: 'Published' | 'Hidden' = visibility === 'Private' ? 'Hidden' : 'Published';

  const replyPath = `messages/${message.referenceNumber}/replies/${replyId}`;
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'messages', message.referenceNumber, 'replies', replyId), {
      content,
      updatedAt: serverTimestamp(),
      publicationStatus,
      visibility,
    });
    if (visibility === 'Private' && message.receiptHash) {
      batch.update(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', replyId), {
        content,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      ...message,
      replies: message.replies.map((reply) =>
        reply.id === replyId
          ? { ...reply, content, updatedAt: nowIso, publicationStatus, visibility }
          : reply,
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, replyPath);
  }
}

export async function changeReplyVisibility(
  message: FeedbackMessage,
  replyId: string,
  nextVisibility: ReplyVisibility,
  actorAdminUid: string,
): Promise<FeedbackMessage> {
  const target = message.replies.find((item) => item.id === replyId);
  if (!target) {
    throw new Error('Reply not found.');
  }
  if (target.visibility === nextVisibility) {
    return message;
  }

  const isPublic = nextVisibility === 'Public';
  const nextPubStatus: 'Published' | 'Hidden' = isPublic ? 'Published' : 'Hidden';
  const nextParentPublication: PublicationStatus = isPublic
    ? 'Published'
    : message.publicationStatus;
  const nowIso = new Date().toISOString();
  const replyPath = `messages/${message.referenceNumber}/replies/${replyId}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'messages', message.referenceNumber, 'replies', replyId), {
      publicationStatus: nextPubStatus,
      visibility: nextVisibility,
      updatedAt: serverTimestamp(),
    });

    if (isPublic) {
      batch.update(doc(db, 'messages', message.referenceNumber), {
        publicationStatus: 'Published',
      });
      if (message.receiptHash) {
        batch.update(doc(db, 'messageStatus', message.receiptHash), {
          publicationStatus: 'Published',
        });
        batch.delete(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', replyId));
      }
    } else if (message.receiptHash) {
      // Switching Public -> Private: mirror content into capability-gated privateReplies
      // Use actorAdminUid so create satisfies data.adminUid == request.auth.uid
      batch.set(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', replyId), {
        content: target.content,
        repliedAt: serverTimestamp(),
        updatedAt: null,
        adminUid: actorAdminUid,
      });
    }

    await batch.commit();

    return {
      ...message,
      publicationStatus: nextParentPublication,
      replies: message.replies.map((reply) =>
        reply.id === replyId
          ? {
              ...reply,
              publicationStatus: nextPubStatus,
              visibility: nextVisibility,
              updatedAt: nowIso,
            }
          : reply,
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, replyPath);
  }
}

export async function deleteAdminReply(
  message: FeedbackMessage,
  replyId: string,
): Promise<FeedbackMessage> {
  const remaining = message.replies.filter((reply) => reply.id !== replyId);
  const nextCount = remaining.length;
  const nextStatus: ReplyStatus =
    nextCount === 0 && message.replyStatus === 'Replied'
      ? 'Awaiting Response'
      : message.replyStatus;
  const latestReply = remaining.length > 0 ? remaining[remaining.length - 1] : null;
  const nextLatestTimestamp = latestReply
    ? Timestamp.fromDate(new Date(latestReply.repliedAt))
    : null;

  const path = `messages/${message.referenceNumber}/replies/${replyId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'messages', message.referenceNumber, 'replies', replyId));
    batch.update(doc(db, 'messages', message.referenceNumber), {
      replyStatus: nextStatus,
      replyCount: nextCount,
      latestReplyAt: nextLatestTimestamp,
    });
    if (message.receiptHash) {
      batch.delete(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', replyId));
      batch.update(doc(db, 'messageStatus', message.receiptHash), {
        replyStatus: nextStatus,
        replyCount: nextCount,
        latestReplyAt: nextLatestTimestamp,
      });
    }
    await batch.commit();

    return {
      ...message,
      replyStatus: nextStatus,
      replyCount: nextCount,
      latestReplyAt: latestReply ? latestReply.repliedAt : null,
      replies: remaining,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateMessageStatus(
  message: FeedbackMessage,
  replyStatus: ReplyStatus,
): Promise<FeedbackMessage> {
  const path = `messages/${message.referenceNumber}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'messages', message.referenceNumber), {
      replyStatus,
    });
    if (message.receiptHash) {
      batch.update(doc(db, 'messageStatus', message.receiptHash), {
        replyStatus,
      });
    }
    await batch.commit();
    return {
      ...message,
      replyStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMessagePublication(
  message: FeedbackMessage,
  publicationStatus: PublicationStatus,
): Promise<FeedbackMessage> {
  const path = `messages/${message.referenceNumber}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'messages', message.referenceNumber), {
      publicationStatus,
    });
    if (message.receiptHash) {
      batch.update(doc(db, 'messageStatus', message.receiptHash), {
        publicationStatus,
      });
    }
    await batch.commit();
    return {
      ...message,
      publicationStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMessageAndReplies(message: FeedbackMessage): Promise<void> {
  const path = `messages/${message.referenceNumber}`;
  try {
    const batch = writeBatch(db);
    for (const reply of message.replies) {
      batch.delete(doc(db, 'messages', message.referenceNumber, 'replies', reply.id));
      if (message.receiptHash) {
        batch.delete(doc(db, 'messageStatus', message.receiptHash, 'privateReplies', reply.id));
      }
    }
    if (message.receiptHash && message.followUps) {
      for (const followUp of message.followUps) {
        batch.delete(doc(db, 'messageStatus', message.receiptHash, 'followUps', followUp.id));
      }
    }
    if (message.receiptHash) {
      batch.delete(doc(db, 'messageStatus', message.receiptHash));
    }
    batch.delete(doc(db, 'messageReceipts', message.referenceNumber));
    batch.delete(doc(db, 'messages', message.referenceNumber));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Optional one-click sample loader triggered explicitly by an admin when inbox is empty (<= 4 docs)
export async function seedSampleMessages(adminUid: string): Promise<void> {
  const path = 'messages';
  const samples: {
    category: MessageCategory;
    subject: string;
    content: string;
    reply?: string;
    resolved?: boolean;
  }[] = [
    {
      category: 'Suggestions',
      subject: 'Flexible core hours on Fridays',
      content:
        'Could we pilot flexible start times on Fridays while keeping core collaboration hours between 10:00 and 14:00? Several teams have mentioned it would reduce commute stress and improve focus.',
      reply:
        'Thank you for the thoughtful suggestion. Department leads will review a 6-week pilot proposal this month and share the outcome during the next all-hands briefing.',
    },
    {
      category: 'Workplace concerns',
      subject: 'Break room ventilation and seating',
      content:
        'During peak lunch hours the third-floor break room feels overcrowded and quite warm. Adding a couple of high-top tables and checking the AC airflow would really help.',
      reply:
        'Facilities inspected the airflow unit yesterday and ordered additional seating for the third-floor lounge. Installation is scheduled within two weeks.',
      resolved: true,
    },
    {
      category: 'Questions for the boss',
      subject: 'Q2 learning and training stipend',
      content:
        'Will the professional development stipend carry over between quarters if a course starts later in the year?',
    },
  ];

  try {
    for (const sample of samples) {
      const ref = generateReferenceNumber();
      const messageRef = doc(db, 'messages', ref);

      await setDoc(messageRef, {
        referenceNumber: ref,
        subject: sample.subject,
        content: sample.content,
        category: sample.category,
        submittedAt: serverTimestamp(),
        replyStatus: 'Awaiting Response',
        publicationStatus: 'Pending Review',
        replyCount: 0,
      });

      if (sample.reply) {
        const created: FeedbackMessage = {
          id: ref,
          referenceNumber: ref,
          subject: sample.subject,
          content: sample.content,
          category: sample.category,
          submittedAt: new Date().toISOString(),
          replyStatus: 'Awaiting Response',
          publicationStatus: 'Pending Review',
          replyCount: 0,
          latestReplyAt: null,
          department: 'Unassigned',
          priority: 'Normal',
          replies: [],
        };
        const replied = await publishAdminReply(created, sample.reply, adminUid);
        if (sample.resolved) {
          await updateMessageStatus(replied, 'Resolved');
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
