import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

const DEFAULT_ADMIN_EMAIL = 'draunzerkai1119@gmail.com';

export function isAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const configured = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return normalized === DEFAULT_ADMIN_EMAIL || configured.includes(normalized);
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = decoded.email ?? '';
  const displayName = decoded.name ?? '';
  const photoUrl = decoded.picture ?? '';
  const emailVerified = Boolean(decoded.email_verified);
  const adminMatch = isAdminEmail(email);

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

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUser(decoded);
    if (dbUser.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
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
    const decoded = await adminAuth.verifyIdToken(token);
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
