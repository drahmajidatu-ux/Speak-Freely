export const MESSAGE_CATEGORIES = [
  'Complaints',
  'Suggestions',
  'Workplace concerns',
  'Questions for the boss',
  'Appreciation',
  'General feedback',
] as const;

export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];

export const MESSAGE_DEPARTMENTS = [
  'Unassigned',
  'Human Resources',
  'Finance',
  'Operations',
  'Production',
  'Sales and Marketing',
  'Management',
] as const;

export type MessageDepartment = (typeof MESSAGE_DEPARTMENTS)[number];

export const MESSAGE_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;

export type MessagePriority = (typeof MESSAGE_PRIORITIES)[number];

export type ReplyStatus = 'Awaiting Response' | 'Replied' | 'Resolved';

export type PublicationStatus = 'Pending Review' | 'Published' | 'Hidden';

export type ReplyVisibility = 'Public' | 'Private';

export interface ReplyItem {
  id: string;
  messageId: string;
  content: string;
  repliedAt: string;
  updatedAt: string | null;
  publicationStatus: 'Published' | 'Hidden';
  visibility: ReplyVisibility;
  adminUid?: string;
}

export interface FollowUpItem {
  id: string;
  referenceNumber: string;
  content: string;
  sentAt: string;
  sender: 'Employee';
}

export interface FeedbackMessage {
  id: string;
  referenceNumber: string;
  subject: string;
  content: string;
  category: MessageCategory;
  submittedAt: string;
  replyStatus: ReplyStatus;
  publicationStatus: PublicationStatus;
  replyCount: number;
  latestReplyAt: string | null;
  receiptHash?: string | null;
  department: MessageDepartment;
  priority: MessagePriority;
  replies: ReplyItem[];
  followUps?: FollowUpItem[];
}

export interface MessageStatusSummary {
  referenceNumber: string;
  category: MessageCategory;
  submittedAt: string;
  replyStatus: ReplyStatus;
  publicationStatus: PublicationStatus;
  replyCount: number;
  latestReplyAt: string | null;
}

export type MessageTrackingResult =
  | {
      kind: 'published';
      message: FeedbackMessage;
      privateReplies: ReplyItem[];
      followUps: FollowUpItem[];
      canFollowUp: boolean;
    }
  | {
      kind: 'status-only';
      status: MessageStatusSummary;
      privateReplies: ReplyItem[];
      followUps: FollowUpItem[];
      canFollowUp: boolean;
    };

export interface CompanySettings {
  companyName: string;
  logoUrl: string | null;
  updatedAt: string;
}

export interface DashboardStats {
  total: number;
  awaiting: number;
  replied: number;
  resolved: number;
  published: number;
  urgent: number;
  high: number;
  unassigned: number;
  byCategory: { category: MessageCategory; count: number }[];
  byDepartment: { department: MessageDepartment; count: number }[];
}

export type AdminRoleType =
  | 'SUPER_ADMIN'
  | 'ADMINISTRATOR'
  | 'DEPARTMENT_ADMIN'
  | 'MANAGEMENT_VIEWER';

export type AdminAccountStatus = 'Active' | 'Suspended';

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string | null;
  role: AdminRoleType;
  status: AdminAccountStatus;
  departments: string[];
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string | null;
  role: AdminRoleType;
  status: AdminAccountStatus;
  departments: string[];
  createdAt: string;
  updatedAt: string | null;
  invitedBy: string | null;
}

export interface AdminInvite {
  email: string;
  role: AdminRoleType;
  departments: string[];
  status: 'Pending' | 'Claimed' | 'Revoked';
  createdAt: string;
  invitedBy: string;
  claimedByUid: string | null;
  claimedAt: string | null;
}

export type AppView = 'home' | 'send' | 'board' | 'track' | 'admin';
