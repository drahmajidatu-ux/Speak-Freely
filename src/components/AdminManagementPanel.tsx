import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  MailPlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  DEPARTMENT_OPTIONS,
  PRIMARY_BOOTSTRAPPED_ADMINS,
  createAdminInvite,
  deleteAdminInvite,
  extractFriendlyError,
  fetchAdminInvites,
  fetchAdminRecords,
  getAdminRoleLabel,
  isPrimaryBootstrappedAdmin,
  isSuperAdminRole,
  removeAdminRecord,
  revokeAdminInvite,
  updateAdminRecord,
} from '../lib/firestore-data.ts';
import { formatDateTime } from '../lib/format.ts';
import type { AdminInvite, AdminRecord, AdminRoleType, AdminUser } from '../types.ts';

interface AdminManagementPanelProps {
  currentAdmin: AdminUser;
  onNotice: (text: string) => void;
}

const ASSIGNABLE_ROLES: { value: AdminRoleType; label: string; description: string }[] = [
  {
    value: 'SUPER_ADMIN',
    label: 'Super Admin',
    description: 'Full access to messages, branding, permanent deletion, and administrator management.',
  },
  {
    value: 'DEPARTMENT_ADMIN',
    label: 'Department Admin',
    description: 'Can read, reply, update priority, resolve, and publish messages assigned to their department(s).',
  },
  {
    value: 'MANAGEMENT_VIEWER',
    label: 'Management Viewer',
    description: 'Read-only access to inbox messages and dashboard statistics.',
  },
];

function getInviteStatusClass(status: AdminInvite['status']): string {
  switch (status) {
    case 'Pending':
      return 'text-amber-700 font-semibold';
    case 'Claimed':
      return 'text-emerald-700 font-semibold';
    default:
      return 'text-slate-500 font-medium';
  }
}

export function AdminManagementPanel({ currentAdmin, onNotice }: AdminManagementPanelProps) {
  const canManageAdmins = isSuperAdminRole(currentAdmin.role);

  const [records, setRecords] = useState<AdminRecord[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRoleType>('DEPARTMENT_ADMIN');
  const [inviteDepartments, setInviteDepartments] = useState<string[]>([]);

  // Row edit / inline delete confirmation state
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AdminRoleType>('SUPER_ADMIN');
  const [editDepartments, setEditDepartments] = useState<string[]>([]);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [confirmDeleteInviteEmail, setConfirmDeleteInviteEmail] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!canManageAdmins) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedRecords, loadedInvites] = await Promise.all([
        fetchAdminRecords(),
        fetchAdminInvites(),
      ]);
      setRecords(loadedRecords);
      setInvites(loadedInvites);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to load administrator records.'));
    } finally {
      setLoading(false);
    }
  }, [canManageAdmins]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSuperAdminCount = useMemo(
    () =>
      records.filter(
        (record) => record.status === 'Active' && isSuperAdminRole(record.role),
      ).length,
    [records],
  );

  const primaryStatuses = useMemo(() => {
    return PRIMARY_BOOTSTRAPPED_ADMINS.map((email) => {
      const record = records.find((item) => item.email.trim().toLowerCase() === email) ?? null;
      return { email, record };
    });
  }, [records]);

  if (!canManageAdmins) {
    return (
      <div className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-navy-900">
          Administrators
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Only Super Administrators can view or manage administrator accounts and invitations.
        </p>
      </div>
    );
  }

  const toggleDepartment = (
    list: string[],
    dept: string,
    setter: (next: string[]) => void,
  ) => {
    if (list.includes(dept)) {
      setter(list.filter((item) => item !== dept));
    } else {
      setter([...list, dept]);
    }
  };

  const handleInviteSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await createAdminInvite({
        email: inviteEmail,
        role: inviteRole,
        departments: inviteRole === 'DEPARTMENT_ADMIN' ? inviteDepartments : [],
        invitedBy: currentAdmin.email,
      });
      setInvites((prev) => [
        created,
        ...prev.filter((item) => item.email !== created.email),
      ]);
      setInviteEmail('');
      setInviteDepartments([]);
      setInviteRole('DEPARTMENT_ADMIN');
      onNotice(`Invitation saved for ${created.email}.`);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to create administrator invitation.'));
    } finally {
      setBusy(false);
    }
  };

  const startEditRecord = (record: AdminRecord) => {
    setEditingUid(record.uid);
    setEditRole(record.role === 'ADMINISTRATOR' ? 'SUPER_ADMIN' : record.role);
    setEditDepartments(record.departments);
    setConfirmRemoveUid(null);
    setError(null);
  };

  const handleSaveRecordEdit = async (record: AdminRecord) => {
    setError(null);
    setBusy(true);
    try {
      const updated = await updateAdminRecord(
        record,
        {
          role: editRole,
          status: record.status,
          departments: editRole === 'DEPARTMENT_ADMIN' ? editDepartments : [],
        },
        activeSuperAdminCount,
      );
      setRecords((prev) => prev.map((item) => (item.uid === updated.uid ? updated : item)));
      setEditingUid(null);
      onNotice(`Updated permissions for ${record.email || record.uid}.`);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to update administrator role.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspend = async (record: AdminRecord) => {
    const nextStatus = record.status === 'Active' ? 'Suspended' : 'Active';
    setError(null);
    setBusy(true);
    try {
      const updated = await updateAdminRecord(
        record,
        {
          role: record.role,
          status: nextStatus,
          departments: record.departments,
        },
        activeSuperAdminCount,
      );
      setRecords((prev) => prev.map((item) => (item.uid === updated.uid ? updated : item)));
      onNotice(
        nextStatus === 'Suspended'
          ? `Suspended access for ${record.email || record.uid}.`
          : `Reactivated access for ${record.email || record.uid}.`,
      );
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to update account status.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRecord = async (record: AdminRecord) => {
    setError(null);
    setBusy(true);
    try {
      await removeAdminRecord(record, activeSuperAdminCount);
      setRecords((prev) => prev.filter((item) => item.uid !== record.uid));
      setConfirmRemoveUid(null);
      onNotice(`Removed administrator record for ${record.email || record.uid}.`);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to remove administrator record.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (email: string) => {
    setError(null);
    setBusy(true);
    try {
      await revokeAdminInvite(email);
      setInvites((prev) =>
        prev.map((item) => (item.email === email ? { ...item, status: 'Revoked' } : item)),
      );
      onNotice(`Revoked invitation for ${email}.`);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to revoke invitation.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteInvite = async (email: string) => {
    setError(null);
    setBusy(true);
    try {
      await deleteAdminInvite(email);
      setInvites((prev) => prev.filter((item) => item.email !== email));
      setConfirmDeleteInviteEmail(null);
      onNotice(`Deleted invitation record for ${email}.`);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to delete invitation.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
            Administrators and roles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage authorised Google accounts, role permissions, and invitations. Public administrator registration is disabled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Primary Authorised Super Administrators */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-navy-900">
              Primary Super Administrators
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Both accounts are simultaneously authorised with full Super Admin access and protected against deletion, demotion, or suspension.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {primaryStatuses.map(({ email, record }) => (
            <div
              key={email}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3.5"
            >
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium text-navy-900 truncate">{email}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {record ? (
                    <>
                      Super Admin · Active · UID registered (
                      <span className="font-mono">{record.uid.slice(0, 10)}...</span>)
                    </>
                  ) : (
                    'Authorised via security rules · Awaiting first Google Sign-In to register UID'
                  )}
                </p>
              </div>
              <span
                className={`text-xs shrink-0 ${
                  record ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'
                }`}
              >
                {record ? 'Registered' : 'Awaiting sign-in'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Registered Administrator Accounts */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-navy-900">Registered accounts</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {records.length} registered · {activeSuperAdminCount} active Super{' '}
              {activeSuperAdminCount === 1 ? 'Admin' : 'Admins'}
            </p>
          </div>
        </div>

        {loading && records.length === 0 ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-14 rounded-lg bg-slate-100" />
            <div className="h-14 rounded-lg bg-slate-100" />
          </div>
        ) : records.length === 0 ? (
          <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">
            No administrator UID documents have been registered yet. Once an authorised account signs in, it appears here automatically.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {records.map((record) => {
              const isPrimary = isPrimaryBootstrappedAdmin(record.email);
              const isEditing = editingUid === record.uid;
              const isLastActiveSuper =
                record.status === 'Active' &&
                isSuperAdminRole(record.role) &&
                activeSuperAdminCount <= 1;

              return (
                <div key={record.uid} className="py-4 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy-900 truncate">
                        {record.displayName || record.email || record.uid}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono">{record.email || 'No email recorded'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getAdminRoleLabel(record.role)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            record.status === 'Active'
                              ? 'text-emerald-700 font-medium'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {record.status}
                        </span>
                        {isPrimary && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-navy-800 font-medium">Protected primary</span>
                          </>
                        )}
                      </p>
                      {record.departments.length > 0 && (
                        <p className="mt-1 text-xs text-slate-500">
                          Departments: {record.departments.join(', ')}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-slate-400 font-mono">
                        UID: {record.uid} · Added {formatDateTime(record.createdAt)}
                      </p>
                    </div>

                    {!isPrimary && !isEditing && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditRecord(record)}
                          className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                        >
                          Edit role
                        </button>
                        <button
                          type="button"
                          disabled={busy || (isLastActiveSuper && record.status === 'Active')}
                          onClick={() => void handleToggleSuspend(record)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          {record.status === 'Active' ? (
                            <>
                              <UserX className="h-3.5 w-3.5 text-amber-700" />
                              Suspend
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                              Activate
                            </>
                          )}
                        </button>
                        {confirmRemoveUid === record.uid ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveRecord(record)}
                              className="h-8 rounded-md bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveUid(null)}
                              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || isLastActiveSuper}
                            onClick={() => setConfirmRemoveUid(record.uid)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`edit-role-${record.uid}`}
                            className="block text-xs font-semibold text-navy-900"
                          >
                            Role
                          </label>
                          <select
                            id={`edit-role-${record.uid}`}
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as AdminRoleType)}
                            className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                          >
                            {ASSIGNABLE_ROLES.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {editRole === 'DEPARTMENT_ADMIN' && (
                        <div>
                          <p className="text-xs font-semibold text-navy-900">Departments</p>
                          <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {DEPARTMENT_OPTIONS.map((dept) => (
                              <label
                                key={dept}
                                className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={editDepartments.includes(dept)}
                                  onChange={() =>
                                    toggleDepartment(editDepartments, dept, setEditDepartments)
                                  }
                                  className="rounded border-slate-300 text-navy-900"
                                />
                                {dept}
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingUid(null)}
                          className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveRecordEdit(record)}
                          className="inline-flex h-8 items-center gap-1 rounded-md bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Save changes
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Invite New Administrator */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-navy-900">
            <MailPlus className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-navy-900">Invite administrator</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Pre-authorise a Google account by email. When they sign in at <span className="font-mono">/admin</span> with a verified email, their account claims the exact role assigned below.
            </p>
          </div>
        </div>

        <form onSubmit={handleInviteSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label
                htmlFor="invite-email"
                className="block text-xs font-semibold text-navy-900"
              >
                Google email address
              </label>
              <input
                id="invite-email"
                type="email"
                required
                maxLength={254}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="name@example.com"
                className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
              />
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="invite-role"
                className="block text-xs font-semibold text-navy-900"
              >
                Assigned role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as AdminRoleType)}
                className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none"
              >
                {ASSIGNABLE_ROLES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            {ASSIGNABLE_ROLES.find((item) => item.value === inviteRole)?.description}
          </p>

          {inviteRole === 'DEPARTMENT_ADMIN' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold text-navy-900">
                Assign departments (select at least one)
              </p>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DEPARTMENT_OPTIONS.map((dept) => (
                  <label
                    key={dept}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={inviteDepartments.includes(dept)}
                      onChange={() =>
                        toggleDepartment(inviteDepartments, dept, setInviteDepartments)
                      }
                      className="rounded border-slate-300 text-navy-900"
                    />
                    {dept}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-900 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60 cursor-pointer"
            >
              <MailPlus className="h-4 w-4" />
              {busy ? 'Saving...' : 'Create invitation'}
            </button>
          </div>
        </form>

        {/* Invitations List */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h3 className="text-sm font-bold text-navy-900">Invitations ({invites.length})</h3>
          {invites.length === 0 ? (
            <p className="text-xs text-slate-500">No additional invitations created yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {invites.map((invite) => (
                <div
                  key={invite.email}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm text-navy-900 truncate">{invite.email}</p>
                    <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{getAdminRoleLabel(invite.role)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={getInviteStatusClass(invite.status)}>{invite.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>Invited by {invite.invitedBy || 'Super Admin'}</span>
                      {invite.departments.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{invite.departments.join(', ')}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {invite.status === 'Pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeInvite(invite.email)}
                        className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}

                    {confirmDeleteInviteEmail === invite.email ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteInvite(invite.email)}
                          className="h-8 rounded-md bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteInviteEmail(null)}
                          className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteInviteEmail(invite.email)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
