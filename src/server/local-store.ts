import fs from 'fs';
import path from 'path';
import type { ChatMessageEntry, MatchBreakdown, ProjectBriefData } from '../db/schema.ts';

import { isPostgresConfigured } from '../db/index.ts';

// Exported for compatibility with existing imports; PG is "configured" when a
// usable connection string exists (DATABASE_URL or the legacy SQL_* variables).
export { isPostgresConfigured };

export interface LocalUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: string;
  emailVerified: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCustomerProfile {
  id: number;
  userId: number;
  fullName: string;
  companyName: string;
  industry: string;
  phone: string;
  websiteUrl: string;
  location: string;
  bio: string;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface LocalFreelancerProfile {
  id: number;
  userId: number;
  fullName: string;
  photoUrl: string;
  professionalTitle: string;
  bio: string;
  yearsExperience: number;
  portfolioUrl: string;
  githubUrl: string;
  pricingPreference: string;
  hourlyRate: number;
  minProjectBudget: number;
  location: string;
  availability: string;
  preferredCategories: string[];
  skills: string[];
  languages: string[];
  frameworks: string[];
  designTools: string[];
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface LocalPortfolioItem {
  id: number;
  freelancerUserId: number;
  title: string;
  description: string;
  projectUrl: string;
  category: string;
  technologies: string[];
  imageData: string;
  createdAt: string;
}

export interface LocalProject {
  id: number;
  customerUserId: number;
  title: string;
  summary: string;
  businessCategory: string;
  websiteType: string;
  status: string;
  visibility: string;
  budgetMin: number | null;
  budgetMax: number | null;
  budgetLabel: string;
  deliveryTimeline: string;
  urgency: string;
  preferredTechStack: string[];
  requiredSkills: string[];
  designAtmosphere: string;
  colorMode: string;
  primaryColor: string;
  secondaryColor: string;
  interviewProgress: number;
  interviewComplete: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProjectRequirements {
  projectId: number;
  data: ProjectBriefData;
  aiConversation: ChatMessageEntry[];
  completedSections: string[];
  previousInteractionId: string | null;
  updatedAt: string;
}

export interface LocalAttachment {
  id: number;
  projectId: number;
  uploadedByUserId: number;
  fileName: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  dataUrl: string;
  createdAt: string;
}

export interface LocalGeneratedPdf {
  id: number;
  projectId: number;
  version: number;
  fileName: string;
  title: string;
  summaryNote: string;
  pdfBase64: string;
  sizeBytes: number;
  createdAt: string;
}

export interface LocalApplication {
  id: number;
  projectId: number;
  freelancerUserId: number;
  coverLetter: string;
  proposedPrice: number | null;
  estimatedTimeline: string;
  portfolioHighlightUrl: string;
  matchScore: number;
  matchBreakdown: MatchBreakdown | null;
  status: string;
  contactUnlocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSavedProject {
  userId: number;
  projectId: number;
  createdAt: string;
}

export interface LocalRecentlyViewed {
  userId: number;
  projectId: number;
  viewedAt: string;
}

export interface LocalConversation {
  id: number;
  projectId: number;
  customerUserId: number;
  freelancerUserId: number;
  applicationId: number | null;
  lastMessageAt: string;
  createdAt: string;
}

export interface LocalMessage {
  id: number;
  conversationId: number;
  senderUserId: number;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface LocalNotification {
  id: number;
  userId: number;
  type: string;
  title: string;
  body: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

export interface LocalReport {
  id: number;
  reporterUserId: number;
  targetType: string;
  targetId: number;
  reason: string;
  details: string;
  status: string;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCategory {
  id: number;
  kind: 'category' | 'skill';
  name: string;
}

export interface LocalSetting {
  key: string;
  value: Record<string, unknown>;
  updatedAt: string;
}

interface StoreShape {
  nextIds: {
    user: number;
    customerProfile: number;
    freelancerProfile: number;
    portfolio: number;
    project: number;
    attachment: number;
    pdf: number;
    application: number;
    conversation: number;
    message: number;
    notification: number;
    report: number;
    category: number;
  };
  users: LocalUser[];
  customerProfiles: LocalCustomerProfile[];
  freelancerProfiles: LocalFreelancerProfile[];
  portfolios: LocalPortfolioItem[];
  projects: LocalProject[];
  requirements: Record<string, LocalProjectRequirements>;
  attachments: LocalAttachment[];
  pdfs: LocalGeneratedPdf[];
  applications: LocalApplication[];
  savedProjects: LocalSavedProject[];
  recentlyViewed: LocalRecentlyViewed[];
  conversations: LocalConversation[];
  messages: LocalMessage[];
  notifications: LocalNotification[];
  reports: LocalReport[];
  categories: LocalCategory[];
  settings: LocalSetting[];
}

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

const STORE_PATH = path.resolve(process.cwd(), 'data', 'local-store.json');

function defaultCategories(): { items: LocalCategory[]; nextId: number } {
  let id = 1;
  const items: LocalCategory[] = [
    ...DEFAULT_CATEGORIES.map((name) => ({ id: id++, kind: 'category' as const, name })),
    ...DEFAULT_SKILLS.map((name) => ({ id: id++, kind: 'skill' as const, name })),
  ];
  return { items, nextId: id };
}

function defaultStore(): StoreShape {
  const seeded = defaultCategories();
  return {
    nextIds: {
      user: 1,
      customerProfile: 1,
      freelancerProfile: 1,
      portfolio: 1,
      project: 1,
      attachment: 1,
      pdf: 1,
      application: 1,
      conversation: 1,
      message: 1,
      notification: 1,
      report: 1,
      category: seeded.nextId,
    },
    users: [],
    customerProfiles: [],
    freelancerProfiles: [],
    portfolios: [],
    projects: [],
    requirements: {},
    attachments: [],
    pdfs: [],
    applications: [],
    savedProjects: [],
    recentlyViewed: [],
    conversations: [],
    messages: [],
    notifications: [],
    reports: [],
    categories: seeded.items,
    settings: [],
  };
}

let _store: StoreShape | null = null;

function loadStore(): StoreShape {
  if (_store) return _store;
  const fallback = defaultStore();
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<StoreShape>;
      const cats = Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : fallback.categories;
      _store = {
        nextIds: {
          ...fallback.nextIds,
          ...(parsed.nextIds ?? {}),
        },
        users: Array.isArray(parsed.users) ? parsed.users : [],
        customerProfiles: Array.isArray(parsed.customerProfiles) ? parsed.customerProfiles : [],
        freelancerProfiles: Array.isArray(parsed.freelancerProfiles) ? parsed.freelancerProfiles : [],
        portfolios: Array.isArray(parsed.portfolios) ? parsed.portfolios : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        requirements: parsed.requirements && typeof parsed.requirements === 'object' ? parsed.requirements : {},
        attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
        pdfs: Array.isArray(parsed.pdfs) ? parsed.pdfs : [],
        applications: Array.isArray(parsed.applications) ? parsed.applications : [],
        savedProjects: Array.isArray(parsed.savedProjects) ? parsed.savedProjects : [],
        recentlyViewed: Array.isArray(parsed.recentlyViewed) ? parsed.recentlyViewed : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        categories: cats,
        settings: Array.isArray(parsed.settings) ? parsed.settings : [],
      };
      return _store;
    }
  } catch (err) {
    console.warn('Could not load local-store.json, starting fresh:', err);
  }
  _store = fallback;
  return _store;
}

function saveStore(store: StoreShape): void {
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist local-store.json:', err);
  }
}

export function upsertLocalUser(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
  isAdmin: boolean;
}): LocalUser {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.users.find((u) => u.uid === params.uid);
  if (existing) {
    existing.email = params.email || existing.email;
    existing.displayName = existing.displayName || params.displayName;
    existing.photoUrl = existing.photoUrl || params.photoUrl;
    existing.emailVerified = params.emailVerified || existing.emailVerified;
    if (existing.role === 'unassigned' && params.isAdmin) existing.role = 'admin';
    existing.updatedAt = now;
    saveStore(store);
    return existing;
  }

  const created: LocalUser = {
    id: store.nextIds.user++,
    uid: params.uid,
    email: params.email,
    displayName: params.displayName,
    photoUrl: params.photoUrl,
    role: params.isAdmin ? 'admin' : 'unassigned',
    emailVerified: params.emailVerified,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(created);
  saveStore(store);
  return created;
}

export function updateLocalUserRole(userId: number, role: string, fullName?: string): LocalUser | null {
  const store = loadStore();
  const user = store.users.find((u) => u.id === userId);
  if (!user) return null;
  user.role = user.role === 'admin' ? 'admin' : role;
  if (fullName) user.displayName = fullName;
  user.updatedAt = new Date().toISOString();

  if (role === 'customer' && !store.customerProfiles.some((p) => p.userId === userId)) {
    store.customerProfiles.push({
      id: store.nextIds.customerProfile++,
      userId,
      fullName: fullName || user.displayName,
      companyName: '',
      industry: '',
      phone: '',
      websiteUrl: '',
      location: '',
      bio: '',
      onboardingCompleted: false,
      updatedAt: user.updatedAt,
    });
  } else if (role === 'freelancer' && !store.freelancerProfiles.some((p) => p.userId === userId)) {
    store.freelancerProfiles.push({
      id: store.nextIds.freelancerProfile++,
      userId,
      fullName: fullName || user.displayName,
      photoUrl: user.photoUrl,
      professionalTitle: '',
      bio: '',
      yearsExperience: 0,
      portfolioUrl: '',
      githubUrl: '',
      pricingPreference: 'both',
      hourlyRate: 0,
      minProjectBudget: 0,
      location: '',
      availability: 'available',
      preferredCategories: [],
      skills: [],
      languages: [],
      frameworks: [],
      designTools: [],
      onboardingCompleted: false,
      updatedAt: user.updatedAt,
    });
  }

  saveStore(store);
  return user;
}

export function getLocalUserById(userId: number): LocalUser | null {
  return loadStore().users.find((u) => u.id === userId) ?? null;
}

export function getLocalCustomerProfile(userId: number): LocalCustomerProfile | null {
  return loadStore().customerProfiles.find((p) => p.userId === userId) ?? null;
}

export function upsertLocalCustomerProfile(
  userId: number,
  data: Omit<LocalCustomerProfile, 'id' | 'userId' | 'updatedAt'>,
): LocalCustomerProfile {
  const store = loadStore();
  const now = new Date().toISOString();
  let profile = store.customerProfiles.find((p) => p.userId === userId);
  if (profile) {
    Object.assign(profile, data, { updatedAt: now });
  } else {
    profile = { id: store.nextIds.customerProfile++, userId, ...data, updatedAt: now };
    store.customerProfiles.push(profile);
  }
  const user = store.users.find((u) => u.id === userId);
  if (user) {
    user.displayName = data.fullName || user.displayName;
    if (user.role === 'unassigned') user.role = 'customer';
    user.updatedAt = now;
  }
  saveStore(store);
  return profile;
}

export function getLocalFreelancerProfile(userId: number): LocalFreelancerProfile | null {
  return loadStore().freelancerProfiles.find((p) => p.userId === userId) ?? null;
}

export function upsertLocalFreelancerProfile(
  userId: number,
  data: Omit<LocalFreelancerProfile, 'id' | 'userId' | 'updatedAt'>,
): LocalFreelancerProfile {
  const store = loadStore();
  const now = new Date().toISOString();
  let profile = store.freelancerProfiles.find((p) => p.userId === userId);
  if (profile) {
    Object.assign(profile, data, { updatedAt: now });
  } else {
    profile = { id: store.nextIds.freelancerProfile++, userId, ...data, updatedAt: now };
    store.freelancerProfiles.push(profile);
  }
  const user = store.users.find((u) => u.id === userId);
  if (user) {
    user.displayName = data.fullName || user.displayName;
    if (data.photoUrl) user.photoUrl = data.photoUrl;
    if (user.role === 'unassigned') user.role = 'freelancer';
    user.updatedAt = now;
  }
  saveStore(store);
  return profile;
}

export function listLocalPortfolios(freelancerUserId: number): LocalPortfolioItem[] {
  return loadStore()
    .portfolios.filter((p) => p.freelancerUserId === freelancerUserId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addLocalPortfolio(
  freelancerUserId: number,
  data: Omit<LocalPortfolioItem, 'id' | 'freelancerUserId' | 'createdAt'>,
): LocalPortfolioItem {
  const store = loadStore();
  const item: LocalPortfolioItem = {
    id: store.nextIds.portfolio++,
    freelancerUserId,
    ...data,
    createdAt: new Date().toISOString(),
  };
  store.portfolios.push(item);
  saveStore(store);
  return item;
}

export function deleteLocalPortfolio(portfolioId: number, freelancerUserId: number): boolean {
  const store = loadStore();
  const idx = store.portfolios.findIndex(
    (p) => p.id === portfolioId && p.freelancerUserId === freelancerUserId,
  );
  if (idx < 0) return false;
  store.portfolios.splice(idx, 1);
  saveStore(store);
  return true;
}

export function listLocalPublicProjects(): {
  projects: LocalProject[];
  stats: { publishedProjects: number; registeredFreelancers: number };
} {
  const store = loadStore();
  const published = store.projects
    .filter((p) => p.status === 'published' && p.visibility === 'public')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  return {
    projects: published.slice(0, 6),
    stats: {
      publishedProjects: published.length,
      registeredFreelancers: store.freelancerProfiles.length,
    },
  };
}

export function listLocalProjectsForCustomer(userId: number): Array<
  LocalProject & {
    applicationCount: number;
    latestPdf: Omit<LocalGeneratedPdf, 'pdfBase64'> | null;
  }
> {
  const store = loadStore();
  return store.projects
    .filter((p) => p.customerUserId === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => {
      const applicationCount = store.applications.filter((a) => a.projectId === p.id).length;
      const projectPdfs = store.pdfs
        .filter((pdf) => pdf.projectId === p.id)
        .sort((a, b) => b.version - a.version);
      const latest = projectPdfs[0]
        ? (({ pdfBase64: _b, ...rest }) => rest)(projectPdfs[0])
        : null;
      return { ...p, applicationCount, latestPdf: latest };
    });
}

export function createLocalProject(params: {
  customerUserId: number;
  title: string;
  websiteType: string;
  businessCategory: string;
}): LocalProject {
  const store = loadStore();
  const now = new Date().toISOString();
  const project: LocalProject = {
    id: store.nextIds.project++,
    customerUserId: params.customerUserId,
    title: params.title,
    summary: '',
    businessCategory: params.businessCategory,
    websiteType: params.websiteType,
    status: 'interviewing',
    visibility: 'private',
    budgetMin: null,
    budgetMax: null,
    budgetLabel: 'TBD',
    deliveryTimeline: 'TBD',
    urgency: 'standard',
    preferredTechStack: [],
    requiredSkills: [],
    designAtmosphere: '',
    colorMode: 'light',
    primaryColor: '#101D35',
    secondaryColor: '#315EAB',
    interviewProgress: 0,
    interviewComplete: false,
    publishedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  store.requirements[String(project.id)] = {
    projectId: project.id,
    data: {
      projectName: params.title,
      websiteType: params.websiteType,
      industry: params.businessCategory,
    },
    aiConversation: [],
    completedSections: [],
    previousInteractionId: null,
    updatedAt: now,
  };
  saveStore(store);
  return project;
}

export function getLocalProject(projectId: number): LocalProject | null {
  return loadStore().projects.find((p) => p.id === projectId) ?? null;
}

export function listLocalAllPublishedProjects(): LocalProject[] {
  return loadStore()
    .projects.filter((p) => p.status === 'published' && p.visibility === 'public')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
}

export function updateLocalProject(
  projectId: number,
  patch: Partial<LocalProject>,
): LocalProject | null {
  const store = loadStore();
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) return null;
  Object.assign(project, patch, { updatedAt: new Date().toISOString() });
  saveStore(store);
  return project;
}

export function deleteLocalProject(projectId: number, userId: number): boolean {
  const store = loadStore();
  const idx = store.projects.findIndex(
    (p) => p.id === projectId && p.customerUserId === userId,
  );
  if (idx < 0) return false;
  store.projects.splice(idx, 1);
  delete store.requirements[String(projectId)];
  store.attachments = store.attachments.filter((a) => a.projectId !== projectId);
  store.pdfs = store.pdfs.filter((p) => p.projectId !== projectId);
  store.applications = store.applications.filter((a) => a.projectId !== projectId);
  store.savedProjects = store.savedProjects.filter((s) => s.projectId !== projectId);
  store.recentlyViewed = store.recentlyViewed.filter((r) => r.projectId !== projectId);
  saveStore(store);
  return true;
}

export function getLocalRequirements(projectId: number): LocalProjectRequirements | null {
  return loadStore().requirements[String(projectId)] ?? null;
}

export function upsertLocalRequirements(
  projectId: number,
  patch: Partial<LocalProjectRequirements>,
): LocalProjectRequirements {
  const store = loadStore();
  const key = String(projectId);
  const now = new Date().toISOString();
  const existing = store.requirements[key];
  const next: LocalProjectRequirements = {
    projectId,
    data: patch.data ?? existing?.data ?? {},
    aiConversation: patch.aiConversation ?? existing?.aiConversation ?? [],
    completedSections: patch.completedSections ?? existing?.completedSections ?? [],
    previousInteractionId:
      patch.previousInteractionId !== undefined
        ? patch.previousInteractionId
        : (existing?.previousInteractionId ?? null),
    updatedAt: now,
  };
  store.requirements[key] = next;
  saveStore(store);
  return next;
}

export function listLocalAttachments(projectId: number): LocalAttachment[] {
  return loadStore()
    .attachments.filter((a) => a.projectId === projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addLocalAttachment(
  data: Omit<LocalAttachment, 'id' | 'createdAt'>,
): LocalAttachment {
  const store = loadStore();
  const att: LocalAttachment = {
    id: store.nextIds.attachment++,
    ...data,
    createdAt: new Date().toISOString(),
  };
  store.attachments.push(att);
  saveStore(store);
  return att;
}

export function deleteLocalAttachment(
  attachmentId: number,
  projectId: number,
  userId: number,
): boolean {
  const store = loadStore();
  const idx = store.attachments.findIndex(
    (a) => a.id === attachmentId && a.projectId === projectId && a.uploadedByUserId === userId,
  );
  if (idx < 0) return false;
  store.attachments.splice(idx, 1);
  saveStore(store);
  return true;
}

export function listLocalPdfs(projectId: number): Array<Omit<LocalGeneratedPdf, 'pdfBase64'>> {
  return loadStore()
    .pdfs.filter((p) => p.projectId === projectId)
    .sort((a, b) => b.version - a.version)
    .map(({ pdfBase64: _b, ...rest }) => rest);
}

export function getLocalPdfById(pdfId: number): LocalGeneratedPdf | null {
  return loadStore().pdfs.find((p) => p.id === pdfId) ?? null;
}

export function addLocalPdf(
  data: Omit<LocalGeneratedPdf, 'id' | 'createdAt'>,
): Omit<LocalGeneratedPdf, 'pdfBase64'> {
  const store = loadStore();
  const pdf: LocalGeneratedPdf = {
    id: store.nextIds.pdf++,
    ...data,
    createdAt: new Date().toISOString(),
  };
  store.pdfs.push(pdf);
  saveStore(store);
  const { pdfBase64: _b, ...meta } = pdf;
  return meta;
}

export function toggleLocalSavedProject(userId: number, projectId: number): boolean {
  const store = loadStore();
  const idx = store.savedProjects.findIndex(
    (s) => s.userId === userId && s.projectId === projectId,
  );
  if (idx >= 0) {
    store.savedProjects.splice(idx, 1);
    saveStore(store);
    return false;
  }
  store.savedProjects.push({ userId, projectId, createdAt: new Date().toISOString() });
  saveStore(store);
  return true;
}

export function listLocalSavedProjectIds(userId: number): Set<number> {
  return new Set(
    loadStore()
      .savedProjects.filter((s) => s.userId === userId)
      .map((s) => s.projectId),
  );
}

export function recordLocalRecentView(userId: number, projectId: number): void {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.recentlyViewed.find(
    (r) => r.userId === userId && r.projectId === projectId,
  );
  if (existing) existing.viewedAt = now;
  else store.recentlyViewed.push({ userId, projectId, viewedAt: now });
  saveStore(store);
}

export function listLocalRecentProjectIds(userId: number): number[] {
  return loadStore()
    .recentlyViewed.filter((r) => r.userId === userId)
    .sort((a, b) => b.viewedAt.localeCompare(a.viewedAt))
    .map((r) => r.projectId);
}

export function upsertLocalApplication(
  params: Omit<LocalApplication, 'id' | 'contactUnlocked' | 'createdAt' | 'updatedAt'>,
): LocalApplication {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.applications.find(
    (a) => a.projectId === params.projectId && a.freelancerUserId === params.freelancerUserId,
  );
  if (existing) {
    Object.assign(existing, params, { updatedAt: now });
    saveStore(store);
    return existing;
  }
  const created: LocalApplication = {
    id: store.nextIds.application++,
    ...params,
    contactUnlocked: false,
    createdAt: now,
    updatedAt: now,
  };
  store.applications.push(created);
  saveStore(store);
  return created;
}

export function getLocalApplicationById(applicationId: number): LocalApplication | null {
  return loadStore().applications.find((a) => a.id === applicationId) ?? null;
}

export function getLocalApplicationForUser(
  projectId: number,
  freelancerUserId: number,
): LocalApplication | null {
  return (
    loadStore().applications.find(
      (a) => a.projectId === projectId && a.freelancerUserId === freelancerUserId,
    ) ?? null
  );
}

export function listLocalApplicationsForFreelancer(freelancerUserId: number) {
  const store = loadStore();
  return store.applications
    .filter((a) => a.freelancerUserId === freelancerUserId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((application) => {
      const p = store.projects.find((proj) => proj.id === application.projectId);
      return {
        application,
        project: p
          ? {
              id: p.id,
              title: p.title,
              websiteType: p.websiteType,
              businessCategory: p.businessCategory,
              budgetLabel: p.budgetLabel,
              deliveryTimeline: p.deliveryTimeline,
              status: p.status,
            }
          : null,
      };
    })
    .filter((row) => row.project !== null);
}

export function listLocalApplicationsForProject(projectId: number) {
  const store = loadStore();
  return store.applications
    .filter((a) => a.projectId === projectId)
    .sort((a, b) => b.matchScore - a.matchScore || b.createdAt.localeCompare(a.createdAt))
    .map((app) => {
      const u = store.users.find((usr) => usr.id === app.freelancerUserId) ?? null;
      const profile = store.freelancerProfiles.find((fp) => fp.userId === app.freelancerUserId) ?? null;
      const portfolios = store.portfolios.filter((pf) => pf.freelancerUserId === app.freelancerUserId);
      return {
        ...app,
        freelancer: {
          user: u
            ? { id: u.id, email: u.email, displayName: u.displayName, photoUrl: u.photoUrl }
            : null,
          profile,
          portfolios,
        },
      };
    });
}

export function updateLocalApplicationStatus(
  applicationId: number,
  status: string,
): LocalApplication | null {
  const store = loadStore();
  const app = store.applications.find((a) => a.id === applicationId);
  if (!app) return null;
  app.status = status;
  if (status === 'shortlisted' || status === 'accepted') app.contactUnlocked = true;
  app.updatedAt = new Date().toISOString();
  saveStore(store);
  return app;
}

export function upsertLocalConversation(params: {
  projectId: number;
  customerUserId: number;
  freelancerUserId: number;
  applicationId?: number | null;
}): LocalConversation {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.conversations.find(
    (c) =>
      c.projectId === params.projectId &&
      c.customerUserId === params.customerUserId &&
      c.freelancerUserId === params.freelancerUserId,
  );
  if (existing) {
    if (params.applicationId !== undefined) existing.applicationId = params.applicationId;
    existing.lastMessageAt = now;
    saveStore(store);
    return existing;
  }
  const conv: LocalConversation = {
    id: store.nextIds.conversation++,
    projectId: params.projectId,
    customerUserId: params.customerUserId,
    freelancerUserId: params.freelancerUserId,
    applicationId: params.applicationId ?? null,
    lastMessageAt: now,
    createdAt: now,
  };
  store.conversations.push(conv);
  saveStore(store);
  return conv;
}

export function getLocalConversation(conversationId: number): LocalConversation | null {
  return loadStore().conversations.find((c) => c.id === conversationId) ?? null;
}

export function listLocalConversationsForUser(userId: number) {
  const store = loadStore();
  return store.conversations
    .filter((c) => c.customerUserId === userId || c.freelancerUserId === userId)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .map((c) => {
      const otherId = c.customerUserId === userId ? c.freelancerUserId : c.customerUserId;
      const p = store.projects.find((proj) => proj.id === c.projectId);
      const u = store.users.find((usr) => usr.id === otherId);
      const convMsgs = store.messages
        .filter((m) => m.conversationId === c.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const unreadCount = convMsgs.filter((m) => !m.isRead && m.senderUserId !== userId).length;
      return {
        ...c,
        project: p ? { id: p.id, title: p.title, status: p.status } : null,
        participant: u
          ? { id: u.id, displayName: u.displayName, photoUrl: u.photoUrl, role: u.role }
          : null,
        lastMessage: convMsgs[0] ?? null,
        unreadCount,
      };
    });
}

export function listLocalMessages(conversationId: number, readerUserId: number): LocalMessage[] {
  const store = loadStore();
  let changed = false;
  const rows = store.messages
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const m of rows) {
    if (!m.isRead && m.senderUserId !== readerUserId) {
      m.isRead = true;
      changed = true;
    }
  }
  if (changed) saveStore(store);
  return rows;
}

export function addLocalMessage(
  conversationId: number,
  senderUserId: number,
  body: string,
): LocalMessage {
  const store = loadStore();
  const now = new Date().toISOString();
  const msg: LocalMessage = {
    id: store.nextIds.message++,
    conversationId,
    senderUserId,
    body,
    isRead: false,
    createdAt: now,
  };
  store.messages.push(msg);
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (conv) conv.lastMessageAt = now;
  saveStore(store);
  return msg;
}

export function addLocalNotification(
  data: Omit<LocalNotification, 'id' | 'isRead' | 'createdAt'>,
): LocalNotification {
  const store = loadStore();
  const notif: LocalNotification = {
    id: store.nextIds.notification++,
    ...data,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  store.notifications.push(notif);
  saveStore(store);
  return notif;
}

export function listLocalNotifications(userId: number): LocalNotification[] {
  return loadStore()
    .notifications.filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
}

export function markAllLocalNotificationsRead(userId: number): void {
  const store = loadStore();
  for (const n of store.notifications) {
    if (n.userId === userId) n.isRead = true;
  }
  saveStore(store);
}

export function addLocalReport(
  data: Omit<LocalReport, 'id' | 'status' | 'adminNote' | 'createdAt' | 'updatedAt'>,
): LocalReport {
  const store = loadStore();
  const now = new Date().toISOString();
  const report: LocalReport = {
    id: store.nextIds.report++,
    ...data,
    status: 'open',
    adminNote: '',
    createdAt: now,
    updatedAt: now,
  };
  store.reports.push(report);
  saveStore(store);
  return report;
}

export function listLocalCategories() {
  const rows = [...loadStore().categories].sort((a, b) => a.name.localeCompare(b.name));
  return {
    categories: rows.filter((r) => r.kind === 'category'),
    skills: rows.filter((r) => r.kind === 'skill'),
  };
}

export function getLocalAdminOverview() {
  const store = loadStore();
  return {
    stats: {
      totalUsers: store.users.length,
      customers: store.users.filter((u) => u.role === 'customer').length,
      freelancers: store.users.filter((u) => u.role === 'freelancer').length,
      totalProjects: store.projects.length,
      publishedProjects: store.projects.filter((p) => p.status === 'published').length,
      totalApplications: store.applications.length,
      openReports: store.reports.filter((r) => r.status === 'open').length,
    },
    users: [...store.users].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    projects: [...store.projects].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    applications: [...store.applications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    reports: [...store.reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    categories: [...store.categories].sort((a, b) => a.name.localeCompare(b.name)),
    settings: store.settings,
  };
}

export function updateLocalAdminUser(
  userId: number,
  patch: { status?: string; role?: string },
): LocalUser | null {
  const store = loadStore();
  const user = store.users.find((u) => u.id === userId);
  if (!user) return null;
  if (patch.status) user.status = patch.status;
  if (patch.role) user.role = patch.role;
  user.updatedAt = new Date().toISOString();
  saveStore(store);
  return user;
}

export function updateLocalAdminReport(
  reportId: number,
  patch: { status: string; adminNote: string },
): LocalReport | null {
  const store = loadStore();
  const report = store.reports.find((r) => r.id === reportId);
  if (!report) return null;
  report.status = patch.status;
  report.adminNote = patch.adminNote;
  report.updatedAt = new Date().toISOString();
  saveStore(store);
  return report;
}

export function addLocalCategory(kind: 'category' | 'skill', name: string): LocalCategory {
  const store = loadStore();
  const existing = store.categories.find(
    (c) => c.kind === kind && c.name.toLowerCase() === name.toLowerCase(),
  );
  if (existing) return existing;
  const item: LocalCategory = { id: store.nextIds.category++, kind, name };
  store.categories.push(item);
  saveStore(store);
  return item;
}

export function deleteLocalCategory(id: number): void {
  const store = loadStore();
  store.categories = store.categories.filter((c) => c.id !== id);
  saveStore(store);
}

export function upsertLocalSetting(key: string, value: Record<string, unknown>): LocalSetting {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.settings.find((s) => s.key === key);
  if (existing) {
    existing.value = value;
    existing.updatedAt = now;
    saveStore(store);
    return existing;
  }
  const setting: LocalSetting = { key, value, updatedAt: now };
  store.settings.push(setting);
  saveStore(store);
  return setting;
}
