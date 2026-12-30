import type { MessagePriority, ReplyStatus } from '../types.ts';

export function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getStatusTextClass(status: ReplyStatus): string {
  switch (status) {
    case 'Resolved':
      return 'text-emerald-700 font-semibold';
    case 'Replied':
      return 'text-blue-700 font-semibold';
    default:
      return 'text-amber-700 font-semibold';
  }
}

export function getPriorityTextClass(priority: MessagePriority): string {
  switch (priority) {
    case 'Urgent':
      return 'text-red-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-semibold';
    case 'Low':
      return 'text-slate-400 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}

export function getSafeLogoSrc(logoUrl: string | null): string | null {
  if (!logoUrl) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(logoUrl)) {
    return logoUrl;
  }
  try {
    const parsed = new URL(logoUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}
