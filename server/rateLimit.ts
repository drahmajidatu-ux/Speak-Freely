import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

// Ephemeral in-memory salt regenerated on every boot.
// Buckets are never persisted, logged, or exposed to administrators.
const EPHEMERAL_SALT = crypto.randomBytes(32);

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

// Periodically prune expired buckets to avoid memory growth
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets.entries()) {
    if (now >= bucket.resetAt) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

function deriveEphemeralKey(scope: string, req: Request): string {
  // Derive an irreversible short-lived hash strictly for abuse throttling
  const raw = req.ip || req.socket?.remoteAddress || 'local';
  const hmac = crypto.createHmac('sha256', EPHEMERAL_SALT);
  hmac.update(`${scope}:${raw}`);
  return hmac.digest('hex');
}

export function createRateLimiter(options: {
  scope: string;
  windowMs: number;
  maxRequests: number;
  message: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = deriveEphemeralKey(options.scope, req);
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({ error: options.message });
      return;
    }

    existing.count += 1;
    next();
  };
}
