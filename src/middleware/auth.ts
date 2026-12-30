import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { isPostgresConfigured, upsertLocalUser } from '../server/local-store.ts';

export type DbUser = typeof users.$inferSelect;

export interface VerifiedAuthIdentity {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  email_verified?: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: VerifiedAuthIdentity;
  dbUser?: DbUser;
}

const DEFAULT_ADMIN_EMAIL = 'draunzerkai1119@gmail.com';
const LOCAL_TOKEN_PREFIX = 'local:';

function getSessionSecret(): string {
  return (
    process.env['LOCAL_AUTH_SECRET'] ||
    process.env['GROQ_API_KEY'] ||
    process.env['VITE_FIREBASE_API_KEY'] ||
    firebaseConfig.apiKey ||
    'briefready-local-session-secret'
  );
}

export function createLocalSessionToken(identity: {
  uid: string;
  email: string;
  name: string;
  email_verified?: boolean;
}): string {
  const payload = {
    uid: identity.uid,
    email: identity.email,
    name: identity.name,
    email_verified: identity.email_verified ?? true,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  return `${LOCAL_TOKEN_PREFIX}${encoded}.${sig}`;
}

function verifyLocalSessionToken(token: string): VerifiedAuthIdentity | null {
  if (!token.startsWith(LOCAL_TOKEN_PREFIX)) return null;
  const raw = token.slice(LOCAL_TOKEN_PREFIX.length);
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      uid?: string;
      email?: string;
      name?: string;
      email_verified?: boolean;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return {
      uid: parsed.uid,
      email: parsed.email ?? '',
      name: parsed.name ?? '',
      email_verified: Boolean(parsed.email_verified),
    };
  } catch {
    return null;
  }
}

async function verifyFirebaseTokenWithApiKey(token: string): Promise<VerifiedAuthIdentity | null> {
  const apiKey = process.env['VITE_FIREBASE_API_KEY'] || firebaseConfig.apiKey;
  if (!apiKey) return null;
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      displayName?: string;
      photoUrl?: string;
      emailVerified?: boolean;
    }>;
  };
  const u = json.users?.[0];
  if (!u?.localId) return null;
  return {
    uid: u.localId,
    email: u.email ?? '',
    name: u.displayName ?? '',
    picture: u.photoUrl ?? '',
    email_verified: Boolean(u.emailVerified),
  };
}

export async function verifyAuthToken(token: string): Promise<VerifiedAuthIdentity> {
  const local = verifyLocalSessionToken(token);
  if (local) return local;

  try {
    const decoded: DecodedIdToken = await adminAuth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
      email_verified: decoded.email_verified,
    };
  } catch (adminErr) {
    // Fallback to Firebase Auth REST API lookup using the configured Firebase API key
    const restVerified = await verifyFirebaseTokenWithApiKey(token).catch(() => null);
    if (restVerified) return restVerified;
    throw adminErr;
  }
}

export function isAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const configured = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return normalized === DEFAULT_ADMIN_EMAIL || configured.includes(normalized);
}

export async function syncFirebaseUser(decoded: VerifiedAuthIdentity): Promise<DbUser> {
  const email = decoded.email ?? '';
  const displayName = decoded.name ?? '';
  const photoUrl = decoded.picture ?? '';
  const emailVerified = Boolean(decoded.email_verified);
  const adminMatch = isAdminEmail(email);

  if (!isPostgresConfigured()) {
    const local = upsertLocalUser({
      uid: decoded.uid,
      email,
      displayName,
      photoUrl,
      emailVerified,
      isAdmin: adminMatch,
    });
    return {
      ...local,
      createdAt: new Date(local.createdAt),
      updatedAt: new Date(local.updatedAt),
    };
  }

  try {
    const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      const nextRole =
        current.role === 'unassigned' && adminMatch
          ? 'admin'
          : current.role;
      const updated = await db
        .update(users)
        .set({
          email: email || current.email,
          displayName: current.displayName || displayName,
          photoUrl: current.photoUrl || photoUrl,
          emailVerified: emailVerified || current.emailVerified,
          role: nextRole,
          updatedAt: new Date(),
        })
        .where(eq(users.id, current.id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        displayName,
        photoUrl,
        emailVerified,
        role: adminMatch ? 'admin' : 'unassigned',
        status: 'active',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || '',
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to sync authenticated user:', error);
    throw new Error('Unable to verify account state. Please try again.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  let decoded: VerifiedAuthIdentity;
  try {
    decoded = await verifyAuthToken(token);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : 'unknown';
    console.error(`Token verification failed (${code}):`, error);
    res.status(401).json({
      error: `Invalid or expired session (${code}). Please sign in again.`,
    });
    return;
  }

  try {
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUser(decoded);
    if (dbUser.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Account sync failed:', error);
    res.status(500).json({ error: 'Unable to sync your account right now. Please try again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await verifyAuthToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
  } catch {
    // Proceed unauthenticated for public endpoints
  }
  next();
};

export const requireRole = (allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const effectiveIsAdmin = req.dbUser.role === 'admin' || isAdminEmail(req.dbUser.email);
    if (allowedRoles.includes(req.dbUser.role) || (allowedRoles.includes('admin') && effectiveIsAdmin)) {
      next();
      return;
    }
    res.status(403).json({ error: 'You do not have permission to access this resource.' });
  };
};
