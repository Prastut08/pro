import { Router } from 'express';
import { eq, desc, and } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  customerProfiles,
  freelancerPortfolios,
  freelancerProfiles,
  users,
} from '../../db/schema.ts';
import { isAdminEmail, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';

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

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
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

    // Allow users who are unassigned to pick their role, or allow admins to test role switch safely while keeping isAdmin via email.
    if (user.role !== 'unassigned' && user.role !== role && !isAdminEmail(user.email)) {
      res.status(403).json({
        error: `This account is already registered as a ${user.role}. Please use a separate account for ${role} access.`,
      });
      return;
    }

    const nextDisplayName = fullName || user.displayName;
    const [updated] = await db
      .update(users)
      .set({
        role: user.role === 'admin' ? 'admin' : role,
        displayName: nextDisplayName,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    if (role === 'customer') {
      await db
        .insert(customerProfiles)
        .values({
          userId: user.id,
          fullName: nextDisplayName,
        })
        .onConflictDoNothing({ target: customerProfiles.userId });
    } else {
      await db
        .insert(freelancerProfiles)
        .values({
          userId: user.id,
          fullName: nextDisplayName,
          photoUrl: user.photoUrl,
        })
        .onConflictDoNothing({ target: freelancerProfiles.userId });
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
  } catch (error) {
    console.error('POST /api/auth/select-role failed:', error);
    res.status(500).json({ error: 'Unable to save your role selection.' });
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
