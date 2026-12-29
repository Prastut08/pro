import { Router } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  conversations,
  freelancerPortfolios,
  freelancerProfiles,
  messages,
  notifications,
  platformCategories,
  platformSettings,
  projectApplications,
  projects,
  reports,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import { calculateProjectMatch } from '../matching.ts';
import { emitToUser, emitToUsers } from '../ws.ts';
import {
  addLocalCategory,
  addLocalMessage,
  addLocalNotification,
  addLocalReport,
  deleteLocalCategory,
  getLocalAdminOverview,
  getLocalApplicationById,
  getLocalConversation,
  getLocalFreelancerProfile,
  getLocalProject,
  isPostgresConfigured,
  listLocalApplicationsForFreelancer,
  listLocalApplicationsForProject,
  listLocalCategories,
  listLocalConversationsForUser,
  listLocalMessages,
  listLocalNotifications,
  markAllLocalNotificationsRead,
  updateLocalAdminReport,
  updateLocalAdminUser,
  updateLocalApplicationStatus,
  updateLocalProject,
  upsertLocalApplication,
  upsertLocalConversation,
  upsertLocalSetting,
} from '../local-store.ts';

export const marketplaceRouter = Router();

const DEFAULT_CATEGORIES = [
  'Business Website',
  'E-Commerce',
  'Portfolio Website',
  'Educational Platform',
  'Blog & Content',
  'SaaS Platform',
  'Social Networking',
  'Landing Page',
  'Booking Platform',
  'Custom Web Application',
];

const DEFAULT_SKILLS = [
  'React',
  'Next.js',
  'TypeScript',
  'Node.js',
  'PostgreSQL',
  'Tailwind CSS',
  'UI/UX Design',
  'Figma',
  'Stripe Payments',
  'AI Integration',
  'Technical SEO',
  'Real-Time Messaging',
  'Authentication',
  'Dashboard UI',
  'CMS',
];

async function ensureTaxonomySeeded() {
  const existing = await db.select({ count: sql<number>`count(*)::int` }).from(platformCategories);
  if ((existing[0]?.count ?? 0) === 0) {
    const values = [
      ...DEFAULT_CATEGORIES.map((name) => ({ kind: 'category', name })),
      ...DEFAULT_SKILLS.map((name) => ({ kind: 'skill', name })),
    ];
    await db.insert(platformCategories).values(values).onConflictDoNothing();
  }
}

marketplaceRouter.get('/categories', async (_req, res) => {
  if (!isPostgresConfigured()) {
    res.json(listLocalCategories());
    return;
  }
  try {
    await ensureTaxonomySeeded();
    const rows = await db.select().from(platformCategories).orderBy(platformCategories.name);
    res.json({
      categories: rows.filter((r) => r.kind === 'category'),
      skills: rows.filter((r) => r.kind === 'skill'),
    });
  } catch (error) {
    console.error('GET /api/categories failed:', error);
    res.status(500).json({ error: 'Unable to load categories.' });
  }
});

// Express interest or submit full proposal
marketplaceRouter.post(
  '/projects/:id/apply',
  requireAuth,
  requireRole(['freelancer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const schema = z.object({
        mode: z.enum(['interest', 'proposal']).default('proposal'),
        coverLetter: z.string().trim().max(4000).optional().default(''),
        proposedPrice: z.coerce.number().int().min(0).max(5_000_000).optional().nullable(),
        estimatedTimeline: z.string().trim().max(120).optional().default(''),
        portfolioHighlightUrl: z.string().trim().max(300).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please check your proposal details.' });
        return;
      }

      if (!isPostgresConfigured()) {
        const project = getLocalProject(projectId);
        if (!project || project.status !== 'published') {
          res.status(404).json({ error: 'Published project not found.' });
          return;
        }
        if (project.customerUserId === req.dbUser!.id) {
          res.status(400).json({ error: 'You cannot apply to your own project.' });
          return;
        }
        const fProfile = getLocalFreelancerProfile(req.dbUser!.id);
        const match = fProfile
          ? calculateProjectMatch(project, fProfile)
          : { score: 0, breakdown: null };
        const status = parsed.data.mode === 'interest' ? 'interested' : 'submitted';
        const application = upsertLocalApplication({
          projectId,
          freelancerUserId: req.dbUser!.id,
          coverLetter: parsed.data.coverLetter,
          proposedPrice: parsed.data.proposedPrice ?? null,
          estimatedTimeline: parsed.data.estimatedTimeline,
          portfolioHighlightUrl:
            parsed.data.portfolioHighlightUrl || fProfile?.portfolioUrl || '',
          matchScore: match.score,
          matchBreakdown: match.breakdown,
          status,
        });
        const conv = upsertLocalConversation({
          projectId,
          customerUserId: project.customerUserId,
          freelancerUserId: req.dbUser!.id,
          applicationId: application.id,
        });
        if (parsed.data.mode === 'proposal' && parsed.data.coverLetter.trim()) {
          const msg = addLocalMessage(
            conv.id,
            req.dbUser!.id,
            `Proposal submitted${
              parsed.data.proposedPrice ? ` ($${parsed.data.proposedPrice.toLocaleString()})` : ''
            }${parsed.data.estimatedTimeline ? ` · ${parsed.data.estimatedTimeline}` : ''}:\n\n${parsed.data.coverLetter}`,
          );
          emitToUsers([project.customerUserId, req.dbUser!.id], 'message:created', {
            conversationId: conv.id,
            message: msg,
          });
        }
        const notif = addLocalNotification({
          userId: project.customerUserId,
          type: 'application_received',
          title:
            parsed.data.mode === 'interest'
              ? 'New developer interest'
              : 'New proposal received',
          body: `${fProfile?.fullName || req.dbUser!.displayName || 'A developer'} ${
            parsed.data.mode === 'interest' ? 'expressed interest in' : 'submitted a proposal for'
          } "${project.title}".`,
          linkPath: `/customer`,
        });
        emitToUser(project.customerUserId, 'notification:created', notif);
        res.status(201).json({ application, conversation: conv });
        return;
      }

      const [project] = await db
        .select()
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.status, 'published')))
        .limit(1);
      if (!project) {
        res.status(404).json({ error: 'Published project not found.' });
        return;
      }
      if (project.customerUserId === req.dbUser!.id) {
        res.status(400).json({ error: 'You cannot apply to your own project.' });
        return;
      }

      const [fProfile] = await db
        .select()
        .from(freelancerProfiles)
        .where(eq(freelancerProfiles.userId, req.dbUser!.id))
        .limit(1);

      const match = fProfile
        ? calculateProjectMatch(project, fProfile)
        : { score: 0, breakdown: null };

      const status = parsed.data.mode === 'interest' ? 'interested' : 'submitted';

      const [application] = await db
        .insert(projectApplications)
        .values({
          projectId,
          freelancerUserId: req.dbUser!.id,
          coverLetter: parsed.data.coverLetter,
          proposedPrice: parsed.data.proposedPrice ?? null,
          estimatedTimeline: parsed.data.estimatedTimeline,
          portfolioHighlightUrl:
            parsed.data.portfolioHighlightUrl || fProfile?.portfolioUrl || '',
          matchScore: match.score,
          matchBreakdown: match.breakdown,
          status,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [projectApplications.projectId, projectApplications.freelancerUserId],
          set: {
            coverLetter: parsed.data.coverLetter,
            proposedPrice: parsed.data.proposedPrice ?? null,
            estimatedTimeline: parsed.data.estimatedTimeline,
            portfolioHighlightUrl:
              parsed.data.portfolioHighlightUrl || fProfile?.portfolioUrl || '',
            matchScore: match.score,
            matchBreakdown: match.breakdown,
            status,
            updatedAt: new Date(),
          },
        })
        .returning();

      // Create or reuse conversation if freelancer sent a proposal/message
      let conversation = null;
      const [conv] = await db
        .insert(conversations)
        .values({
          projectId,
          customerUserId: project.customerUserId,
          freelancerUserId: req.dbUser!.id,
          applicationId: application.id,
          lastMessageAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            conversations.projectId,
            conversations.customerUserId,
            conversations.freelancerUserId,
          ],
          set: { applicationId: application.id, lastMessageAt: new Date() },
        })
        .returning();
      conversation = conv;

      if (parsed.data.mode === 'proposal' && parsed.data.coverLetter.trim()) {
        const [msg] = await db
          .insert(messages)
          .values({
            conversationId: conv.id,
            senderUserId: req.dbUser!.id,
            body: `Proposal submitted${
              parsed.data.proposedPrice ? ` ($${parsed.data.proposedPrice.toLocaleString()})` : ''
            }${parsed.data.estimatedTimeline ? ` · ${parsed.data.estimatedTimeline}` : ''}:\n\n${parsed.data.coverLetter}`,
          })
          .returning();
        emitToUsers([project.customerUserId, req.dbUser!.id], 'message:created', {
          conversationId: conv.id,
          message: msg,
        });
      }

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: project.customerUserId,
          type: 'application_received',
          title:
            parsed.data.mode === 'interest'
              ? 'New developer interest'
              : 'New proposal received',
          body: `${fProfile?.fullName || req.dbUser!.displayName || 'A developer'} ${
            parsed.data.mode === 'interest' ? 'expressed interest in' : 'submitted a proposal for'
          } "${project.title}".`,
          linkPath: `/customer`,
        })
        .returning();
      emitToUser(project.customerUserId, 'notification:created', notif);

      res.status(201).json({ application, conversation });
    } catch (error) {
      console.error('POST /api/projects/:id/apply failed:', error);
      res.status(500).json({ error: 'Unable to submit application.' });
    }
  },
);

// Freelancer's own applications
marketplaceRouter.get('/applications/mine', requireAuth, async (req: AuthRequest, res) => {
  if (!isPostgresConfigured()) {
    res.json({ applications: listLocalApplicationsForFreelancer(req.dbUser!.id) });
    return;
  }
  try {
    const rows = await db
      .select({
        application: projectApplications,
        project: {
          id: projects.id,
          title: projects.title,
          websiteType: projects.websiteType,
          businessCategory: projects.businessCategory,
          budgetLabel: projects.budgetLabel,
          deliveryTimeline: projects.deliveryTimeline,
          status: projects.status,
        },
      })
      .from(projectApplications)
      .innerJoin(projects, eq(projectApplications.projectId, projects.id))
      .where(eq(projectApplications.freelancerUserId, req.dbUser!.id))
      .orderBy(desc(projectApplications.updatedAt));

    res.json({ applications: rows });
  } catch (error) {
    console.error('GET /api/applications/mine failed:', error);
    res.status(500).json({ error: 'Unable to load your applications.' });
  }
});

// Customer views applications for their project (with freelancer profile + portfolios)
marketplaceRouter.get('/projects/:id/applications', requireAuth, async (req: AuthRequest, res) => {
  if (!isPostgresConfigured()) {
    const projectId = Number(req.params['id']);
    const project = getLocalProject(projectId);
    if (!project || project.customerUserId !== req.dbUser!.id) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ applications: listLocalApplicationsForProject(projectId) });
    return;
  }
  try {
    const projectId = Number(req.params['id']);
    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.customerUserId, req.dbUser!.id)))
      .limit(1);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const apps = await db
      .select()
      .from(projectApplications)
      .where(eq(projectApplications.projectId, projectId))
      .orderBy(desc(projectApplications.matchScore), desc(projectApplications.createdAt));

    if (apps.length === 0) {
      res.json({ applications: [] });
      return;
    }

    const fUserIds = apps.map((a) => a.freelancerUserId);
    const profiles = await db
      .select()
      .from(freelancerProfiles)
      .where(inArray(freelancerProfiles.userId, fUserIds));
    const portfolios = await db
      .select()
      .from(freelancerPortfolios)
      .where(inArray(freelancerPortfolios.freelancerUserId, fUserIds));
    const fUsers = await db
      .select({ id: users.id, email: users.email, displayName: users.displayName, photoUrl: users.photoUrl })
      .from(users)
      .where(inArray(users.id, fUserIds));

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));
    const userMap = new Map(fUsers.map((u) => [u.id, u]));
    const portfolioMap = new Map<number, typeof portfolios>();
    for (const item of portfolios) {
      const list = portfolioMap.get(item.freelancerUserId) ?? [];
      list.push(item);
      portfolioMap.set(item.freelancerUserId, list);
    }

    res.json({
      applications: apps.map((app) => ({
        ...app,
        freelancer: {
          user: userMap.get(app.freelancerUserId) ?? null,
          profile: profileMap.get(app.freelancerUserId) ?? null,
          portfolios: portfolioMap.get(app.freelancerUserId) ?? [],
        },
      })),
    });
  } catch (error) {
    console.error('GET /api/projects/:id/applications failed:', error);
    res.status(500).json({ error: 'Unable to load project applications.' });
  }
});

// Customer shortlists / accepts / rejects an application
marketplaceRouter.patch('/applications/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const applicationId = Number(req.params['id']);
    const schema = z.object({
      status: z.enum(['submitted', 'shortlisted', 'accepted', 'rejected']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const appRow = getLocalApplicationById(applicationId);
      if (!appRow) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const project = getLocalProject(appRow.projectId);
      if (!project || project.customerUserId !== req.dbUser!.id) {
        res.status(403).json({ error: 'Only the project owner can update application status.' });
        return;
      }
      const updated = updateLocalApplicationStatus(applicationId, parsed.data.status);
      if (parsed.data.status === 'accepted') {
        updateLocalProject(project.id, { status: 'assigned' });
      }
      const unlock = parsed.data.status === 'shortlisted' || parsed.data.status === 'accepted';
      const labelMap: Record<string, string> = {
        shortlisted: 'Shortlisted',
        accepted: 'Accepted',
        rejected: 'Not selected',
        submitted: 'Under review',
      };
      const notif = addLocalNotification({
        userId: appRow.freelancerUserId,
        type: 'application_status',
        title: `Proposal ${labelMap[parsed.data.status]}`,
        body: `Your proposal for "${project.title}" was marked as ${labelMap[parsed.data.status].toLowerCase()}.${
          unlock ? ' Client contact details are now unlocked.' : ''
        }`,
        linkPath: '/freelancer',
      });
      emitToUser(appRow.freelancerUserId, 'notification:created', notif);
      emitToUser(appRow.freelancerUserId, 'application:updated', updated);
      res.json({ application: updated });
      return;
    }

    const [appRow] = await db
      .select()
      .from(projectApplications)
      .where(eq(projectApplications.id, applicationId))
      .limit(1);
    if (!appRow) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, appRow.projectId), eq(projects.customerUserId, req.dbUser!.id)))
      .limit(1);
    if (!project) {
      res.status(403).json({ error: 'Only the project owner can update application status.' });
      return;
    }

    const unlock = parsed.data.status === 'shortlisted' || parsed.data.status === 'accepted';
    const [updated] = await db
      .update(projectApplications)
      .set({
        status: parsed.data.status,
        contactUnlocked: unlock || appRow.contactUnlocked,
        updatedAt: new Date(),
      })
      .where(eq(projectApplications.id, applicationId))
      .returning();

    if (parsed.data.status === 'accepted') {
      await db
        .update(projects)
        .set({ status: 'assigned', updatedAt: new Date() })
        .where(eq(projects.id, project.id));
    }

    const labelMap: Record<string, string> = {
      shortlisted: 'Shortlisted',
      accepted: 'Accepted',
      rejected: 'Not selected',
      submitted: 'Under review',
    };

    const [notif] = await db
      .insert(notifications)
      .values({
        userId: appRow.freelancerUserId,
        type: 'application_status',
        title: `Proposal ${labelMap[parsed.data.status]}`,
        body: `Your proposal for "${project.title}" was marked as ${labelMap[parsed.data.status].toLowerCase()}.${
          unlock ? ' Client contact details are now unlocked.' : ''
        }`,
        linkPath: '/freelancer',
      })
      .returning();
    emitToUser(appRow.freelancerUserId, 'notification:created', notif);
    emitToUser(appRow.freelancerUserId, 'application:updated', updated);

    res.json({ application: updated });
  } catch (error) {
    console.error('PATCH /api/applications/:id/status failed:', error);
    res.status(500).json({ error: 'Unable to update application status.' });
  }
});

// Conversations list
marketplaceRouter.get('/conversations', requireAuth, async (req: AuthRequest, res) => {
  if (!isPostgresConfigured()) {
    res.json({ conversations: listLocalConversationsForUser(req.dbUser!.id) });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const convs = await db
      .select()
      .from(conversations)
      .where(
        or(eq(conversations.customerUserId, userId), eq(conversations.freelancerUserId, userId)),
      )
      .orderBy(desc(conversations.lastMessageAt));

    if (convs.length === 0) {
      res.json({ conversations: [] });
      return;
    }

    const projectIds = Array.from(new Set(convs.map((c) => c.projectId)));
    const otherUserIds = Array.from(
      new Set(convs.map((c) => (c.customerUserId === userId ? c.freelancerUserId : c.customerUserId))),
    );
    const convIds = convs.map((c) => c.id);

    const projectRows = await db
      .select({ id: projects.id, title: projects.title, status: projects.status })
      .from(projects)
      .where(inArray(projects.id, projectIds));
    const userRows = await db
      .select({ id: users.id, displayName: users.displayName, photoUrl: users.photoUrl, role: users.role })
      .from(users)
      .where(inArray(users.id, otherUserIds));
    const msgRows = await db
      .select()
      .from(messages)
      .where(inArray(messages.conversationId, convIds))
      .orderBy(desc(messages.createdAt));

    const projectMap = new Map(projectRows.map((p) => [p.id, p]));
    const userMap = new Map(userRows.map((u) => [u.id, u]));
    const lastMsgMap = new Map<number, (typeof msgRows)[number]>();
    const unreadMap = new Map<number, number>();
    for (const m of msgRows) {
      if (!lastMsgMap.has(m.conversationId)) lastMsgMap.set(m.conversationId, m);
      if (!m.isRead && m.senderUserId !== userId) {
        unreadMap.set(m.conversationId, (unreadMap.get(m.conversationId) ?? 0) + 1);
      }
    }

    res.json({
      conversations: convs.map((c) => {
        const otherId = c.customerUserId === userId ? c.freelancerUserId : c.customerUserId;
        return {
          ...c,
          project: projectMap.get(c.projectId) ?? null,
          participant: userMap.get(otherId) ?? null,
          lastMessage: lastMsgMap.get(c.id) ?? null,
          unreadCount: unreadMap.get(c.id) ?? 0,
        };
      }),
    });
  } catch (error) {
    console.error('GET /api/conversations failed:', error);
    res.status(500).json({ error: 'Unable to load conversations.' });
  }
});

// Ensure or open conversation for a project/freelancer
marketplaceRouter.post('/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      projectId: z.coerce.number().int().positive(),
      freelancerUserId: z.coerce.number().int().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation request.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const project = getLocalProject(parsed.data.projectId);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const userId = req.dbUser!.id;
      if (userId !== project.customerUserId && userId !== parsed.data.freelancerUserId) {
        res.status(403).json({ error: 'Not authorized to open this conversation.' });
        return;
      }
      const conv = upsertLocalConversation({
        projectId: project.id,
        customerUserId: project.customerUserId,
        freelancerUserId: parsed.data.freelancerUserId,
      });
      res.json({ conversation: conv });
      return;
    }

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, parsed.data.projectId))
      .limit(1);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const userId = req.dbUser!.id;
    if (userId !== project.customerUserId && userId !== parsed.data.freelancerUserId) {
      res.status(403).json({ error: 'Not authorized to open this conversation.' });
      return;
    }

    const [conv] = await db
      .insert(conversations)
      .values({
        projectId: project.id,
        customerUserId: project.customerUserId,
        freelancerUserId: parsed.data.freelancerUserId,
        lastMessageAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          conversations.projectId,
          conversations.customerUserId,
          conversations.freelancerUserId,
        ],
        set: { lastMessageAt: new Date() },
      })
      .returning();

    res.json({ conversation: conv });
  } catch (error) {
    console.error('POST /api/conversations failed:', error);
    res.status(500).json({ error: 'Unable to open conversation.' });
  }
});

// Conversation messages
marketplaceRouter.get('/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const conversationId = Number(req.params['id']);
    if (!isPostgresConfigured()) {
      const conv = getLocalConversation(conversationId);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      if (conv.customerUserId !== req.dbUser!.id && conv.freelancerUserId !== req.dbUser!.id) {
        res.status(403).json({ error: 'Not authorized to view these messages.' });
        return;
      }
      res.json({ messages: listLocalMessages(conversationId, req.dbUser!.id) });
      return;
    }
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (conv.customerUserId !== req.dbUser!.id && conv.freelancerUserId !== req.dbUser!.id) {
      res.status(403).json({ error: 'Not authorized to view these messages.' });
      return;
    }

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(messages.createdAt);

    // Mark incoming messages as read
    await db
      .update(messages)
      .set({ isRead: true })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          sql`${messages.senderUserId} <> ${req.dbUser!.id}`,
        ),
      );

    res.json({ messages: rows });
  } catch (error) {
    console.error('GET messages failed:', error);
    res.status(500).json({ error: 'Unable to load messages.' });
  }
});

marketplaceRouter.post('/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const conversationId = Number(req.params['id']);
    const schema = z.object({ body: z.string().trim().min(1).max(3000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const conv = getLocalConversation(conversationId);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      const senderId = req.dbUser!.id;
      if (conv.customerUserId !== senderId && conv.freelancerUserId !== senderId) {
        res.status(403).json({ error: 'Not authorized to message in this conversation.' });
        return;
      }
      const msg = addLocalMessage(conversationId, senderId, parsed.data.body);
      const recipientId = conv.customerUserId === senderId ? conv.freelancerUserId : conv.customerUserId;
      emitToUsers([conv.customerUserId, conv.freelancerUserId], 'message:created', {
        conversationId,
        message: msg,
      });
      const notif = addLocalNotification({
        userId: recipientId,
        type: 'message',
        title: `New message from ${req.dbUser!.displayName || 'a user'}`,
        body: parsed.data.body.slice(0, 120),
        linkPath: '/messages',
      });
      emitToUser(recipientId, 'notification:created', notif);
      res.status(201).json({ message: msg });
      return;
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const senderId = req.dbUser!.id;
    if (conv.customerUserId !== senderId && conv.freelancerUserId !== senderId) {
      res.status(403).json({ error: 'Not authorized to message in this conversation.' });
      return;
    }

    const [msg] = await db
      .insert(messages)
      .values({
        conversationId,
        senderUserId: senderId,
        body: parsed.data.body,
      })
      .returning();

    await db
      .update(conversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversations.id, conversationId));

    const recipientId = conv.customerUserId === senderId ? conv.freelancerUserId : conv.customerUserId;
    emitToUsers([conv.customerUserId, conv.freelancerUserId], 'message:created', {
      conversationId,
      message: msg,
    });

    const [notif] = await db
      .insert(notifications)
      .values({
        userId: recipientId,
        type: 'message',
        title: `New message from ${req.dbUser!.displayName || 'a user'}`,
        body: parsed.data.body.slice(0, 120),
        linkPath: '/messages',
      })
      .returning();
    emitToUser(recipientId, 'notification:created', notif);

    res.status(201).json({ message: msg });
  } catch (error) {
    console.error('POST message failed:', error);
    res.status(500).json({ error: 'Unable to send message.' });
  }
});

// Notifications
marketplaceRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  if (!isPostgresConfigured()) {
    res.json({ notifications: listLocalNotifications(req.dbUser!.id) });
    return;
  }
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('GET /api/notifications failed:', error);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

marketplaceRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  if (!isPostgresConfigured()) {
    markAllLocalNotificationsRead(req.dbUser!.id);
    res.json({ success: true });
    return;
  }
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));
    res.json({ success: true });
  } catch (error) {
    console.error('POST read-all failed:', error);
    res.status(500).json({ error: 'Unable to mark notifications read.' });
  }
});

// Report user or project
marketplaceRouter.post('/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      targetType: z.enum(['user', 'project']),
      targetId: z.coerce.number().int().positive(),
      reason: z.string().trim().min(3).max(200),
      details: z.string().trim().max(1500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a reason for your report.' });
      return;
    }

    if (!isPostgresConfigured()) {
      const created = addLocalReport({
        reporterUserId: req.dbUser!.id,
        ...parsed.data,
      });
      res.status(201).json({ report: created });
      return;
    }

    const [created] = await db
      .insert(reports)
      .values({
        reporterUserId: req.dbUser!.id,
        ...parsed.data,
      })
      .returning();

    res.status(201).json({ report: created });
  } catch (error) {
    console.error('POST /api/reports failed:', error);
    res.status(500).json({ error: 'Unable to submit report.' });
  }
});

// ===== ADMIN ROUTES =====
marketplaceRouter.get('/admin/overview', requireAuth, requireRole(['admin']), async (_req, res) => {
  if (!isPostgresConfigured()) {
    res.json(getLocalAdminOverview());
    return;
  }
  try {
    await ensureTaxonomySeeded();
    const [
      allUsers,
      allProjects,
      allApps,
      allReports,
      allCats,
      allSettings,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(projects).orderBy(desc(projects.createdAt)),
      db.select().from(projectApplications).orderBy(desc(projectApplications.createdAt)),
      db.select().from(reports).orderBy(desc(reports.createdAt)),
      db.select().from(platformCategories).orderBy(platformCategories.name),
      db.select().from(platformSettings),
    ]);

    res.json({
      stats: {
        totalUsers: allUsers.length,
        customers: allUsers.filter((u) => u.role === 'customer').length,
        freelancers: allUsers.filter((u) => u.role === 'freelancer').length,
        totalProjects: allProjects.length,
        publishedProjects: allProjects.filter((p) => p.status === 'published').length,
        totalApplications: allApps.length,
        openReports: allReports.filter((r) => r.status === 'open').length,
      },
      users: allUsers,
      projects: allProjects,
      applications: allApps,
      reports: allReports,
      categories: allCats,
      settings: allSettings,
    });
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: 'Unable to load admin dashboard.' });
  }
});

marketplaceRouter.patch(
  '/admin/users/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params['id']);
      const schema = z.object({
        status: z.enum(['active', 'suspended']).optional(),
        role: z.enum(['customer', 'freelancer', 'admin']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user update.' });
        return;
      }
      if (!isPostgresConfigured()) {
        const updated = updateLocalAdminUser(targetId, parsed.data);
        if (!updated) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }
        res.json({ user: updated });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /api/admin/users/:id failed:', error);
      res.status(500).json({ error: 'Unable to update user.' });
    }
  },
);

marketplaceRouter.patch(
  '/admin/projects/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const schema = z.object({
        status: z.enum(['draft', 'interviewing', 'published', 'in_review', 'assigned', 'completed', 'hidden']).optional(),
        visibility: z.enum(['public', 'shortlisted', 'private']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid project update.' });
        return;
      }
      if (!isPostgresConfigured()) {
        const updated = updateLocalProject(projectId, parsed.data);
        if (!updated) {
          res.status(404).json({ error: 'Project not found.' });
          return;
        }
        res.json({ project: updated });
        return;
      }
      const [updated] = await db
        .update(projects)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(projects.id, projectId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ project: updated });
    } catch (error) {
      console.error('PATCH /api/admin/projects/:id failed:', error);
      res.status(500).json({ error: 'Unable to update project.' });
    }
  },
);

marketplaceRouter.patch(
  '/admin/reports/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const reportId = Number(req.params['id']);
      const schema = z.object({
        status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']),
        adminNote: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid report update.' });
        return;
      }
      if (!isPostgresConfigured()) {
        const updated = updateLocalAdminReport(reportId, parsed.data);
        if (!updated) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
        res.json({ report: updated });
        return;
      }
      const [updated] = await db
        .update(reports)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(reports.id, reportId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ report: updated });
    } catch (error) {
      console.error('PATCH /api/admin/reports/:id failed:', error);
      res.status(500).json({ error: 'Unable to update report.' });
    }
  },
);

marketplaceRouter.post(
  '/admin/categories',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        kind: z.enum(['category', 'skill']),
        name: z.string().trim().min(2).max(80),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a valid name.' });
        return;
      }
      if (!isPostgresConfigured()) {
        const item = addLocalCategory(parsed.data.kind, parsed.data.name);
        res.status(201).json({ item });
        return;
      }
      const [item] = await db
        .insert(platformCategories)
        .values(parsed.data)
        .onConflictDoNothing()
        .returning();
      res.status(201).json({ item: item ?? parsed.data });
    } catch (error) {
      console.error('POST /api/admin/categories failed:', error);
      res.status(500).json({ error: 'Unable to add item.' });
    }
  },
);

marketplaceRouter.delete(
  '/admin/categories/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!isPostgresConfigured()) {
        deleteLocalCategory(id);
        res.json({ success: true });
        return;
      }
      await db.delete(platformCategories).where(eq(platformCategories.id, id));
      res.json({ success: true });
    } catch (error) {
      console.error('DELETE /api/admin/categories/:id failed:', error);
      res.status(500).json({ error: 'Unable to remove item.' });
    }
  },
);

marketplaceRouter.put(
  '/admin/settings',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        key: z.string().trim().min(2).max(100),
        value: z.record(z.string(), z.unknown()),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid settings payload.' });
        return;
      }
      if (!isPostgresConfigured()) {
        const setting = upsertLocalSetting(parsed.data.key, parsed.data.value);
        res.json({ setting });
        return;
      }
      const [setting] = await db
        .insert(platformSettings)
        .values({ key: parsed.data.key, value: parsed.data.value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value: parsed.data.value, updatedAt: new Date() },
        })
        .returning();
      res.json({ setting });
    } catch (error) {
      console.error('PUT /api/admin/settings failed:', error);
      res.status(500).json({ error: 'Unable to update platform settings.' });
    }
  },
);
