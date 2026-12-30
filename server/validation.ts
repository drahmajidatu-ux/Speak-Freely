import crypto from 'node:crypto';

export const MESSAGE_CATEGORIES = [
  'Complaints',
  'Suggestions',
  'Workplace concerns',
  'Questions for the boss',
  'Appreciation',
  'General feedback',
] as const;

export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];

export const REPLY_STATUSES = [
  'Awaiting Response',
  'Replied',
  'Resolved',
] as const;

export type ReplyStatus = (typeof REPLY_STATUSES)[number];

export const PUBLICATION_STATUSES = [
  'Pending Review',
  'Published',
  'Hidden',
] as const;

export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export function isValidCategory(value: unknown): value is MessageCategory {
  return typeof value === 'string' && (MESSAGE_CATEGORIES as readonly string[]).includes(value);
}

export function isValidReplyStatus(value: unknown): value is ReplyStatus {
  return typeof value === 'string' && (REPLY_STATUSES as readonly string[]).includes(value);
}

export function isValidPublicationStatus(value: unknown): value is PublicationStatus {
  return (
    typeof value === 'string' &&
    (PUBLICATION_STATUSES as readonly string[]).includes(value)
  );
}

export function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  // Strip null bytes and normalize line endings without mutating legitimate prose
  return value.replace(/\0/g, '').replace(/\r\n/g, '\n').trim().slice(0, maxLength);
}

export function isValidReferenceNumber(value: string): boolean {
  return /^SF-\d{4}-[A-Z0-9]{6}$/.test(value.trim().toUpperCase());
}

export function generateReferenceNumber(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const year = new Date().getUTCFullYear();
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = crypto.randomInt(0, alphabet.length);
    code += alphabet[idx];
  }
  return `SF-${year}-${code}`;
}

export function validateLogoUrl(value: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === '') {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Logo must be a valid image URL or uploaded image.' };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }

  // Allow compact raster data URIs (explicitly disallow SVG data URIs to avoid embedded scripts)
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 450_000) {
      return { ok: false, error: 'Uploaded logo is too large. Please choose an image under 300 KB.' };
    }
    return { ok: true, value: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Logo URL must begin with https:// or http://.' };
    }
    if (trimmed.length > 500) {
      return { ok: false, error: 'Logo URL is too long.' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Please provide a valid https:// image URL or upload a PNG, JPG, or WebP file.' };
  }
}

export function validateUsername(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Username is required.' };
  }
  const cleaned = value.trim().toLowerCase();
  if (!cleaned) {
    return { ok: false, error: 'Username is required.' };
  }
  if (cleaned.length > 100) {
    return { ok: false, error: 'Username must be 100 characters or fewer.' };
  }
  return { ok: true, value: cleaned };
}

export function validatePassword(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (!/^[A-Za-z0-9._-]{8,12}$/.test(value)) {
    return {
      ok: false,
      error: 'Password must be 8–12 characters and only contain letters, numbers, dots (.), hyphens (-), or underscores (_).',
    };
  }
  const typeCount = [
    /[A-Za-z]/.test(value),
    /[0-9]/.test(value),
    /\./.test(value),
    /-/.test(value),
    /_/.test(value),
  ].filter(Boolean).length;

  if (typeCount < 2) {
    return {
      ok: false,
      error: 'Include at least two of the following in your password: letters, numbers, dots (.), hyphens (-), or underscores (_).',
    };
  }
  return { ok: true, value };
}

export function sanitizePositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}
