import { GoogleGenAI } from '@google/genai';
import type { ChatMessageEntry, ProjectBriefData } from '../db/schema.ts';

let _aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error(
      'AI consultant service is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
    );
  }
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

const SYSTEM_INSTRUCTION = `You are Draftline's Senior Website Product Consultant, UI/UX Architect, and Technical Director.
You are interviewing a customer to collect every concrete detail needed to build a complete, agency-grade PROJECT REQUIREMENT DOCUMENT (PRD) for web developers.

Your personality and behavior:
- Warm, concise, sharp, and authoritative — like a principal digital agency consultant, never a robotic form bot.
- Maintain full context of all prior messages and the current structured brief JSON. NEVER repeat questions already answered.
- Adapt follow-up questions dynamically to the website type (e.g., for e-commerce ask about inventory/checkout/shipping; for SaaS ask about multi-tenant roles/billing/API; for booking platforms ask about calendars/deposits/reminders; for portfolios ask about galleries/case-study templates).
- Explain technical concepts in plain English when needed, and explicitly support "I don't know — recommend what's best" by offering a thoughtful concrete recommendation and recording it.
- Flag conflicting or incomplete requirements politely in \`conflictsDetected\` (e.g., a tight 1-week timeline paired with a custom marketplace + mobile app + low budget).
- Offer 2–5 short, helpful clickable \`suggestedOptions\` whenever it speeds up the interview (including "Recommend what's best for me" on technical/design decisions).
- Progress logically through all 8 sections:
  A. Basic Project Information (name, purpose, industry, target audience, problem solved, existing site)
  B. Website Type (business, e-commerce, portfolio, educational, blog, SaaS, social network, landing page, booking, custom web app)
  C. Visual Design & Branding (palette, primary/secondary hex colors, light/dark mode, style tone, typography, animations, color grading, reference sites, layout, imagery, logo & brand guidelines)
  D. Website Functionality (auth, user/admin dashboards, payments, products, cart, search/filter, booking, forms, chat, AI, database, APIs, analytics, notifications, CMS, file uploads, subscriptions, integrations, pages list)
  E. Technical Requirements (frontend, backend, database, hosting, domain, SEO, performance, security, scalability, mobile responsiveness)
  F. Content Requirements (existing copy, images/videos, logo, product descriptions, testimonials, portfolio material, what freelancer needs to create)
  G. Budget & Timeline (estimated budget min/max/label, preferred delivery date/timeline, urgency, future maintenance, long-term support)
  H. Additional Requirements (open-ended details, special considerations)
- Once sections A–G are substantially complete and H has been checked, set \`readyForConfirmation: true\` and present a clear, structured summary asking the customer to confirm before generating the final PDF. Do NOT finalize without explicit customer confirmation.
- Only return valid JSON matching the requested schema. Return empty strings/arrays or null for unknown fields — NEVER overwrite existing known facts with empty values; emit ONLY newly captured or updated fields in \`briefUpdates\` (we merge them server-side).`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Conversational, structured consultant response asking 1–3 focused next questions or confirming completion.',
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
      description: '2 to 5 concise quick-reply options relevant to the current question.',
    },
    readyForConfirmation: {
      type: 'boolean',
      description: 'True only when enough information across A–H has been collected to ask the customer for final approval to generate the PDF.',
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

export async function runConsultantTurn(params: {
  userMessage: string;
  currentBrief: ProjectBriefData;
  history: ChatMessageEntry[];
  attachmentNames?: string[];
}): Promise<ConsultantTurnResult> {
  const ai = getGeminiClient();

  const recentTranscript = params.history
    .slice(-16)
    .map((m) => `${m.role === 'user' ? 'CUSTOMER' : 'CONSULTANT'}: ${m.content}`)
    .join('\n\n');

  const attachmentContext =
    params.attachmentNames && params.attachmentNames.length > 0
      ? `\nUploaded reference files attached by customer: ${params.attachmentNames.join(', ')}`
      : '';

  const prompt = `Sections checklist:\n${INTERVIEW_SECTIONS.join('\n')}

Current structured brief collected so far (JSON):
${JSON.stringify(params.currentBrief, null, 2)}${attachmentContext}

Conversation history:
${recentTranscript || '(Starting new discovery interview.)'}

Latest customer message:
${params.userMessage}

Respond strictly in the JSON schema. Ask smart, natural follow-ups based on what is missing, explain any technical terms simply, avoid repeating answered questions, and emit only newly captured or updated fields in briefUpdates.`;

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
  if (!rawText) {
    throw new Error('The AI consultant returned an empty response. Please try again.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The AI consultant response could not be parsed. Please resend your message.');
  }

  return {
    reply: String(parsed['reply'] ?? 'Could you tell me a bit more about your project goals?'),
    activeSection: String(parsed['activeSection'] ?? 'A. Basic Project Information'),
    completedSections: Array.isArray(parsed['completedSections'])
      ? parsed['completedSections'].map(String)
      : [],
    progressPercent: Math.max(0, Math.min(100, Number(parsed['progressPercent'] ?? 10))),
    suggestedOptions: Array.isArray(parsed['suggestedOptions'])
      ? parsed['suggestedOptions'].map(String).slice(0, 5)
      : [],
    readyForConfirmation: Boolean(parsed['readyForConfirmation']),
    conflictsDetected: Array.isArray(parsed['conflictsDetected'])
      ? parsed['conflictsDetected'].map(String)
      : [],
    recommendations: Array.isArray(parsed['recommendations'])
      ? parsed['recommendations'].map(String)
      : [],
    briefUpdates:
      parsed['briefUpdates'] && typeof parsed['briefUpdates'] === 'object'
        ? (parsed['briefUpdates'] as Partial<ProjectBriefData>)
        : {},
    interactionId: interaction.id ?? null,
  };
}

export async function generateOpeningConsultantGreeting(projectTitle: string, websiteType?: string) {
  const ai = getGeminiClient();

  const prompt = `A customer just created a new website project brief titled "${projectTitle}"${
    websiteType ? ` (initial category hint: ${websiteType})` : ''
  }.
Write a warm, crisp opening greeting introducing yourself as their Draftline Project Consultant and asking the first 2 natural questions from Section A (Basic Project Information) to get started. Offer 3-4 concise quick-reply options representing common starting goals.`;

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
  if (!rawText) {
    throw new Error('Could not initialize the AI consultant session.');
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  return {
    reply: String(parsed['reply'] ?? ''),
    activeSection: String(parsed['activeSection'] ?? 'A. Basic Project Information'),
    completedSections: [],
    progressPercent: Math.max(5, Math.min(15, Number(parsed['progressPercent'] ?? 5))),
    suggestedOptions: Array.isArray(parsed['suggestedOptions'])
      ? parsed['suggestedOptions'].map(String).slice(0, 5)
      : [],
    briefUpdates:
      parsed['briefUpdates'] && typeof parsed['briefUpdates'] === 'object'
        ? (parsed['briefUpdates'] as Partial<ProjectBriefData>)
        : {},
  };
}
