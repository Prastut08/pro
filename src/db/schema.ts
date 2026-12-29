import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface ProjectBriefData {
  // A. Basic Project Information
  projectName?: string;
  businessPurpose?: string;
  industry?: string;
  targetAudience?: string;
  problemSolved?: string;
  existingWebsite?: string;
  // B. Website Type
  websiteType?: string;
  customWebsiteDescription?: string;
  // C. Visual Design & Branding
  colorPalette?: string;
  primaryColor?: string;
  secondaryColor?: string;
  colorMode?: 'light' | 'dark' | 'both' | string;
  designStyle?: string[];
  typographyPreference?: string;
  fontStyle?: string;
  animations?: string;
  colorGrading?: string;
  referenceWebsites?: string[];
  preferredLayout?: string;
  imageryPreference?: string;
  hasLogo?: boolean;
  logoDetails?: string;
  hasBrandGuidelines?: boolean;
  brandGuidelinesDetails?: string;
  // D. Website Functionality
  features?: string[];
  featureDetails?: string;
  websitePages?: string[];
  integrations?: string[];
  // E. Technical Requirements
  preferredFrontend?: string;
  preferredBackend?: string;
  databasePreference?: string;
  hostingPreference?: string;
  hasDomain?: string;
  seoRequirements?: string;
  performanceExpectations?: string;
  securityRequirements?: string;
  scalabilityExpectations?: string;
  mobileResponsiveness?: string;
  // F. Content Requirements
  contentAvailability?: Record<string, string>;
  needsContentCreation?: string[];
  // G. Budget & Timeline
  budgetMin?: number | null;
  budgetMax?: number | null;
  budgetLabel?: string;
  preferredDeliveryDate?: string;
  deliveryTimeline?: string;
  urgency?: string;
  maintenanceNeeded?: string;
  longTermSupport?: string;
  // H. Additional Requirements
  additionalNotes?: string;
  specialConsiderations?: string;
  openConflicts?: string[];
  recommendations?: string[];
  confirmedByCustomer?: boolean;
}

export interface ChatMessageEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  category?: string;
  suggestedOptions?: string[];
  ragReferences?: Array<{
    dataset: string;
    category: string;
    content: string;
    score?: number;
  }>;
}

export interface MatchBreakdown {
  skillsScore: number;
  techScore: number;
  categoryScore: number;
  budgetScore: number;
  experienceScore: number;
  availabilityScore: number;
  matchedSkills: string[];
  matchedTech: string[];
  summary: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  role: text('role').notNull().default('unassigned'), // unassigned | customer | freelancer | admin
  emailVerified: boolean('email_verified').notNull().default(false),
  status: text('status').notNull().default('active'), // active | suspended
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerProfiles = pgTable('customer_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull().default(''),
  companyName: text('company_name').notNull().default(''),
  industry: text('industry').notNull().default(''),
  phone: text('phone').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  location: text('location').notNull().default(''),
  bio: text('bio').notNull().default(''),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const freelancerProfiles = pgTable('freelancer_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  professionalTitle: text('professional_title').notNull().default(''),
  bio: text('bio').notNull().default(''),
  yearsExperience: integer('years_experience').notNull().default(0),
  portfolioUrl: text('portfolio_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  pricingPreference: text('pricing_preference').notNull().default('both'), // fixed | hourly | both
  hourlyRate: integer('hourly_rate').notNull().default(0),
  minProjectBudget: integer('min_project_budget').notNull().default(0),
  location: text('location').notNull().default(''),
  availability: text('availability').notNull().default('available'), // available | limited | booked
  preferredCategories: jsonb('preferred_categories').$type<string[]>().notNull().default([]),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  frameworks: jsonb('frameworks').$type<string[]>().notNull().default([]),
  designTools: jsonb('design_tools').$type<string[]>().notNull().default([]),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const freelancerPortfolios = pgTable('freelancer_portfolios', {
  id: serial('id').primaryKey(),
  freelancerUserId: integer('freelancer_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  projectUrl: text('project_url').notNull().default(''),
  category: text('category').notNull().default(''),
  technologies: jsonb('technologies').$type<string[]>().notNull().default([]),
  imageData: text('image_data').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  customerUserId: integer('customer_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  businessCategory: text('business_category').notNull().default('General'),
  websiteType: text('website_type').notNull().default('Custom Web Application'),
  status: text('status').notNull().default('interviewing'), // draft | interviewing | published | in_review | assigned | completed | hidden
  visibility: text('visibility').notNull().default('public'), // public | shortlisted | private
  budgetMin: integer('budget_min'),
  budgetMax: integer('budget_max'),
  budgetLabel: text('budget_label').notNull().default('To be defined'),
  deliveryTimeline: text('delivery_timeline').notNull().default('Flexible'),
  urgency: text('urgency').notNull().default('Standard'),
  preferredTechStack: jsonb('preferred_tech_stack').$type<string[]>().notNull().default([]),
  requiredSkills: jsonb('required_skills').$type<string[]>().notNull().default([]),
  designAtmosphere: text('design_atmosphere').notNull().default('Modern Minimalist'),
  colorMode: text('color_mode').notNull().default('light'),
  primaryColor: text('primary_color').notNull().default('#101D35'),
  secondaryColor: text('secondary_color').notNull().default('#315EAB'),
  interviewProgress: integer('interview_progress').notNull().default(0),
  interviewComplete: boolean('interview_complete').notNull().default(false),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectRequirements = pgTable('project_requirements', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  data: jsonb('data').$type<ProjectBriefData>().notNull().default({}),
  aiConversation: jsonb('ai_conversation').$type<ChatMessageEntry[]>().notNull().default([]),
  completedSections: jsonb('completed_sections').$type<string[]>().notNull().default([]),
  previousInteractionId: text('previous_interaction_id'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectAttachments = pgTable('project_attachments', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  uploadedByUserId: integer('uploaded_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  category: text('category').notNull().default('reference'), // logo | reference | screenshot | document
  dataUrl: text('data_url').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const generatedPdfs = pgTable('generated_pdfs', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull().default(1),
  fileName: text('file_name').notNull(),
  title: text('title').notNull(),
  summaryNote: text('summary_note').notNull().default(''),
  pdfBase64: text('pdf_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectApplications = pgTable(
  'project_applications',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    freelancerUserId: integer('freelancer_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    coverLetter: text('cover_letter').notNull().default(''),
    proposedPrice: integer('proposed_price'),
    estimatedTimeline: text('estimated_timeline').notNull().default(''),
    portfolioHighlightUrl: text('portfolio_highlight_url').notNull().default(''),
    matchScore: integer('match_score').notNull().default(0),
    matchBreakdown: jsonb('match_breakdown').$type<MatchBreakdown>(),
    status: text('status').notNull().default('submitted'), // interested | submitted | shortlisted | accepted | rejected
    contactUnlocked: boolean('contact_unlocked').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('project_applications_unique_idx').on(table.projectId, table.freelancerUserId),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    customerUserId: integer('customer_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    freelancerUserId: integer('freelancer_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    applicationId: integer('application_id').references(() => projectApplications.id, {
      onDelete: 'set null',
    }),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conversations_unique_idx').on(
      table.projectId,
      table.customerUserId,
      table.freelancerUserId,
    ),
  ],
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull().default('info'),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  linkPath: text('link_path').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedProjects = pgTable(
  'saved_projects',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_projects_unique_idx').on(table.userId, table.projectId)],
);

export const recentlyViewedProjects = pgTable(
  'recently_viewed_projects',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('recently_viewed_unique_idx').on(table.userId, table.projectId)],
);

export const platformCategories = pgTable(
  'platform_categories',
  {
    id: serial('id').primaryKey(),
    kind: text('kind').notNull(), // category | skill
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('platform_categories_unique_idx').on(table.kind, table.name)],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterUserId: integer('reporter_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(), // user | project
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'), // open | reviewing | resolved | dismissed
  adminNote: text('admin_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
