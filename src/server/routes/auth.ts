import { Router } from 'express';
import crypto from 'crypto';
import { eq, desc, and } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  customerProfiles,
  freelancerPortfolios,
  freelancerProfiles,
  users,
} from '../../db/schema.ts';
import {
  createLocalSessionToken,
  isAdminEmail,
  requireAuth,
  requireRole,
  syncFirebaseUser,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  addLocalPortfolio,
  deleteLocalPortfolio,
  getLocalCustomerProfile,
  getLocalFreelancerProfile,
  isPostgresConfigured,
  listLocalPortfolios,
  updateLocalUserRole,
  upsertLocalCustomerProfile,
  upsertLocalFreelancerProfile,
} from '../local-store.ts';

export const authRouter = Router();

const MAX_IMAGE_DATA_URL_LEN = 4_500_000;

function isSafeUrl(val: string): boolean {
  if (!val) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidImageDataUrl(val: string): boolean {
  if (!val) return true;
  if (val.length > MAX_IMAGE_DATA_URL_LEN) return false;
  return (
    val.startsWith('data:image/png;base64,') ||
    val.startsWith('data:image/jpeg;base64,') ||
    val.startsWith('data:image/webp;base64,') ||
    isSafeUrl(val)
  );
}

// Local instant session sign-in (works offline or when Firebase domain/provider is not configured yet)
authRouter.post('/auth/local-login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email().max(160),
      fullName: z.string().trim().min(1).max(120).optional(),
      role: z.enum(['customer', 'freelancer']).default('customer'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const displayName = parsed.data.fullName?.trim() || email.split('@')[0] || 'User';
    const uid = `local-${crypto.createHash('sha256').update(email).digest('hex').slice(0, 24)}`;

    const dbUser = await syncFirebaseUser({
      uid,
      email,
      name: displayName,
      email_verified: true,
    });

    if (dbUser.role === 'unassigned') {
      if (!isPostgresConfigured()) {
        updateLocalUserRole(dbUser.id, parsed.data.role, displayName);
      } else {
        await db
          .update(users)
          .set({ role: parsed.data.role, displayName, updatedAt: new Date() })
          .where(eq(users.id, dbUser.id));
      }
    }

    const token = createLocalSessionToken({
      uid,
      email,
      name: displayName,
      email_verified: true,
    });

    res.json({
      token,
      user: {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        displayName: dbUser.displayName || displayName,
        photoUrl: dbUser.photoUrl,
        role: dbUser.role === 'unassigned' ? parsed.data.role : dbUser.role,
        isAdmin: dbUser.role === 'admin' || isAdminEmail(dbUser.email),
        emailVerified: true,
        status: dbUser.status,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/local-login failed:', error);
    res.status(500).json({ error: 'Unable to start local session.' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (!isPostgresConfigured()) {
      const customerProfile = getLocalCustomerProfile(user.id);
      const freelancerProfile = getLocalFreelancerProfile(user.id);
      const portfolios = listLocalPortfolios(user.id);
      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          role: user.role,
          isAdmin: user.role === 'admin' || isAdminEmail(user.email),
          emailVerified: user.emailVerified || Boolean(req.firebaseUser?.email_verified),
          status: user.status,
        },
        customerProfile,
        freelancerProfile,
        portfolios,
      });
      return;
    }
    const [customerProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, user.id))
      .limit(1);
    const [freelancerProfile] = await db
      .select()
      .from(freelancerProfiles)
      .where(eq(freelancerProfiles.userId, user.id))
      .limit(1);
    const portfolios = await db
      .select()
      .from(freelancerPortfolios)
      .where(eq(freelancerPortfolios.freelancerUserId, user.id))
      .orderBy(desc(freelancerPortfolios.createdAt));

    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
        role: user.role,
        isAdmin: user.role === 'admin' || isAdminEmail(user.email),
        emailVerified: user.emailVerified || Boolean(req.firebaseUser?.email_verified),
        status: user.status,
      },
      customerProfile: customerProfile ?? null,
      freelancerProfile: freelancerProfile ?? null,
      portfolios,
    });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: 'Unable to load account details.' });
  }
});

authRouter.post('/auth/select-role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      role: z.enum(['customer', 'freelancer']),
      fullName: z.string().trim().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a valid account type.' });
      return;
    }

    const user = req.dbUser!;
    const { role, fullName } = parsed.data;

    console.info('[auth/select-role] Request received', {
      userId: user.id,
      uid: user.uid,
      currentRole: user.role,
      requestedRole: role,
    });

    // Allow users who are unassigned to pick their role, or allow admins to test role switch safely while keeping isAdmin via email.
    if (user.role !== 'unassigned' && user.role !== role && !isAdminEmail(user.email)) {
      console.warn('[auth/select-role] Rejected role change', {
        userId: user.id,
        uid: user.uid,
        currentRole: user.role,
        requestedRole: role,
      });
      res.status(403).json({
        error: `This account is already registered as a ${user.role}. Please use a separate account for ${role} access.`,
      });
      return;
    }

    const nextDisplayName = fullName || user.displayName;
    if (!isPostgresConfigured()) {
      const updated = updateLocalUserRole(user.id, role, nextDisplayName);
      if (!updated) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({
        user: {
          id: updated.id,
          uid: updated.uid,
          email: updated.email,
          displayName: updated.displayName,
          photoUrl: updated.photoUrl,
          role: updated.role,
          activeWorkspace: role,
          isAdmin: updated.role === 'admin' || isAdminEmail(updated.email),
          emailVerified: updated.emailVerified,
          status: updated.status,
        },
      });
      return;
    }

    // Atomically update the role and create the matching profile in one
    // transaction so a partial role/profile write can never persist.
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(users)
        .set({
          role: user.role === 'admin' ? 'admin' : role,
          displayName: nextDisplayName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();
      if (!row) throw new Error('User row not found during role assignment.');

      if (role === 'customer') {
        await tx
          .insert(customerProfiles)
          .values({ userId: user.id, fullName: nextDisplayName })
          .onConflictDoNothing({ target: customerProfiles.userId });
      } else {
        await tx
          .insert(freelancerProfiles)
          .values({
            userId: user.id,
            fullName: nextDisplayName,
            photoUrl: user.photoUrl,
          })
          .onConflictDoNothing({ target: freelancerProfiles.userId });
      }
      console.info('[auth/select-role] Transaction committed', {
        userId: row.id,
        uid: row.uid,
        assignedRole: row.role,
      });
      return row;
    });

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        displayName: updated.displayName,
        photoUrl: updated.photoUrl,
        role: updated.role,
        activeWorkspace: role,
        isAdmin: updated.role === 'admin' || isAdminEmail(updated.email),
        emailVerified: updated.emailVerified,
        status: updated.status,
      },
    });
  } catch (error) {
    // Log full server-side detail for diagnosis; return a generic message so
    // no connection strings, keys, or schema internals leak to the browser.
    const requestedRole = (req.body as { role?: string } | undefined)?.role;
    console.error('POST /api/auth/select-role failed:', {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      userId: req.dbUser?.id,
      requestedRole,
    });
    res.status(500).json({ error: 'Unable to save your role selection. Please try again.' });
  }
});

authRouter.put('/profile/customer', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(1).max(120),
      companyName: z.string().trim().max(160).optional().default(''),
      industry: z.string().trim().max(120).optional().default(''),
      phone: z.string().trim().max(40).optional().default(''),
      websiteUrl: z.string().trim().max(300).optional().default(''),
      location: z.string().trim().max(120).optional().default(''),
      bio: z.string().trim().max(1000).optional().default(''),
      onboardingCompleted: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required profile fields.' });
      return;
    }
    if (!isSafeUrl(parsed.data.websiteUrl)) {
      res.status(400).json({ error: 'Website URL must start with http:// or https://.' });
      return;
    }

    const user = req.dbUser!;
    if (user.role === 'freelancer' && !isAdminEmail(user.email)) {
      res.status(403).json({ error: 'Freelancer accounts cannot modify a customer profile.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const profile = upsertLocalCustomerProfile(user.id, parsed.data);
      res.json({ profile });
      return;
    }

    const [profile] = await db
      .insert(customerProfiles)
      .values({
        userId: user.id,
        ...parsed.data,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: customerProfiles.userId,
        set: {
          ...parsed.data,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .update(users)
      .set({
        displayName: parsed.data.fullName,
        role: user.role === 'unassigned' ? 'customer' : user.role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    res.json({ profile });
  } catch (error) {
    console.error('PUT /api/profile/customer failed:', error);
    res.status(500).json({ error: 'Unable to save customer profile.' });
  }
});

authRouter.put('/profile/freelancer', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(1).max(120),
      photoUrl: z.string().trim().optional().default(''),
      professionalTitle: z.string().trim().min(2).max(160),
      bio: z.string().trim().max(2000).optional().default(''),
      yearsExperience: z.coerce.number().int().min(0).max(60).optional().default(0),
      portfolioUrl: z.string().trim().max(300).optional().default(''),
      githubUrl: z.string().trim().max(300).optional().default(''),
      pricingPreference: z.enum(['fixed', 'hourly', 'both']).optional().default('both'),
      hourlyRate: z.coerce.number().int().min(0).max(10000).optional().default(0),
      minProjectBudget: z.coerce.number().int().min(0).max(1000000).optional().default(0),
      location: z.string().trim().max(120).optional().default(''),
      availability: z.enum(['available', 'limited', 'booked']).optional().default('available'),
      preferredCategories: z.array(z.string().trim().max(80)).max(20).optional().default([]),
      skills: z.array(z.string().trim().max(80)).max(40).optional().default([]),
      languages: z.array(z.string().trim().max(80)).max(30).optional().default([]),
      frameworks: z.array(z.string().trim().max(80)).max(30).optional().default([]),
      designTools: z.array(z.string().trim().max(80)).max(30).optional().default([]),
      onboardingCompleted: z.boolean().optional().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name and professional title.' });
      return;
    }
    if (!isSafeUrl(parsed.data.portfolioUrl) || !isSafeUrl(parsed.data.githubUrl)) {
      res.status(400).json({ error: 'Portfolio and GitHub URLs must start with http:// or https://.' });
      return;
    }
    if (!isValidImageDataUrl(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Profile photo must be a valid PNG, JPEG, or WebP image (max 3 MB).' });
      return;
    }

    const user = req.dbUser!;
    if (user.role === 'customer' && !isAdminEmail(user.email)) {
      res.status(403).json({ error: 'Customer accounts cannot modify a freelancer profile.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const profile = upsertLocalFreelancerProfile(user.id, parsed.data);
      res.json({ profile });
      return;
    }

    const [profile] = await db
      .insert(freelancerProfiles)
      .values({
        userId: user.id,
        ...parsed.data,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: freelancerProfiles.userId,
        set: {
          ...parsed.data,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .update(users)
      .set({
        displayName: parsed.data.fullName,
        photoUrl: parsed.data.photoUrl || user.photoUrl,
        role: user.role === 'unassigned' ? 'freelancer' : user.role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    res.json({ profile });
  } catch (error) {
    console.error('PUT /api/profile/freelancer failed:', error);
    res.status(500).json({ error: 'Unable to save freelancer profile.' });
  }
});

authRouter.post(
  '/portfolios',
  requireAuth,
  requireRole(['freelancer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        title: z.string().trim().min(2).max(160),
        description: z.string().trim().max(1000).optional().default(''),
        projectUrl: z.string().trim().max(300).optional().default(''),
        category: z.string().trim().max(80).optional().default(''),
        technologies: z.array(z.string().trim().max(60)).max(15).optional().default([]),
        imageData: z.string().trim().optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a portfolio title.' });
        return;
      }
      if (!isSafeUrl(parsed.data.projectUrl)) {
        res.status(400).json({ error: 'Project URL must start with http:// or https://.' });
        return;
      }
      if (!isValidImageDataUrl(parsed.data.imageData)) {
        res.status(400).json({ error: 'Portfolio image must be PNG, JPEG, or WebP (max 3 MB).' });
        return;
      }

      if (!isPostgresConfigured()) {
        const item = addLocalPortfolio(req.dbUser!.id, parsed.data);
        res.status(201).json({ item });
        return;
      }

      const [item] = await db
        .insert(freelancerPortfolios)
        .values({
          freelancerUserId: req.dbUser!.id,
          ...parsed.data,
        })
        .returning();

      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/portfolios failed:', error);
      res.status(500).json({ error: 'Unable to add portfolio project.' });
    }
  },
);

authRouter.delete(
  '/portfolios/:id',
  requireAuth,
  requireRole(['freelancer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const portfolioId = Number(req.params['id']);
      if (!Number.isInteger(portfolioId) || portfolioId <= 0) {
        res.status(400).json({ error: 'Invalid portfolio item ID.' });
        return;
      }

      if (!isPostgresConfigured()) {
        const ok = deleteLocalPortfolio(portfolioId, req.dbUser!.id);
        if (!ok) {
          res.status(404).json({ error: 'Portfolio item not found.' });
          return;
        }
        res.json({ success: true });
        return;
      }

      const [deleted] = await db
        .delete(freelancerPortfolios)
        .where(
          and(
            eq(freelancerPortfolios.id, portfolioId),
            eq(freelancerPortfolios.freelancerUserId, req.dbUser!.id),
          ),
        )
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Portfolio item not found.' });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      console.error('DELETE /api/portfolios/:id failed:', error);
      res.status(500).json({ error: 'Unable to delete portfolio item.' });
    }
  },
);

authRouter.get('/freelancers/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params['userId']);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Invalid freelancer ID.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const profile = getLocalFreelancerProfile(targetUserId);
      if (!profile) {
        res.status(404).json({ error: 'Freelancer profile not found.' });
        return;
      }
      const portfolios = listLocalPortfolios(targetUserId);
      res.json({ profile, portfolios });
      return;
    }

    const [profile] = await db
      .select()
      .from(freelancerProfiles)
      .where(eq(freelancerProfiles.userId, targetUserId))
      .limit(1);

    if (!profile) {
      res.status(404).json({ error: 'Freelancer profile not found.' });
      return;
    }

    const portfolios = await db
      .select()
      .from(freelancerPortfolios)
      .where(eq(freelancerPortfolios.freelancerUserId, targetUserId))
      .orderBy(desc(freelancerPortfolios.createdAt));

    res.json({ profile, portfolios });
  } catch (error) {
    console.error('GET /api/freelancers/:userId failed:', error);
    res.status(500).json({ error: 'Unable to load freelancer profile.' });
  }
});
