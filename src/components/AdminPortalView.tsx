import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Inbox,
  Lock,
  LogOut,
  MessageSquareText,
  Pencil,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { signInAdminWithGoogle, signOutAdmin } from '../lib/firebase.ts';
import {
  PRIMARY_BOOTSTRAPPED_ADMINS,
  changeReplyVisibility,
  computeDashboardStats,
  deleteAdminReply,
  deleteMessageAndReplies,
  editAdminReply,
  extractFriendlyError,
  fetchAllAdminMessages,
  filterAndSortMessages,
  getAdminRoleLabel,
  isMessageAdminRole,
  isSuperAdminRole,
  publishAdminReply,
  saveCompanySettings,
  seedSampleMessages,
  updateMessageDepartment,
  updateMessagePriority,
  updateMessagePublication,
  updateMessageStatus,
} from '../lib/firestore-data.ts';
import {
  formatDateTime,
  getPriorityTextClass,
  getStatusTextClass,
} from '../lib/format.ts';
import {
  MESSAGE_CATEGORIES,
  MESSAGE_DEPARTMENTS,
  MESSAGE_PRIORITIES,
  type AdminUser,
  type CompanySettings,
  type FeedbackMessage,
  type MessageDepartment,
  type MessagePriority,
  type PublicationStatus,
  type ReplyItem,
  type ReplyVisibility,
} from '../types.ts';
import { AdminManagementPanel } from './AdminManagementPanel.tsx';
import { BrandMark } from './BrandMark.tsx';

type AdminTab = 'overview' | 'messages' | 'administrators' | 'settings';

interface AdminPortalViewProps {
  authReady: boolean;
  adminCheckLoading: boolean;
  firebaseUser: User | null;
  adminUser: AdminUser | null;
  onBackToEmployeeHome: () => void;
  settings: CompanySettings;
  onSettingsUpdated: (settings: CompanySettings) => void;
}

export function AdminPortalView({
  authReady,
  adminCheckLoading,
  firebaseUser,
  adminUser,
  onBackToEmployeeHome,
  settings,
  onSettingsUpdated,
}: AdminPortalViewProps) {
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('messages');
  const [allMessages, setAllMessages] = useState<FeedbackMessage[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterDepartment, setFilterDepartment] = useState<string>('All');
  const [filterPriority, setFilterPriority] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'priority'>('newest');

  // Per-message inline reply drawer state
  const [activeReplyMessageId, setActiveReplyMessageId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyVisibility, setReplyVisibility] = useState<ReplyVisibility>('Private');
  const [replyBusy, setReplyBusy] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editingReplyText, setEditingReplyText] = useState('');
  const [confirmDeleteReplyId, setConfirmDeleteReplyId] = useState<string | null>(null);
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);
  const [seedingSamples, setSeedingSamples] = useState(false);

  // Branding settings state
  const [brandName, setBrandName] = useState(settings.companyName);
  const [brandLogo, setBrandLogo] = useState<string | null>(settings.logoUrl);
  const [logoUrlInput, setLogoUrlInput] = useState(
    settings.logoUrl && settings.logoUrl.startsWith('http') ? settings.logoUrl : '',
  );
  const [settingsBusy, setSettingsBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    setTimeout(() => {
      setNotice((prev) => (prev === text ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    setBrandName(settings.companyName);
    setBrandLogo(settings.logoUrl);
    setLogoUrlInput(
      settings.logoUrl && settings.logoUrl.startsWith('http') ? settings.logoUrl : '',
    );
  }, [settings]);

  const loadDashboardData = useCallback(async () => {
    if (!authReady || !adminUser) return;
    setLoadingBoard(true);
    setDashboardError(null);
    try {
      const items = await fetchAllAdminMessages(adminUser);
      setAllMessages(items);
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to load dashboard messages.'));
    } finally {
      setLoadingBoard(false);
    }
  }, [authReady, adminUser]);

  useEffect(() => {
    if (!authReady || !adminUser) return;
    void loadDashboardData();
  }, [authReady, adminUser, loadDashboardData]);

  const canManageMessages = adminUser ? isMessageAdminRole(adminUser.role) : false;
  const canSuperAdmin = adminUser ? isSuperAdminRole(adminUser.role) : false;
  const isDepartmentScoped = adminUser?.role === 'DEPARTMENT_ADMIN';

  useEffect(() => {
    if (!canSuperAdmin && (activeTab === 'administrators' || activeTab === 'settings')) {
      setActiveTab('messages');
    }
  }, [activeTab, canSuperAdmin]);

  const stats = useMemo(() => computeDashboardStats(allMessages), [allMessages]);
  const messages = useMemo(
    () =>
      filterAndSortMessages(allMessages, {
        category: filterCategory,
        department: filterDepartment,
        priority: filterPriority,
        status: filterStatus,
        search,
        sort,
      }),
    [allMessages, filterCategory, filterDepartment, filterPriority, filterStatus, search, sort],
  );

  const hasActiveFilters =
    filterCategory !== 'All' ||
    filterDepartment !== 'All' ||
    filterPriority !== 'All' ||
    filterStatus !== 'All' ||
    search.trim().length > 0;

  const resetInboxFilters = () => {
    setFilterCategory('All');
    setFilterDepartment('All');
    setFilterPriority('All');
    setFilterStatus('All');
    setSearch('');
  };

  const replaceMessageInState = (updated: FeedbackMessage) => {
    setAllMessages((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  // ---------- Auth Handlers ----------

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAdmin();
    setAllMessages([]);
    setActiveReplyMessageId(null);
    setReplyDraft('');
    setEditingReplyId(null);
    setConfirmDeleteReplyId(null);
    setConfirmDeleteMessageId(null);
    setAuthError(null);
  };

  // ---------- Message Actions ----------

  const handleOpenReplyBox = (message: FeedbackMessage) => {
    setActiveReplyMessageId((prev) => {
      if (prev === message.id) return null;
      setReplyDraft('');
      // Privacy-safe default: keep unpublished messages private unless explicitly publishing
      setReplyVisibility(message.publicationStatus === 'Published' ? 'Public' : 'Private');
      return message.id;
    });
    setEditingReplyId(null);
    setConfirmDeleteReplyId(null);
    setConfirmDeleteMessageId(null);
  };

  const handlePublishReply = async (event: FormEvent, message: FeedbackMessage) => {
    event.preventDefault();
    if (!adminUser) return;
    const content = replyDraft.trim();
    if (content.length < 2) {
      setDashboardError('Please write a response before sending.');
      return;
    }
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await publishAdminReply(message, content, adminUser.uid, replyVisibility);
      replaceMessageInState(updated);
      setReplyDraft('');
      setActiveReplyMessageId(null);
      if (replyVisibility === 'Public') {
        showNotice(
          'Public reply published. The original message and reply now appear on the shared employee message board.',
        );
      } else if (message.receiptHash) {
        showNotice(
          'Private reply sent. It is visible only to the employee using their private tracking key and is hidden from the public board.',
        );
      } else {
        showNotice(
          'Private reply saved internally. This older or sample message has no private tracking key, so it cannot be viewed anonymously.',
        );
      }
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to send reply.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleToggleReplyVisibility = async (message: FeedbackMessage, reply: ReplyItem) => {
    if (!adminUser) return;
    const nextVisibility: ReplyVisibility = reply.visibility === 'Private' ? 'Public' : 'Private';
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await changeReplyVisibility(
        message,
        reply.id,
        nextVisibility,
        adminUser.uid,
      );
      replaceMessageInState(updated);
      showNotice(
        nextVisibility === 'Public'
          ? 'Reply is now public and the message is published on the employee message board.'
          : message.receiptHash
            ? 'Reply switched to private. It is now visible only with the private tracking key.'
            : 'Reply switched to private (hidden from the public board).',
      );
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to change reply visibility.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const startEditReply = (reply: ReplyItem) => {
    setEditingReplyId(reply.id);
    setEditingReplyText(reply.content);
    setConfirmDeleteReplyId(null);
  };

  const handleSaveReplyEdit = async (message: FeedbackMessage) => {
    if (!editingReplyId) return;
    const content = editingReplyText.trim();
    if (content.length < 2) {
      setDashboardError('Reply text cannot be empty.');
      return;
    }
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await editAdminReply(message, editingReplyId, content);
      replaceMessageInState(updated);
      setEditingReplyId(null);
      setEditingReplyText('');
      showNotice('Reply updated.');
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to update reply.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleDeleteReply = async (message: FeedbackMessage, replyId: string) => {
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await deleteAdminReply(message, replyId);
      replaceMessageInState(updated);
      setConfirmDeleteReplyId(null);
      showNotice('Reply deleted.');
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to delete reply.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleToggleResolved = async (message: FeedbackMessage) => {
    const nextStatus =
      message.replyStatus === 'Resolved'
        ? message.replies.length > 0
          ? 'Replied'
          : 'Awaiting Response'
        : 'Resolved';
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await updateMessageStatus(message, nextStatus);
      replaceMessageInState(updated);
      showNotice(
        nextStatus === 'Resolved'
          ? 'Message marked as resolved.'
          : `Message status changed to ${nextStatus}.`,
      );
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to update status.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleChangePublication = async (
    message: FeedbackMessage,
    publicationStatus: PublicationStatus,
  ) => {
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await updateMessagePublication(message, publicationStatus);
      replaceMessageInState(updated);
      showNotice(
        publicationStatus === 'Published'
          ? 'Message published on the employee message board.'
          : 'Message hidden from the employee message board.',
      );
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to update visibility.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleChangeDepartment = async (
    message: FeedbackMessage,
    department: MessageDepartment,
  ) => {
    if (!canSuperAdmin || message.department === department) return;
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await updateMessageDepartment(message, department);
      replaceMessageInState(updated);
      showNotice(`Department updated to ${department}.`);
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to assign department.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleChangePriority = async (
    message: FeedbackMessage,
    priority: MessagePriority,
  ) => {
    if (!canManageMessages || message.priority === priority) return;
    setReplyBusy(true);
    setDashboardError(null);
    try {
      const updated = await updateMessagePriority(message, priority);
      replaceMessageInState(updated);
      showNotice(`Priority updated to ${priority}.`);
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to update priority.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleDeleteMessage = async (message: FeedbackMessage) => {
    setReplyBusy(true);
    setDashboardError(null);
    try {
      await deleteMessageAndReplies(message);
      setConfirmDeleteMessageId(null);
      setAllMessages((prev) => prev.filter((item) => item.id !== message.id));
      showNotice('Message permanently deleted.');
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to delete message.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const handleSeedSamples = async () => {
    if (!adminUser) return;
    setSeedingSamples(true);
    setDashboardError(null);
    try {
      await seedSampleMessages(adminUser.uid);
      await loadDashboardData();
      showNotice('Added 3 sample messages to help preview the portal.');
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to add sample messages.'));
    } finally {
      setSeedingSamples(false);
    }
  };

  // ---------- Branding Actions ----------

  const handleLogoFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setDashboardError('Please choose a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 300 * 1024) {
      setDashboardError('Please choose a logo image smaller than 300 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBrandLogo(reader.result);
        setLogoUrlInput('');
        setDashboardError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBranding = async (event: FormEvent) => {
    event.preventDefault();
    setDashboardError(null);
    setSettingsBusy(true);
    try {
      const candidateLogo = logoUrlInput.trim() ? logoUrlInput.trim() : brandLogo;
      const updated = await saveCompanySettings({
        companyName: brandName.trim(),
        logoUrl: candidateLogo,
      });
      onSettingsUpdated(updated);
      showNotice('Company name and logo updated.');
    } catch (err) {
      setDashboardError(extractFriendlyError(err, 'Unable to save branding settings.'));
    } finally {
      setSettingsBusy(false);
    }
  };

  // ---------- Completely Separate Administrator Login Page ----------

  if (!authReady || adminCheckLoading || !adminUser) {
    return (
      <div className="min-h-screen bg-navy-950 flex flex-col">
        <div className="flex h-16 items-center justify-between px-6 border-b border-white/10">
          <div className="flex items-center gap-2.5 text-white">
            <BrandMark
              logoUrl={settings.logoUrl}
              companyName={settings.companyName}
              size="sm"
              inverted
            />
            <span className="font-display text-sm font-bold tracking-tight">
              {settings.companyName}
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToEmployeeHome}
            className="text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Back to Website
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-9 shadow-xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-navy-900 text-white">
              <Lock className="h-5 w-5" />
            </div>

            {!authReady || adminCheckLoading ? (
              <div className="mt-6 space-y-3 animate-pulse">
                <div className="h-6 w-48 rounded bg-slate-200" />
                <div className="h-4 w-full rounded bg-slate-100" />
                <div className="h-11 w-full rounded bg-slate-100" />
              </div>
            ) : firebaseUser ? (
              <>
                <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-navy-900">
                  Access restricted
                </h1>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  You are signed in as{' '}
                  <span className="font-semibold text-navy-900">
                    {firebaseUser.email || 'this account'}
                  </span>
                  , which does not have administrator privileges for this portal.
                </p>

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out and switch account
                  </button>
                  <button
                    type="button"
                    onClick={onBackToEmployeeHome}
                    className="flex h-11 w-full items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                  >
                    Return to Employee Portal
                  </button>
                </div>

                <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500 leading-relaxed">
                  Only verified administrators authorised in the database security rules may access incoming anonymous messages.
                </p>
              </>
            ) : (
              <>
                <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-navy-900">
                  Administrator sign in
                </h1>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Sign in with your authorised Google account to review incoming anonymous messages, publish official replies, and manage company branding.
                </p>

                {authError && (
                  <div
                    role="alert"
                    className="mt-5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={handleGoogleSignIn}
                  className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-md bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {authSubmitting ? 'Opening Google Sign-In...' : 'Sign in with Google'}
                </button>

                <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500 leading-relaxed">
                  Public administrator registration is disabled. All dashboard reads and writes are verified server-side by Firestore security rules.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------- Authenticated Executive Dashboard ----------

  const maxCategoryCount = Math.max(1, ...stats.byCategory.map((item) => item.count));
  const maxDepartmentCount = Math.max(1, ...stats.byDepartment.map((item) => item.count));
  const departmentFilterOptions = isDepartmentScoped
    ? MESSAGE_DEPARTMENTS.filter((dept) => adminUser.departments.includes(dept))
    : MESSAGE_DEPARTMENTS;

  return (
    <div className="min-h-screen bg-canvas flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-navy-900 text-slate-200 flex flex-col">
        <div className="p-5 lg:p-6 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <BrandMark
              logoUrl={settings.logoUrl}
              companyName={settings.companyName}
              size="sm"
              inverted
            />
            <span className="font-display text-sm font-bold text-white truncate">
              {settings.companyName}
            </span>
          </div>
          <p className="mt-3 text-xs font-medium text-slate-400">
            {getAdminRoleLabel(adminUser.role)}
          </p>
          <p className="text-sm font-semibold text-white truncate" title={adminUser.email}>
            {adminUser.displayName || adminUser.email}
          </p>
        </div>

        <nav
          aria-label="Administrator sections"
          className="flex flex-row lg:flex-col gap-1 p-3 lg:p-4 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`flex h-10 items-center justify-between gap-2.5 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'messages'
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Inbox className="h-4 w-4 shrink-0" />
              Message Inbox
            </span>
            {stats.awaiting > 0 && (
              <span className="font-mono text-xs text-amber-300 tabular-nums">
                {stats.awaiting}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            Statistics
          </button>
          {canSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('administrators')}
                className={`flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'administrators'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                Administrators
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                Branding &amp; Access
              </button>
            </>
          )}
        </nav>

        <div className="p-3 lg:p-4 lg:mt-auto border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={onBackToEmployeeHome}
            className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            Back to Website
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {notice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {dashboardError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {dashboardError}
          </div>
        )}

        {/* ---------- Message Inbox Tab ---------- */}
        {activeTab === 'messages' && (
          <div className="space-y-5 max-w-5xl">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
                  Incoming anonymous messages
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {canManageMessages
                    ? 'No sender identities or contact details are attached to any submission. Choose Private Reply to respond only to the tracking-key holder, or Public Reply to publish on the shared board.'
                    : 'Read-only Management Viewer access. You can review anonymous messages and statistics, but replies and status changes require an operational administrator role.'}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
                  {stats.awaiting} awaiting · {stats.total} total
                </span>
                <button
                  type="button"
                  onClick={() => void loadDashboardData()}
                  disabled={loadingBoard}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingBoard ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {isDepartmentScoped && (
              <div
                className={`rounded-lg border px-4 py-3 text-sm flex items-start gap-2.5 ${
                  adminUser.departments.length > 0
                    ? 'border-slate-200 bg-slate-50 text-slate-700'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <Building2
                  className={`h-4 w-4 mt-0.5 shrink-0 ${
                    adminUser.departments.length > 0 ? 'text-navy-900' : 'text-amber-700'
                  }`}
                />
                <span>
                  {adminUser.departments.length > 0 ? (
                    <>
                      <span className="font-semibold text-navy-900">Department-scoped access:</span>{' '}
                      Showing only messages assigned to{' '}
                      <span className="font-medium text-navy-900">
                        {adminUser.departments.join(', ')}
                      </span>
                      . Reassigning departments is restricted to Super Administrators.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">No department assigned:</span> Ask a Super
                      Administrator to assign at least one department to your account before
                      messages can appear.
                    </>
                  )}
                </span>
              </div>
            )}

            {/* Filters */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                <div className="relative sm:col-span-2 lg:col-span-6">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search reference number, department, priority, or keyword..."
                    aria-label="Search inbox messages"
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                  />
                </div>

                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  aria-label="Filter by response status"
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 lg:col-span-3 focus:border-accent-600 focus:outline-none"
                >
                  <option value="All">All statuses</option>
                  <option value="Awaiting Response">Awaiting Response</option>
                  <option value="Replied">Replied</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Has Follow-Up">Has Follow-Up</option>
                </select>

                <select
                  value={sort}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSort(next === 'oldest' || next === 'priority' ? next : 'newest');
                  }}
                  aria-label="Sort messages"
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 lg:col-span-3 focus:border-accent-600 focus:outline-none"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="priority">Priority (Urgent first)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  aria-label="Filter by category"
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none"
                >
                  <option value="All">All categories</option>
                  {MESSAGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={filterDepartment}
                  onChange={(e) => setFilterDepartment(e.target.value)}
                  aria-label="Filter by department"
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none"
                >
                  <option value="All">
                    {isDepartmentScoped ? 'All assigned departments' : 'All departments'}
                  </option>
                  {departmentFilterOptions.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>

                <select
                  value={filterPriority}
                  onChange={(e) => setFilterPriority(e.target.value)}
                  aria-label="Filter by priority"
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none"
                >
                  <option value="All">All priorities</option>
                  {MESSAGE_PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {priority} priority
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                  <span className="tabular-nums">
                    Showing {messages.length} of {allMessages.length} messages
                  </span>
                  <button
                    type="button"
                    onClick={resetInboxFilters}
                    className="font-medium text-accent-600 hover:text-navy-900 cursor-pointer"
                  >
                    Clear all filters
                  </button>
                </div>
              )}
            </div>

            {loadingBoard ? (
              <div className="space-y-4">
                {[1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="rounded-xl border border-slate-200 bg-white p-6 animate-pulse space-y-3"
                  >
                    <div className="h-3.5 w-52 rounded bg-slate-200" />
                    <div className="h-5 w-80 max-w-full rounded bg-slate-200" />
                    <div className="h-4 w-full rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
                <Inbox className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-base font-bold text-navy-900">
                  {allMessages.length === 0 ? 'Your inbox is empty' : 'No messages match'}
                </p>
                <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                  {allMessages.length === 0
                    ? 'Anonymous employee submissions will appear here immediately. You can also load 3 example messages to test replying and publication.'
                    : 'Try clearing your search or changing the category and status filters.'}
                </p>
                {allMessages.length === 0 && canManageMessages && (
                  <button
                    type="button"
                    disabled={seedingSamples}
                    onClick={handleSeedSamples}
                    className="mt-5 inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    {seedingSamples ? 'Adding examples...' : 'Load 3 example messages'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg) => {
                  const isReplyOpen = activeReplyMessageId === msg.id;
                  return (
                    <article
                      key={msg.id}
                      className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                    >
                      {/* Message Metadata Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                          <span className="font-mono font-medium text-navy-900 tabular-nums">
                            {msg.referenceNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{msg.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">{msg.department}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatDateTime(msg.submittedAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{msg.publicationStatus}</span>
                          {msg.followUps && msg.followUps.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-navy-900">
                                {msg.followUps.length}{' '}
                                {msg.followUps.length === 1 ? 'follow-up' : 'follow-ups'}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-x-2 text-xs">
                          <span className={getPriorityTextClass(msg.priority)}>
                            {msg.priority}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className={getStatusTextClass(msg.replyStatus)}>
                            {msg.replyStatus}
                          </span>
                        </div>
                      </div>

                      {/* Subject & Full Content */}
                      <div>
                        <h2 className="text-lg font-bold text-navy-900 leading-snug">
                          {msg.subject || 'Anonymous message'}
                        </h2>
                        <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                          {msg.content}
                        </p>
                      </div>

                      {/* Existing Administrator Replies */}
                      {msg.replies.length > 0 && (
                        <div className="space-y-3 border-t border-slate-100 pt-4">
                          <p className="text-xs font-semibold text-slate-500">
                            {msg.replies.length === 1 ? 'Administrator reply' : `Administrator replies (${msg.replies.length})`}
                          </p>
                          {msg.replies.map((reply) => {
                            const isEditing = editingReplyId === reply.id;
                            const isPrivate = reply.visibility === 'Private';
                            return (
                              <div
                                key={reply.id}
                                className={`rounded-lg border p-4 ${
                                  isPrivate
                                    ? 'border-amber-200 bg-amber-50/50'
                                    : 'border-accent-100 bg-accent-50/60'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                                  <span className="inline-flex flex-wrap items-center gap-x-1.5 tabular-nums">
                                    {isPrivate ? (
                                      <Lock className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                                    ) : (
                                      <Globe className="h-3.5 w-3.5 text-accent-600 shrink-0" />
                                    )}
                                    <span
                                      className={`font-semibold ${
                                        isPrivate ? 'text-amber-900' : 'text-navy-900'
                                      }`}
                                    >
                                      {isPrivate ? 'Private reply' : 'Public reply'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatDateTime(reply.repliedAt)}</span>
                                    {reply.updatedAt ? ' · Edited' : ''}
                                  </span>

                                  {canManageMessages && !isEditing && (
                                    <div className="flex flex-wrap items-center gap-3">
                                      <button
                                        type="button"
                                        disabled={replyBusy}
                                        onClick={() => void handleToggleReplyVisibility(msg, reply)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-navy-900 disabled:opacity-60 cursor-pointer"
                                      >
                                        {isPrivate ? (
                                          <>
                                            <Globe className="h-3 w-3" />
                                            Make Public
                                          </>
                                        ) : (
                                          <>
                                            <Lock className="h-3 w-3" />
                                            Make Private
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => startEditReply(reply)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:text-navy-900 cursor-pointer"
                                      >
                                        <Pencil className="h-3 w-3" />
                                        Edit
                                      </button>

                                      {confirmDeleteReplyId === reply.id ? (
                                        <span className="inline-flex items-center gap-2">
                                          <button
                                            type="button"
                                            disabled={replyBusy}
                                            onClick={() => handleDeleteReply(msg, reply.id)}
                                            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                          >
                                            Confirm
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteReplyId(null)}
                                            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteReplyId(reply.id)}
                                          className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {isEditing ? (
                                  <div className="mt-3 space-y-2.5">
                                    <textarea
                                      rows={4}
                                      maxLength={4000}
                                      value={editingReplyText}
                                      onChange={(e) => setEditingReplyText(e.target.value)}
                                      className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingReplyId(null);
                                          setEditingReplyText('');
                                        }}
                                        className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={replyBusy}
                                        onClick={() => handleSaveReplyEdit(msg)}
                                        className="inline-flex h-8 items-center gap-1 rounded-md bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800 cursor-pointer"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        Save changes
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                                    {reply.content}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Anonymous Employee Follow-Ups (private to admins & tracking-key holder) */}
                      {msg.followUps && msg.followUps.length > 0 && (
                        <div className="space-y-3 border-t border-slate-100 pt-4">
                          <p className="text-xs font-semibold text-navy-900 inline-flex items-center gap-1.5">
                            <MessageSquareText className="h-3.5 w-3.5 text-accent-600" />
                            Anonymous employee{' '}
                            {msg.followUps.length === 1
                              ? 'follow-up'
                              : `follow-ups (${msg.followUps.length})`}
                          </p>
                          {msg.followUps.map((followUp) => (
                            <div
                              key={followUp.id}
                              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                            >
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                                <span className="font-semibold text-navy-900">
                                  Employee follow-up
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Private</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {formatDateTime(followUp.sentAt)}
                                </span>
                              </div>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                                {followUp.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Internal Triage Controls (never exposed publicly) */}
                      {canManageMessages && (
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-slate-100 pt-3.5 text-xs">
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor={`dept-select-${msg.id}`}
                              className="font-semibold text-slate-600 whitespace-nowrap"
                            >
                              Department
                            </label>
                            {canSuperAdmin ? (
                              <select
                                id={`dept-select-${msg.id}`}
                                value={msg.department}
                                disabled={replyBusy}
                                onChange={(e) =>
                                  void handleChangeDepartment(
                                    msg,
                                    e.target.value as MessageDepartment,
                                  )
                                }
                                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-900 focus:border-accent-600 focus:outline-none disabled:opacity-60"
                              >
                                {MESSAGE_DEPARTMENTS.map((dept) => (
                                  <option key={dept} value={dept}>
                                    {dept}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-medium text-navy-900">{msg.department}</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <label
                              htmlFor={`priority-select-${msg.id}`}
                              className="font-semibold text-slate-600 whitespace-nowrap"
                            >
                              Priority
                            </label>
                            <select
                              id={`priority-select-${msg.id}`}
                              value={msg.priority}
                              disabled={replyBusy}
                              onChange={(e) =>
                                void handleChangePriority(
                                  msg,
                                  e.target.value as MessagePriority,
                                )
                              }
                              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-900 focus:border-accent-600 focus:outline-none disabled:opacity-60"
                            >
                              {MESSAGE_PRIORITIES.map((priority) => (
                                <option key={priority} value={priority}>
                                  {priority}
                                </option>
                              ))}
                            </select>
                          </div>

                          <span className="text-slate-400 sm:ml-auto">
                            Internal triage — not shown publicly
                          </span>
                        </div>
                      )}

                      {/* Action Bar Under Every Message */}
                      {canManageMessages && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                          <button
                            type="button"
                            onClick={() => handleOpenReplyBox(msg)}
                            className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isReplyOpen
                                ? 'border border-slate-300 bg-white text-navy-900 hover:bg-slate-50'
                                : 'bg-navy-900 text-white hover:bg-navy-800'
                            }`}
                          >
                            <Reply className="h-3.5 w-3.5" />
                            {isReplyOpen ? 'Close Reply Box' : 'Reply to Message'}
                          </button>

                          <button
                            type="button"
                            disabled={replyBusy}
                            onClick={() => handleToggleResolved(msg)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                          >
                            {msg.replyStatus === 'Resolved' ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reopen
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                Mark Resolved
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={replyBusy}
                            onClick={() =>
                              handleChangePublication(
                                msg,
                                msg.publicationStatus === 'Published' ? 'Hidden' : 'Published',
                              )
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                          >
                            {msg.publicationStatus === 'Published' ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5 text-slate-600" />
                                Hide from board
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5 text-blue-700" />
                                Publish on board
                              </>
                            )}
                          </button>

                          {canSuperAdmin &&
                            (confirmDeleteMessageId === msg.id ? (
                              <span className="ml-auto inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={replyBusy}
                                  onClick={() => handleDeleteMessage(msg)}
                                  className="h-9 rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMessageId(null)}
                                  className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMessageId(msg.id)}
                                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            ))}
                        </div>
                      )}

                      {/* Expandable Reply Form */}
                      {isReplyOpen && (
                        <form
                          onSubmit={(e) => handlePublishReply(e, msg)}
                          className="animate-surface-enter rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <span className="text-sm font-semibold text-navy-900">
                              Reply visibility
                            </span>
                            <div
                              role="radiogroup"
                              aria-label="Reply visibility"
                              className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 self-start sm:self-auto"
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={replyVisibility === 'Private'}
                                onClick={() => setReplyVisibility('Private')}
                                className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-xs font-semibold transition-colors cursor-pointer ${
                                  replyVisibility === 'Private'
                                    ? 'bg-amber-600 text-white'
                                    : 'text-slate-600 hover:text-navy-900'
                                }`}
                              >
                                <Lock className="h-3.5 w-3.5" />
                                Private Reply
                              </button>
                              <button
                                type="button"
                                role="radio"
                                aria-checked={replyVisibility === 'Public'}
                                onClick={() => setReplyVisibility('Public')}
                                className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-xs font-semibold transition-colors cursor-pointer ${
                                  replyVisibility === 'Public'
                                    ? 'bg-navy-900 text-white'
                                    : 'text-slate-600 hover:text-navy-900'
                                }`}
                              >
                                <Globe className="h-3.5 w-3.5" />
                                Public Reply
                              </button>
                            </div>
                          </div>

                          <p className="text-xs text-slate-600 leading-relaxed">
                            {replyVisibility === 'Private' ? (
                              msg.receiptHash ? (
                                'Delivered only to the anonymous employee who holds the private tracking key. Does not publish the message on the shared board.'
                              ) : (
                                'Note: This older or sample message has no private tracking key, so a private reply will be stored internally for administrators only.'
                              )
                            ) : (
                              'Publishes both the original anonymous message and this official response to the shared employee message board.'
                            )}
                          </p>

                          <div className="flex items-baseline justify-between">
                            <label
                              htmlFor={`reply-box-${msg.id}`}
                              className="text-xs font-semibold text-navy-900"
                            >
                              {replyVisibility === 'Private'
                                ? 'Private administrator response'
                                : 'Official public response'}
                            </label>
                            <span className="font-mono text-xs text-slate-500 tabular-nums">
                              {replyDraft.length} / 4000
                            </span>
                          </div>
                          <textarea
                            id={`reply-box-${msg.id}`}
                            rows={4}
                            maxLength={4000}
                            autoFocus
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder={
                              replyVisibility === 'Private'
                                ? 'Write a confidential reply visible only with this message’s private tracking key.'
                                : 'Write your official response. Publishing shares the original anonymous message and this reply on the employee message board.'
                            }
                            className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm leading-relaxed text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20 resize-y"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveReplyMessageId(null);
                                setReplyDraft('');
                              }}
                              className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={replyBusy}
                              className={`inline-flex h-10 items-center justify-center gap-2 rounded-md px-5 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap cursor-pointer ${
                                replyVisibility === 'Private'
                                  ? 'bg-amber-700 hover:bg-amber-800'
                                  : 'bg-navy-900 hover:bg-navy-800'
                              }`}
                            >
                              {replyVisibility === 'Private' ? (
                                <Lock className="h-4 w-4" />
                              ) : (
                                <Send className="h-4 w-4" />
                              )}
                              {replyBusy
                                ? 'Sending...'
                                : replyVisibility === 'Private'
                                  ? 'Send Private Reply'
                                  : 'Publish Public Reply'}
                            </button>
                          </div>
                        </form>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ---------- Overview Statistics Tab ---------- */}
        {activeTab === 'overview' && (
          <div className="space-y-6 max-w-5xl">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
                  Dashboard statistics
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {isDepartmentScoped
                    ? `Overview of message volume, priority levels, and statuses across ${adminUser.departments.join(', ') || 'your assigned departments'}.`
                    : 'Overview of anonymous message volume, response statuses, internal priorities, and department assignments.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetInboxFilters();
                  setFilterStatus('Awaiting Response');
                  setActiveTab('messages');
                }}
                className="inline-flex h-10 items-center justify-center rounded-md bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Review awaiting messages
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Total messages</p>
                <p className="mt-2 font-mono text-3xl font-medium text-navy-900 tabular-nums">
                  {stats.total}
                </p>
                <p className="mt-1 text-xs text-slate-500">{stats.published} published</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Awaiting replies</p>
                <p className="mt-2 font-mono text-3xl font-medium text-amber-700 tabular-nums">
                  {stats.awaiting}
                </p>
                <p className="mt-1 text-xs text-slate-500">Need response</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Replied to</p>
                <p className="mt-2 font-mono text-3xl font-medium text-blue-700 tabular-nums">
                  {stats.replied}
                </p>
                <p className="mt-1 text-xs text-slate-500">Published or private replies</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Resolved</p>
                <p className="mt-2 font-mono text-3xl font-medium text-emerald-700 tabular-nums">
                  {stats.resolved}
                </p>
                <p className="mt-1 text-xs text-slate-500">Closed conversations</p>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 gap-4 ${
                isDepartmentScoped ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  resetInboxFilters();
                  setFilterPriority('Urgent');
                  setSort('priority');
                  setActiveTab('messages');
                }}
                className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-red-300 transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500">Urgent priority</p>
                <p className="mt-2 font-mono text-2xl font-medium text-red-700 tabular-nums">
                  {stats.urgent}
                </p>
                <p className="mt-1 text-xs text-slate-500">Select to review urgent queue</p>
              </button>

              <button
                type="button"
                onClick={() => {
                  resetInboxFilters();
                  setFilterPriority('High');
                  setSort('priority');
                  setActiveTab('messages');
                }}
                className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-amber-300 transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500">High priority</p>
                <p className="mt-2 font-mono text-2xl font-medium text-amber-700 tabular-nums">
                  {stats.high}
                </p>
                <p className="mt-1 text-xs text-slate-500">Select to review high-priority queue</p>
              </button>

              {!isDepartmentScoped && (
                <button
                  type="button"
                  onClick={() => {
                    resetInboxFilters();
                    setFilterDepartment('Unassigned');
                    setActiveTab('messages');
                  }}
                  className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-navy-800/40 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-500">Unassigned department</p>
                  <p className="mt-2 font-mono text-2xl font-medium text-navy-900 tabular-nums">
                    {stats.unassigned}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Waiting to be routed to a team</p>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-navy-900">Messages received by category</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Select any category to filter the message inbox.
                </p>

                <div className="mt-5 space-y-4">
                  {stats.byCategory.map((row) => {
                    const percent =
                      stats.total > 0 ? Math.round((row.count / stats.total) * 100) : 0;
                    const barWidth = Math.round((row.count / maxCategoryCount) * 100);
                    return (
                      <button
                        key={row.category}
                        type="button"
                        onClick={() => {
                          resetInboxFilters();
                          setFilterCategory(row.category);
                          setActiveTab('messages');
                        }}
                        className="block w-full text-left group cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-800 group-hover:text-accent-600 transition-colors">
                            {row.category}
                          </span>
                          <span className="font-mono text-xs text-slate-600 tabular-nums">
                            {row.count} ({percent}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-navy-800 group-hover:bg-accent-600 transition-all duration-200"
                            style={{ width: `${row.count > 0 ? Math.max(barWidth, 4) : 0}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-navy-900">Messages by department</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Select any department to filter the message inbox.
                </p>

                <div className="mt-5 space-y-4">
                  {stats.byDepartment
                    .filter((row) =>
                      isDepartmentScoped ? adminUser.departments.includes(row.department) : true,
                    )
                    .map((row) => {
                      const percent =
                        stats.total > 0 ? Math.round((row.count / stats.total) * 100) : 0;
                      const barWidth = Math.round((row.count / maxDepartmentCount) * 100);
                      return (
                        <button
                          key={row.department}
                          type="button"
                          onClick={() => {
                            resetInboxFilters();
                            setFilterDepartment(row.department);
                            setActiveTab('messages');
                          }}
                          className="block w-full text-left group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-slate-800 group-hover:text-accent-600 transition-colors">
                              {row.department}
                            </span>
                            <span className="font-mono text-xs text-slate-600 tabular-nums">
                              {row.count} ({percent}%)
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-accent-600 group-hover:bg-navy-900 transition-all duration-200"
                              style={{ width: `${row.count > 0 ? Math.max(barWidth, 4) : 0}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ---------- Administrators & Roles Tab ---------- */}
        {activeTab === 'administrators' && canSuperAdmin && (
          <AdminManagementPanel currentAdmin={adminUser} onNotice={showNotice} />
        )}

        {/* ---------- Branding & Access Tab ---------- */}
        {activeTab === 'settings' && canSuperAdmin && (
          <div className="space-y-6 max-w-3xl">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
                Branding and access
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Update the company name and logo displayed across the portal and review administrator authentication details.
              </p>
            </div>

            <form
              onSubmit={handleSaveBranding}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <h2 className="text-base font-bold text-navy-900">Company name and logo</h2>

              <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <BrandMark
                  logoUrl={logoUrlInput.trim() ? logoUrlInput.trim() : brandLogo}
                  companyName={brandName || 'Speak Freely'}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-navy-900 truncate">
                    {brandName || 'Speak Freely'}
                  </p>
                  <p className="text-xs text-slate-500">Live header preview</p>
                </div>
              </div>

              <div>
                <label htmlFor="company-name" className="block text-sm font-semibold text-navy-900">
                  Company or platform name
                </label>
                <input
                  id="company-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                />
              </div>

              <div className="space-y-3">
                <label htmlFor="logo-url" className="block text-sm font-semibold text-navy-900">
                  Logo image
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    Upload PNG, JPG, or WebP
                  </button>
                  {(brandLogo || logoUrlInput) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBrandLogo(null);
                        setLogoUrlInput('');
                      }}
                      className="h-10 rounded-md px-3 text-sm font-medium text-slate-600 hover:text-navy-900 cursor-pointer"
                    >
                      Reset to default icon
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-500">Or paste an image URL (max 300 KB for uploads):</p>
                <input
                  id="logo-url"
                  type="url"
                  value={logoUrlInput}
                  onChange={(e) => setLogoUrlInput(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3.5 text-sm text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={settingsBusy}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-navy-900 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60 cursor-pointer"
                >
                  {settingsBusy ? 'Saving...' : 'Save branding'}
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-navy-900">Administrator authentication</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                This portal uses Google Sign-In managed by Firebase Authentication rather than local passwords. Your account password and multi-factor security are controlled directly through your Google account.
              </p>
              <div className="border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1">
                <p>
                  <span className="font-semibold text-navy-900">Signed in account:</span>{' '}
                  <span className="font-mono">{adminUser.email}</span> ({getAdminRoleLabel(adminUser.role)})
                </p>
                <p>
                  <span className="font-semibold text-navy-900">Primary authorised emails:</span>{' '}
                  <span className="font-mono">{PRIMARY_BOOTSTRAPPED_ADMINS.join(', ')}</span>
                </p>
                <p className="pt-1 text-slate-500">
                  To invite additional administrators or review role status, open the Administrators tab.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
