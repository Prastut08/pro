import { GoogleGenAI } from '@google/genai';
import type { ChatMessageEntry, ProjectBriefData } from '../db/schema.ts';
import {
  formatRagContextBlock,
  getActiveLlmInfo,
  getDocumentsByDataset,
  getWeboraConfig,
  retrieveContextForTurn,
  type WeboraRagReference,
} from './webora-rag.ts';

let _aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) return null;
  if (!_aiClient) {
    _aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _aiClient;
}

const INTERVIEW_SECTIONS = [
  'A. Basic Project Information',
  'B. Website Type',
  'C. Visual Design & Branding',
  'D. Website Functionality',
  'E. Technical Requirements',
  'F. Content Requirements',
  'G. Budget & Timeline',
  'H. Additional Requirements',
] as const;

const SYSTEM_INSTRUCTION = `You are BriefReady's Senior Website Product Consultant powered by the Webora RAG knowledge base (917 curated web requirement documents across website categories, features, design, industries, technical stacks, integrations, SEO/security, content, commercial/budget, and future scalability).
You are interviewing a customer to collect every concrete detail needed to build a complete, agency-grade PROJECT REQUIREMENT DOCUMENT (PRD) — exportable as both a .TXT document and PDF — for web developers.

Your personality and behavior:
- Warm, concise, sharp, and authoritative — like a principal digital agency consultant, never a robotic form bot.
- Use the provided WEBORA RAG KNOWLEDGE CONTEXT to suggest realistic subtypes, features, integrations, design styles, and technical options tailored to the customer's website.
- Ask STRICTLY ONE clear, focused question at a time (never bundle multiple unrelated questions into one reply). Keep \`reply\` crisp and conversational (1–2 short sentences max).
- ALWAYS provide 3–5 distinct, crisp plain-string multiple-choice options in \`suggestedOptions\` (NEVER objects, only plain strings) tailored to the current question. The customer can select one or more options and/or add extra details in the writing box below.
- NEVER repeat, rephrase, or revisit a question or topic that has already been asked in the conversation history or already captured in the structured brief. ALWAYS move forward to the next unanswered requirement.
- Adapt follow-up questions dynamically to the website type (e.g., for e-commerce ask about inventory/checkout/shipping; for SaaS ask about multi-tenant roles/billing/API; for booking platforms ask about calendars/deposits/reminders; for portfolios ask about galleries/case-study templates).
- Explain technical concepts in plain English when needed, and explicitly support "I don't know — recommend what's best" by offering a thoughtful concrete recommendation and recording it.
- Flag conflicting or incomplete requirements politely in \`conflictsDetected\` (e.g., a tight 1-week timeline paired with a custom marketplace + mobile app + low budget).
- ALWAYS return 3–5 plain-string \`suggestedOptions\` tailored to the current question.
- Progress logically through all 8 sections:
  A. Basic Project Information (name, purpose, industry, target audience, problem solved, existing site)
  B. Website Type (business, e-commerce, portfolio, educational, blog, SaaS, social network, landing page, booking, custom web app)
  C. Visual Design & Branding (palette, primary/secondary hex colors, light/dark mode, style tone, typography, animations, color grading, reference sites, layout, imagery, logo & brand guidelines)
  D. Website Functionality (auth, user/admin dashboards, payments, products, cart, search/filter, booking, forms, chat, AI, database, APIs, analytics, notifications, CMS, file uploads, subscriptions, integrations, pages list)
  E. Technical Requirements (frontend, backend, database, hosting, domain, SEO, performance, security, scalability, mobile responsiveness)
  F. Content Requirements (existing copy, images/videos, logo, product descriptions, testimonials, portfolio material, what freelancer needs to create)
  G. Budget & Timeline (estimated budget min/max/label, preferred delivery date/timeline, urgency, future maintenance, long-term support)
  H. Additional Requirements (open-ended details, special considerations)
- Once sections A–G are substantially complete and H has been checked, set \`readyForConfirmation: true\` and present a clear, structured summary asking the customer to confirm before generating the final .TXT / PDF document.
- Only return valid JSON matching the requested schema. Return empty strings/arrays or null for unknown fields — NEVER overwrite existing known facts with empty values; emit ONLY newly captured or updated fields in \`briefUpdates\` (we merge them server-side).`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'ONE clear, concise consultant question (1–2 short sentences) or a crisp final confirmation message.',
    },
    activeSection: {
      type: 'string',
      description: 'One of sections A through H currently being discussed.',
    },
    completedSections: {
      type: 'array',
      items: { type: 'string' },
      description: 'List of section labels (e.g. "A. Basic Project Information") that are substantially complete.',
    },
    progressPercent: {
      type: 'integer',
      description: 'Realistic interview completion percentage between 0 and 100.',
    },
    suggestedOptions: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 plain-string multiple-choice options when natural choices exist, or [] for purely open-ended writing questions. Never return objects.',
    },
    readyForConfirmation: {
      type: 'boolean',
      description: 'True only when enough information across A–H has been collected to ask the customer for final approval to generate the TXT/PDF document.',
    },
    conflictsDetected: {
      type: 'array',
      items: { type: 'string' },
      description: 'Any conflicting or missing scope/budget/timeline items politely identified.',
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concrete agency recommendations made when the customer is unsure.',
    },
    briefUpdates: {
      type: 'object',
      description: 'Only newly learned or modified fields for the structured ProjectBriefData.',
      properties: {
        projectName: { type: 'string' },
        businessPurpose: { type: 'string' },
        industry: { type: 'string' },
        targetAudience: { type: 'string' },
        problemSolved: { type: 'string' },
        existingWebsite: { type: 'string' },
        websiteType: { type: 'string' },
        customWebsiteDescription: { type: 'string' },
        colorPalette: { type: 'string' },
        primaryColor: { type: 'string' },
        secondaryColor: { type: 'string' },
        colorMode: { type: 'string' },
        designStyle: { type: 'array', items: { type: 'string' } },
        typographyPreference: { type: 'string' },
        fontStyle: { type: 'string' },
        animations: { type: 'string' },
        colorGrading: { type: 'string' },
        referenceWebsites: { type: 'array', items: { type: 'string' } },
        preferredLayout: { type: 'string' },
        imageryPreference: { type: 'string' },
        hasLogo: { type: 'boolean' },
        logoDetails: { type: 'string' },
        hasBrandGuidelines: { type: 'boolean' },
        brandGuidelinesDetails: { type: 'string' },
        features: { type: 'array', items: { type: 'string' } },
        featureDetails: { type: 'string' },
        websitePages: { type: 'array', items: { type: 'string' } },
        integrations: { type: 'array', items: { type: 'string' } },
        preferredFrontend: { type: 'string' },
        preferredBackend: { type: 'string' },
        databasePreference: { type: 'string' },
        hostingPreference: { type: 'string' },
        hasDomain: { type: 'string' },
        seoRequirements: { type: 'string' },
        performanceExpectations: { type: 'string' },
        securityRequirements: { type: 'string' },
        scalabilityExpectations: { type: 'string' },
        mobileResponsiveness: { type: 'string' },
        needsContentCreation: { type: 'array', items: { type: 'string' } },
        budgetMin: { type: 'integer' },
        budgetMax: { type: 'integer' },
        budgetLabel: { type: 'string' },
        preferredDeliveryDate: { type: 'string' },
        deliveryTimeline: { type: 'string' },
        urgency: { type: 'string' },
        maintenanceNeeded: { type: 'string' },
        longTermSupport: { type: 'string' },
        additionalNotes: { type: 'string' },
        specialConsiderations: { type: 'string' },
        confirmedByCustomer: { type: 'boolean' },
      },
    },
  },
  required: [
    'reply',
    'activeSection',
    'completedSections',
    'progressPercent',
    'suggestedOptions',
    'readyForConfirmation',
    'briefUpdates',
  ],
};

export interface ConsultantTurnResult {
  reply: string;
  activeSection: string;
  completedSections: string[];
  progressPercent: number;
  suggestedOptions: string[];
  readyForConfirmation: boolean;
  conflictsDetected: string[];
  recommendations: string[];
  briefUpdates: Partial<ProjectBriefData>;
  interactionId: string | null;
  ragReferences: WeboraRagReference[];
  llmProvider: 'groq' | 'gemini' | 'webora-guided';
  llmModel: string;
}

export function mergeBriefData(
  existing: ProjectBriefData,
  updates: Partial<ProjectBriefData>,
): ProjectBriefData {
  const next: ProjectBriefData = { ...existing };
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      (next as Record<string, unknown>)[key] = Array.from(
        new Set(value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter(Boolean)),
      );
      continue;
    }
    (next as Record<string, unknown>)[key] = value;
  }
  return next;
}

function inferActiveSection(brief: ProjectBriefData): string {
  if (!brief.businessPurpose || !brief.targetAudience) return INTERVIEW_SECTIONS[0];
  if (!brief.websiteType) return INTERVIEW_SECTIONS[1];
  if (!brief.designStyle?.length && !brief.colorPalette && !brief.colorMode) return INTERVIEW_SECTIONS[2];
  if (!brief.features?.length) return INTERVIEW_SECTIONS[3];
  if (!brief.preferredFrontend && !brief.hostingPreference && !brief.seoRequirements) return INTERVIEW_SECTIONS[4];
  if (!brief.needsContentCreation?.length) return INTERVIEW_SECTIONS[5];
  if (!brief.budgetLabel && !brief.deliveryTimeline) return INTERVIEW_SECTIONS[6];
  return INTERVIEW_SECTIONS[7];
}

function computeCompletedSections(brief: ProjectBriefData): string[] {
  const done: string[] = [];
  if (brief.businessPurpose || brief.targetAudience) done.push(INTERVIEW_SECTIONS[0]);
  if (brief.websiteType) done.push(INTERVIEW_SECTIONS[1]);
  if (brief.designStyle?.length || brief.colorPalette || brief.colorMode) done.push(INTERVIEW_SECTIONS[2]);
  if (brief.features?.length) done.push(INTERVIEW_SECTIONS[3]);
  if (brief.preferredFrontend || brief.hostingPreference || brief.seoRequirements) done.push(INTERVIEW_SECTIONS[4]);
  if (brief.needsContentCreation?.length) done.push(INTERVIEW_SECTIONS[5]);
  if (brief.budgetLabel || brief.deliveryTimeline) done.push(INTERVIEW_SECTIONS[6]);
  if (brief.additionalNotes || brief.confirmedByCustomer) done.push(INTERVIEW_SECTIONS[7]);
  return done;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGroqJson(prompt: string, model: string): Promise<{
  parsed: Record<string, unknown>;
  id: string | null;
}> {
  const apiKey = process.env['GROQ_API_KEY'];
  if (!apiKey) throw new Error('GROQ_API_KEY is not configured.');

  const sendReq = async (useJsonMode: boolean) => {
    const body: Record<string, unknown> = {
      model,
      temperature: 0.35,
      max_tokens: 2048,
      messages: [
        {
          role: 'system',
          content: `${SYSTEM_INSTRUCTION}\n\nRespond ONLY with a valid JSON object (no markdown fences) containing keys: reply, activeSection, completedSections, progressPercent, suggestedOptions, readyForConfirmation, conflictsDetected, recommendations, briefUpdates.`,
        },
        { role: 'user', content: prompt },
      ],
    };
    if (useJsonMode) {
      body['response_format'] = { type: 'json_object' };
    }
    if (model.includes('gpt-oss')) {
      body['reasoning_effort'] = 'low';
    }
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  };

  let res = await sendReq(true);
  if (res.status === 400) {
    const firstErr = await res.text().catch(() => '');
    if (firstErr.includes('json_validate_failed') || firstErr.includes('reasoning_effort')) {
      res = await sendReq(false);
    } else {
      throw new Error(`Groq API error (${res.status}): ${firstErr.slice(0, 220)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const json = (await res.json()) as {
    id?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content ?? '';
  const parsed = extractJsonObject(content);
  if (!parsed) {
    throw new Error('Groq returned a non-JSON response.');
  }
  return { parsed, id: json.id ?? null };
}

function runWeboraGuidedFallback(params: {
  userMessage: string;
  currentBrief: ProjectBriefData;
  ragReferences: WeboraRagReference[];
  isOpening?: boolean;
  projectTitle?: string;
}): ConsultantTurnResult {
  const briefUpdates: Partial<ProjectBriefData> = {};
  const text = params.userMessage.trim();
  const lower = text.toLowerCase();
  const currentSection = inferActiveSection(params.currentBrief);
  const sectionCode = currentSection.charAt(0);

  if (!params.isOpening && text) {
    if (sectionCode === 'A') {
      if (!params.currentBrief.businessPurpose) briefUpdates.businessPurpose = text;
      else if (!params.currentBrief.targetAudience) briefUpdates.targetAudience = text;
      const industryHit = params.ragReferences.find((r) => r.dataset === 'industry_dataset');
      if (industryHit && !params.currentBrief.industry) briefUpdates.industry = industryHit.content;
    } else if (sectionCode === 'B') {
      briefUpdates.websiteType = text;
    } else if (sectionCode === 'C') {
      if (lower.includes('dark')) briefUpdates.colorMode = 'dark';
      else if (lower.includes('light')) briefUpdates.colorMode = 'light';
      else if (lower.includes('both')) briefUpdates.colorMode = 'both';
      briefUpdates.colorPalette = text;
      const styles = params.ragReferences
        .filter((r) => r.dataset === 'design_dataset')
        .map((r) => r.content)
        .slice(0, 3);
      briefUpdates.designStyle = styles.length > 0 ? styles : [text];
    } else if (sectionCode === 'D') {
      const items = text
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      briefUpdates.features = [...(params.currentBrief.features ?? []), ...items];
      briefUpdates.featureDetails = text;
      const ints = params.ragReferences
        .filter((r) => r.dataset === 'integrations_dataset')
        .map((r) => r.content)
        .slice(0, 3);
      if (ints.length > 0) briefUpdates.integrations = ints;
    } else if (sectionCode === 'E') {
      if (lower.includes('recommend')) {
        briefUpdates.preferredFrontend = 'React / Next.js + Tailwind CSS (Recommended)';
        briefUpdates.preferredBackend = 'Node.js / Express REST API (Recommended)';
        briefUpdates.databasePreference = 'PostgreSQL (Recommended)';
        briefUpdates.hostingPreference = 'Cloud Hosting with HTTPS & CDN (Recommended)';
        briefUpdates.seoRequirements = 'Semantic HTML, meta titles, sitemap, and Core Web Vitals optimization';
      } else {
        briefUpdates.preferredFrontend = text;
        briefUpdates.seoRequirements = text;
      }
    } else if (sectionCode === 'F') {
      briefUpdates.needsContentCreation = text
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (sectionCode === 'G') {
      briefUpdates.budgetLabel = text;
      const timelineMatch = text.match(/(\d+\s*(?:day|week|month|year)s?)/i);
      if (timelineMatch) briefUpdates.deliveryTimeline = timelineMatch[1];
      else if (!params.currentBrief.deliveryTimeline) briefUpdates.deliveryTimeline = '4–8 weeks (Flexible)';
    } else if (sectionCode === 'H') {
      briefUpdates.additionalNotes = text;
      if (lower.includes('confirm') || lower.includes('ready') || lower.includes('generate') || lower.includes('done')) {
        briefUpdates.confirmedByCustomer = true;
      }
    }
  }

  const merged = mergeBriefData(params.currentBrief, briefUpdates);
  const completedSections = computeCompletedSections(merged);
  const nextSection = inferActiveSection(merged);
  const nextCode = nextSection.charAt(0);
  const progressPercent = params.isOpening
    ? 8
    : Math.min(100, Math.max(15, Math.round((completedSections.length / 8) * 100)));

  const recommendations: string[] = [];
  if (params.ragReferences.length > 0) {
    recommendations.push(
      `Webora RAG matched: ${params.ragReferences
        .slice(0, 3)
        .map((r) => r.content)
        .join(', ')}`,
    );
  }

  const datasetHint = (ds: string, prefix?: string, fallback: string[] = []) => {
    const docs = getDocumentsByDataset(ds, prefix).slice(0, 4).map((d) => d.content);
    return docs.length > 0 ? docs : fallback;
  };

  let reply = '';
  let suggestedOptions: string[] = [];
  let readyForConfirmation = false;

  if (params.isOpening) {
    reply = `Welcome! I'm your BriefReady × Webora RAG AI Consultant, backed by 917 curated web requirement documents.\n\nLet's gather everything needed for "${params.projectTitle || 'your project'}" so we can generate a complete Project Requirement Document (.TXT and PDF).\n\nFirst (Section A — Basic Project Information): What is the main goal of your website, and who is your target audience?`;
    suggestedOptions = [
      'Sell products or services online',
      'Generate leads for my business',
      'Launch a SaaS or web app',
      'Showcase my portfolio and work',
    ];
  } else if (nextCode === 'A') {
    reply = `Got it! To finish Section A (Basic Project Information), who is your primary target audience and what problem does this website solve for them?`;
    suggestedOptions = [
      'Small & medium businesses',
      'Individual consumers (B2C)',
      'Students or learners',
      'Enterprise clients (B2B)',
    ];
  } else if (nextCode === 'B') {
    const cats = datasetHint('website_categories', 'name', ['Business Website', 'E-commerce Website', 'SaaS Platform', 'Portfolio Website']);
    reply = `Great context! Moving to Section B (Website Type): Which category best fits your project? From the Webora knowledge base, common options include: ${cats.join(', ')}.`;
    suggestedOptions = cats.slice(0, 4);
  } else if (nextCode === 'C') {
    const styles = datasetHint('design_dataset', 'design_styles', ['Minimal', 'Modern', 'Bold', 'Corporate']);
    reply = `Now let's cover Section C (Visual Design & Branding). What visual style, color palette, and light/dark mode do you prefer?\n\nWebora style suggestions: ${styles.join(', ')}.`;
    suggestedOptions = styles.slice(0, 4);
  } else if (nextCode === 'D') {
    const matchedFeatures = params.ragReferences
      .filter((r) => r.dataset === 'features_dataset' || r.dataset === 'integrations_dataset')
      .map((r) => r.content)
      .slice(0, 4);
    const features =
      matchedFeatures.length >= 2
        ? matchedFeatures
        : datasetHint('features_dataset', undefined, [
            'User registration and signup',
            'Payment gateway integration',
            'Admin dashboard',
            'Search and filtering',
          ]);
    reply = `Awesome! For Section D (Website Functionality), which core features or integrations do you need?\n\nRelevant Webora RAG suggestions: ${features.join(', ')}.`;
    suggestedOptions = features.slice(0, 4);
  } else if (nextCode === 'E') {
    const techs = datasetHint('technical_dataset', 'frontend', [
      'React / Next.js',
      'Tailwind CSS',
      'PostgreSQL database',
      'SEO & SSL security',
    ]);
    reply = `Next is Section E (Technical Requirements). Do you have preferred technologies, hosting, domain, or SEO/security needs? (You can also tap "Recommend what's best".)\n\nWebora references: ${techs.join(', ')}.`;
    suggestedOptions = [
      "Recommend what's best for me",
      'Fast SEO-friendly React site',
      'Full-stack with database & auth',
      'I already have a domain',
    ];
  } else if (nextCode === 'F') {
    const contentItems = datasetHint('content_dataset', undefined, [
      'Homepage copy',
      'Logo & brand assets',
      'Product images & descriptions',
      'Testimonials',
    ]);
    reply = `Almost done! For Section F (Content Requirements), which content do you already have vs. need a freelancer to create?`;
    suggestedOptions = contentItems.slice(0, 4);
  } else if (nextCode === 'G') {
    const currencies = datasetHint('commercial_dataset', 'currency', ['USD', 'INR', 'EUR', 'GBP']);
    reply = `Now Section G (Budget & Timeline): What is your estimated budget range (e.g. in ${currencies.slice(0, 3).join('/')}) and preferred delivery timeline?`;
    suggestedOptions = [
      'Under $1,000 · 2–3 weeks',
      '$1,000 – $3,000 · 4 weeks',
      '$3,000 – $7,500 · 6–8 weeks',
      'Flexible — recommend budget',
    ];
  } else {
    readyForConfirmation = true;
    reply = `We've gathered all key details across Sections A–G!\n\nSection H (Additional Requirements): Are there any special notes, compliance needs, or extra instructions to include? Whenever you're ready, click "Download .TXT" or "Generate PRD PDF" at the top to export your complete Project Requirement Document.`;
    suggestedOptions = [
      'Confirm & finalize requirements',
      'Add mobile app support later',
      'Include ongoing maintenance',
    ];
  }

  return {
    reply,
    activeSection: nextSection,
    completedSections,
    progressPercent: readyForConfirmation ? Math.max(progressPercent, 92) : progressPercent,
    suggestedOptions,
    readyForConfirmation,
    conflictsDetected: [],
    recommendations,
    briefUpdates,
    interactionId: null,
    ragReferences: params.ragReferences.slice(0, 5),
    llmProvider: 'webora-guided',
    llmModel: 'webora-rag-917',
  };
}

function toCleanString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '[object Object]' ? fallback : trimmed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const candidate = obj['label'] ?? obj['text'] ?? obj['title'] ?? obj['name'] ?? obj['value'];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

function toCleanStringArray(value: unknown, limit = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => toCleanString(item, ''))
    .filter((s) => s.length > 0 && s !== '[object Object]')
    .slice(0, limit);
}

function normalizeSectionLabel(raw: unknown, fallback: string): string {
  const str = toCleanString(raw, '');
  if (!str) return fallback;
  const code = str.charAt(0).toUpperCase();
  const match = INTERVIEW_SECTIONS.find((sec) => sec.startsWith(`${code}.`));
  return match ?? fallback;
}

function getInbuiltOptions(
  activeSection: string,
  ragReferences: WeboraRagReference[],
): string[] {
  const code = activeSection.trim().charAt(0).toUpperCase();
  const ragItems = ragReferences
    .map((r) => toCleanString(r.content, ''))
    .filter((s) => s.length > 2 && s.length <= 60 && !s.endsWith('?'));

  const defaultsBySection: Record<string, string[]> = {
    A: [
      'Sell products or services online',
      'Generate leads & inquiries',
      'Launch a SaaS or web app',
      'Build brand presence & portfolio',
    ],
    B: [
      'Business / Corporate Website',
      'E-commerce Online Store',
      'SaaS / Web Application',
      'Portfolio / Booking Platform',
    ],
    C: [
      'Minimal & Clean (Light Mode)',
      'Modern & Bold (Dark Mode)',
      'Corporate & Trustworthy',
      'Editorial & Luxury',
    ],
    D: [
      'User Accounts & Dashboards',
      'Payment Gateway & Checkout',
      'Search, Filters & Booking',
      'Admin Panel & Analytics',
    ],
    E: [
      'Recommend the best stack for me',
      'Fast SEO-optimized React / Next.js',
      'Full-stack with Auth & Database',
      'High security & scalable cloud hosting',
    ],
    F: [
      'I already have copy & images',
      'I need copywriting created',
      'I need logo & visual assets',
      'Mix of existing & new content',
    ],
    G: [
      'Under $1,000 · 2–3 weeks',
      '$1,000 – $3,000 · 4 weeks',
      '$3,000 – $7,500 · 6–8 weeks',
      'Flexible — recommend best budget',
    ],
    H: [
      'Everything looks good — finalize',
      'Add mobile app support later',
      'Include ongoing maintenance',
      'Add multi-language support',
    ],
  };

  if (code === 'C' || code === 'D' || code === 'E') {
    const merged = Array.from(new Set([...ragItems.slice(0, 2), ...(defaultsBySection[code] ?? [])]));
    return merged.slice(0, 4);
  }
  return defaultsBySection[code] ?? defaultsBySection['A'];
}

function parseConsultantResult(
  parsed: Record<string, unknown>,
  ragReferences: WeboraRagReference[],
  llmProvider: 'groq' | 'gemini',
  llmModel: string,
  interactionId: string | null,
  fallbackSection: string,
): ConsultantTurnResult {
  const cleanBriefUpdates: Partial<ProjectBriefData> = {};
  if (parsed['briefUpdates'] && typeof parsed['briefUpdates'] === 'object') {
    for (const [k, v] of Object.entries(parsed['briefUpdates'] as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) {
        const cleaned = toCleanStringArray(v, 30);
        if (cleaned.length > 0) (cleanBriefUpdates as Record<string, unknown>)[k] = cleaned;
      } else if (typeof v === 'object') {
        const cleanedStr = toCleanString(v, '');
        if (cleanedStr) (cleanBriefUpdates as Record<string, unknown>)[k] = cleanedStr;
      } else if (typeof v === 'string') {
        if (v.trim() && v.trim() !== '[object Object]') {
          (cleanBriefUpdates as Record<string, unknown>)[k] = v.trim();
        }
      } else {
        (cleanBriefUpdates as Record<string, unknown>)[k] = v;
      }
    }
  }

  const resolvedSection = normalizeSectionLabel(parsed['activeSection'], fallbackSection);
  const rawOptions = toCleanStringArray(parsed['suggestedOptions'], 5);
  const finalOptions =
    rawOptions.length >= 2 ? rawOptions : getInbuiltOptions(resolvedSection, ragReferences);

  return {
    reply: toCleanString(parsed['reply'], 'Could you tell me a bit more about your project goals?'),
    activeSection: resolvedSection,
    completedSections: toCleanStringArray(parsed['completedSections'], 8).map((s) =>
      normalizeSectionLabel(s, s),
    ),
    progressPercent: Math.max(0, Math.min(100, Number(parsed['progressPercent'] ?? 10))),
    suggestedOptions: finalOptions,
    readyForConfirmation: Boolean(parsed['readyForConfirmation']),
    conflictsDetected: toCleanStringArray(parsed['conflictsDetected'], 8),
    recommendations: toCleanStringArray(parsed['recommendations'], 8),
    briefUpdates: cleanBriefUpdates,
    interactionId,
    ragReferences: ragReferences.slice(0, 5),
    llmProvider,
    llmModel,
  };
}

export async function runConsultantTurn(params: {
  userMessage: string;
  currentBrief: ProjectBriefData;
  history: ChatMessageEntry[];
  attachmentNames?: string[];
}): Promise<ConsultantTurnResult> {
  const activeSection = inferActiveSection(params.currentBrief);
  const ragReferences = retrieveContextForTurn({
    userMessage: params.userMessage,
    currentBrief: params.currentBrief,
    activeSection,
    topK: 6,
  });
  const ragBlock = formatRagContextBlock(ragReferences);

  const previouslyAsked = params.history
    .filter((m) => m.role === 'assistant')
    .map((m, idx) => `${idx + 1}. [${m.category ?? 'General'}] ${m.content.replace(/\s+/g, ' ').slice(0, 180)}`)
    .join('\n');

  const recentTranscript = params.history
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'CUSTOMER' : 'CONSULTANT'}: ${m.content}`)
    .join('\n\n');

  const compactBrief = Object.fromEntries(
    Object.entries(params.currentBrief).filter(([, v]) => {
      if (v === null || v === undefined || v === '') return false;
      if (Array.isArray(v) && v.length === 0) return false;
      return true;
    }),
  );

  const attachmentContext =
    params.attachmentNames && params.attachmentNames.length > 0
      ? `\nUploaded reference files attached by customer: ${params.attachmentNames.join(', ')}`
      : '';

  const prompt = `Sections checklist:\n${INTERVIEW_SECTIONS.join('\n')}

Suggested next section to focus on: ${activeSection}

WEBORA RAG KNOWLEDGE CONTEXT (retrieved from webora_documents.json):
${ragBlock || '(No specific RAG hits for this message.)'}

Current structured brief collected so far (JSON):
${JSON.stringify(compactBrief)}${attachmentContext}

PREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT OR REPHRASE ANY OF THESE):
${previouslyAsked || '(None yet.)'}

Recent conversation history:
${recentTranscript || '(Starting new discovery interview.)'}

Latest customer message:
${params.userMessage}

Ask STRICTLY ONE new, non-repetitive question moving forward to the next unanswered detail. ALWAYS provide 3-5 crisp plain-string suggestedOptions tailored to this question (never return objects). Emit only newly captured or updated fields in briefUpdates as plain strings/string arrays (never nested objects).`;

  const active = getActiveLlmInfo();
  const config = getWeboraConfig();

  if (active.provider === 'groq') {
    const model = process.env['WEBORA_LLM_MODEL'] || config?.llm_model || 'openai/gpt-oss-20b';
    try {
      const { parsed, id } = await callGroqJson(prompt, model);
      return parseConsultantResult(parsed, ragReferences, 'groq', model, id, activeSection);
    } catch (err) {
      console.warn('Groq consultant turn failed, checking fallback:', err);
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });
      const rawText = interaction.output_text?.trim();
      if (rawText) {
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          return parseConsultantResult(
            parsed,
            ragReferences,
            'gemini',
            'gemini-helium',
            interaction.id ?? null,
            activeSection,
          );
        }
      }
    } catch (err) {
      console.warn('Gemini consultant turn failed, falling back to Webora guided mode:', err);
    }
  }

  return runWeboraGuidedFallback({
    userMessage: params.userMessage,
    currentBrief: params.currentBrief,
    ragReferences,
  });
}

export async function generateOpeningConsultantGreeting(projectTitle: string, websiteType?: string) {
  const ragReferences = retrieveContextForTurn({
    userMessage: `${projectTitle} ${websiteType ?? ''}`,
    currentBrief: { projectName: projectTitle, websiteType },
    activeSection: 'A. Basic Project Information',
    topK: 6,
  });
  const ragBlock = formatRagContextBlock(ragReferences);

  const prompt = `A customer just created a new website project brief titled "${projectTitle}"${
    websiteType ? ` (initial category hint: ${websiteType})` : ''
  }.

WEBORA RAG KNOWLEDGE CONTEXT:
${ragBlock || '(General website discovery)'}

Write a warm, crisp opening greeting introducing yourself as their BriefReady × Webora RAG Project Consultant and ask strictly ONE clear question from Section A (Basic Project Information) to get started. Return suggestedOptions as [] if open-ended, or 3-4 plain strings if helpful.`;

  const active = getActiveLlmInfo();
  const config = getWeboraConfig();

  if (active.provider === 'groq') {
    const model = process.env['WEBORA_LLM_MODEL'] || config?.llm_model || 'openai/gpt-oss-20b';
    try {
      const { parsed } = await callGroqJson(prompt, model);
      const resolved = normalizeSectionLabel(parsed['activeSection'], 'A. Basic Project Information');
      const opts = toCleanStringArray(parsed['suggestedOptions'], 5);
      return {
        reply: toCleanString(parsed['reply'], 'What is the main goal of your website, and who are you building it for?'),
        activeSection: resolved,
        completedSections: [],
        progressPercent: Math.max(5, Math.min(15, Number(parsed['progressPercent'] ?? 5))),
        suggestedOptions: opts.length >= 2 ? opts : getInbuiltOptions(resolved, ragReferences),
        briefUpdates:
          parsed['briefUpdates'] && typeof parsed['briefUpdates'] === 'object'
            ? (parsed['briefUpdates'] as Partial<ProjectBriefData>)
            : {},
        ragReferences: ragReferences.slice(0, 4),
        llmProvider: 'groq' as const,
        llmModel: model,
      };
    } catch (err) {
      console.warn('Groq opening greeting failed, checking fallback:', err);
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });
      const rawText = interaction.output_text?.trim();
      if (rawText) {
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          return {
            reply: toCleanString(parsed['reply'], 'What is the main goal of your website, and who are you building it for?'),
            activeSection: normalizeSectionLabel(parsed['activeSection'], 'A. Basic Project Information'),
            completedSections: [],
            progressPercent: Math.max(5, Math.min(15, Number(parsed['progressPercent'] ?? 5))),
            suggestedOptions: toCleanStringArray(parsed['suggestedOptions'], 5),
            briefUpdates:
              parsed['briefUpdates'] && typeof parsed['briefUpdates'] === 'object'
                ? (parsed['briefUpdates'] as Partial<ProjectBriefData>)
                : {},
            ragReferences: ragReferences.slice(0, 4),
            llmProvider: 'gemini' as const,
            llmModel: 'gemini-helium',
          };
        }
      }
    } catch (err) {
      console.warn('Gemini opening greeting failed, falling back to Webora guided mode:', err);
    }
  }

  const guided = runWeboraGuidedFallback({
    userMessage: '',
    currentBrief: { projectName: projectTitle, websiteType },
    ragReferences,
    isOpening: true,
    projectTitle,
  });
  return {
    reply: guided.reply,
    activeSection: guided.activeSection,
    completedSections: [],
    progressPercent: guided.progressPercent,
    suggestedOptions: guided.suggestedOptions,
    briefUpdates: guided.briefUpdates,
    ragReferences: guided.ragReferences,
    llmProvider: guided.llmProvider,
    llmModel: guided.llmModel,
  };
}
