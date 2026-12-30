import fs from 'fs';
import path from 'path';
import type { ChatMessageEntry, ProjectBriefData } from '../db/schema.ts';

export interface WeboraConfig {
  embedding_model: string;
  embedding_dimension: number;
  total_documents: number;
  llm_provider: string;
  llm_model: string;
}

export interface WeboraDocument {
  dataset: string;
  category: string;
  content: string;
}

export interface WeboraRagReference {
  dataset: string;
  category: string;
  content: string;
  score: number;
}

export interface WeboraRagStatus {
  loaded: boolean;
  dataDir: string;
  config: WeboraConfig | null;
  totalDocuments: number;
  datasetCounts: Record<string, number>;
  faissIndexBytes: number;
  faissIndexPresent: boolean;
  activeLlmProvider: 'groq' | 'gemini' | 'webora-guided';
  activeLlmModel: string;
}

interface IndexedDoc extends WeboraDocument {
  tokens: string[];
  tokenSet: Set<string>;
  tf: Map<string, number>;
  lowerContent: string;
  lowerCategory: string;
  length: number;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'its', 'me', 'my', 'need', 'needs', 'of', 'on', 'or', 'our',
  'please', 'should', 'that', 'the', 'their', 'this', 'to', 'use', 'want', 'we',
  'website', 'web', 'with', 'would', 'you', 'your', 'can', 'could', 'like', 'some',
  'also', 'very', 'just', 'about', 'what', 'which', 'how', 'make', 'build', 'create',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+/\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

let _loaded = false;
let _config: WeboraConfig | null = null;
let _docs: IndexedDoc[] = [];
let _datasetCounts: Record<string, number> = {};
let _idf: Map<string, number> = new Map();
let _avgDocLen = 1;
let _faissIndexBytes = 0;
let _faissIndexPresent = false;
let _resolvedDataDir = '';

function resolveWeboraDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'webora_ai'),
    path.resolve(process.cwd(), 'pro', 'data', 'webora_ai'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'webora_documents.json'))) {
      return dir;
    }
  }
  return candidates[0];
}

function ensureLoaded(): void {
  if (_loaded) return;
  _loaded = true;
  _resolvedDataDir = resolveWeboraDataDir();

  const configPath = path.join(_resolvedDataDir, 'webora_config.json');
  const docsPath = path.join(_resolvedDataDir, 'webora_documents.json');
  const faissPath = path.join(_resolvedDataDir, 'webora_faiss.index');

  try {
    if (fs.existsSync(configPath)) {
      _config = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as WeboraConfig;
    }
  } catch (err) {
    console.warn('Could not read webora_config.json:', err);
  }

  try {
    if (fs.existsSync(faissPath)) {
      const stat = fs.statSync(faissPath);
      _faissIndexBytes = stat.size;
      _faissIndexPresent = stat.size > 0;
    }
  } catch (err) {
    console.warn('Could not stat webora_faiss.index:', err);
  }

  try {
    if (!fs.existsSync(docsPath)) {
      console.warn(`Webora knowledge base not found at ${docsPath}`);
      return;
    }
    const rawDocs = JSON.parse(fs.readFileSync(docsPath, 'utf-8')) as WeboraDocument[];
    const df = new Map<string, number>();
    let totalLen = 0;

    _docs = rawDocs.map((doc) => {
      const combined = `${doc.dataset.replace(/_/g, ' ')} ${doc.category.replace(/[>_]/g, ' ')} ${doc.content}`;
      const tokens = tokenize(combined);
      const tf = new Map<string, number>();
      const tokenSet = new Set<string>();
      for (const t of tokens) {
        tf.set(t, (tf.get(t) ?? 0) + 1);
        tokenSet.add(t);
      }
      for (const t of tokenSet) {
        df.set(t, (df.get(t) ?? 0) + 1);
      }
      totalLen += tokens.length || 1;
      _datasetCounts[doc.dataset] = (_datasetCounts[doc.dataset] ?? 0) + 1;

      return {
        ...doc,
        tokens,
        tokenSet,
        tf,
        lowerContent: doc.content.toLowerCase(),
        lowerCategory: doc.category.toLowerCase(),
        length: tokens.length || 1,
      };
    });

    const N = _docs.length || 1;
    _avgDocLen = totalLen / N;
    _idf = new Map<string, number>();
    for (const [term, count] of df.entries()) {
      _idf.set(term, Math.log(1 + (N - count + 0.5) / (count + 0.5)));
    }
  } catch (err) {
    console.error('Failed to load Webora documents:', err);
  }
}

export function getWeboraConfig(): WeboraConfig | null {
  ensureLoaded();
  return _config;
}

export function getActiveLlmInfo(): {
  provider: 'groq' | 'gemini' | 'webora-guided';
  model: string;
} {
  ensureLoaded();
  if (process.env['GROQ_API_KEY']) {
    return {
      provider: 'groq',
      model: process.env['WEBORA_LLM_MODEL'] || _config?.llm_model || 'openai/gpt-oss-20b',
    };
  }
  if (process.env['GEMINI_API_KEY']) {
    return {
      provider: 'gemini',
      model: 'gemini-helium',
    };
  }
  return {
    provider: 'webora-guided',
    model: 'webora-rag-917',
  };
}

export function getWeboraRagStatus(): WeboraRagStatus {
  ensureLoaded();
  const active = getActiveLlmInfo();
  return {
    loaded: _docs.length > 0,
    dataDir: _resolvedDataDir,
    config: _config,
    totalDocuments: _docs.length,
    datasetCounts: { ..._datasetCounts },
    faissIndexBytes: _faissIndexBytes,
    faissIndexPresent: _faissIndexPresent,
    activeLlmProvider: active.provider,
    activeLlmModel: active.model,
  };
}

export function getDocumentsByDataset(dataset: string, categoryPrefix?: string): WeboraDocument[] {
  ensureLoaded();
  const prefix = categoryPrefix?.toLowerCase();
  return _docs
    .filter((d) => d.dataset === dataset && (!prefix || d.lowerCategory.includes(prefix)))
    .map(({ dataset: ds, category, content }) => ({ dataset: ds, category, content }));
}

export function searchWeboraKnowledge(
  query: string,
  options?: {
    topK?: number;
    datasets?: string[];
  },
): WeboraRagReference[] {
  ensureLoaded();
  if (_docs.length === 0) return [];

  const topK = options?.topK ?? 8;
  const datasetFilter = options?.datasets ? new Set(options.datasets) : null;
  const lowerQuery = query.toLowerCase().trim();
  const queryTokens = tokenize(query);

  if (queryTokens.length === 0 && !lowerQuery) return [];

  const k1 = 1.4;
  const b = 0.75;
  const scored: WeboraRagReference[] = [];

  for (const doc of _docs) {
    if (datasetFilter && !datasetFilter.has(doc.dataset)) continue;

    let score = 0;
    for (const term of queryTokens) {
      const freq = doc.tf.get(term);
      if (freq) {
        const idf = _idf.get(term) ?? 0.5;
        score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (doc.length / _avgDocLen))));
      } else if (term.length >= 4 && doc.lowerContent.includes(term)) {
        score += 0.35;
      } else if (term.length >= 4 && doc.lowerCategory.includes(term)) {
        score += 0.25;
      }
    }

    if (lowerQuery.length >= 4 && doc.lowerContent.includes(lowerQuery)) {
      score += 2.5;
    }

    if (score > 0.1) {
      scored.push({
        dataset: doc.dataset,
        category: doc.category,
        content: doc.content,
        score: Number(score.toFixed(3)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

const SECTION_DATASETS: Record<string, string[]> = {
  A: ['industry_dataset', 'website_categories'],
  B: ['website_categories', 'industry_dataset'],
  C: ['design_dataset'],
  D: ['features_dataset', 'integrations_dataset'],
  E: ['technical_dataset', 'seo_security_dataset'],
  F: ['content_dataset'],
  G: ['commercial_dataset', 'future_dataset'],
  H: ['future_dataset', 'seo_security_dataset'],
};

export function retrieveContextForTurn(params: {
  userMessage: string;
  currentBrief: ProjectBriefData;
  activeSection?: string;
  topK?: number;
}): WeboraRagReference[] {
  ensureLoaded();
  if (_docs.length === 0) return [];

  const sectionLetter = (params.activeSection ?? '').trim().charAt(0).toUpperCase();
  const preferredDatasets = SECTION_DATASETS[sectionLetter];

  const queryParts = [
    params.userMessage,
    params.currentBrief.websiteType ?? '',
    params.currentBrief.industry ?? '',
    ...(params.currentBrief.features ?? []).slice(0, 4),
    ...(params.currentBrief.designStyle ?? []).slice(0, 3),
  ].filter(Boolean);

  const query = queryParts.join(' ');
  const directHits = searchWeboraKnowledge(query, { topK: params.topK ?? 8 });
  const sectionHits = preferredDatasets
    ? searchWeboraKnowledge(
        `${params.currentBrief.websiteType ?? ''} ${params.currentBrief.industry ?? ''} ${params.userMessage}`,
        { topK: 5, datasets: preferredDatasets },
      )
    : [];

  const merged = new Map<string, WeboraRagReference>();
  for (const hit of [...directHits, ...sectionHits]) {
    const key = `${hit.dataset}::${hit.category}::${hit.content}`;
    const existing = merged.get(key);
    if (!existing || hit.score > existing.score) {
      merged.set(key, hit);
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, params.topK ?? 10);
}

export function formatRagContextBlock(refs: WeboraRagReference[]): string {
  if (refs.length === 0) return '';
  return refs
    .map(
      (r, idx) =>
        `[${idx + 1}] (${r.dataset} | ${r.category}): ${r.content}`,
    )
    .join('\n');
}

function listOrFallback(items: string[] | undefined, fallback = 'Not specified'): string {
  if (!items || items.length === 0) return fallback;
  return items.join(', ');
}

function valueOrFallback(value: string | number | boolean | null | undefined, fallback = 'Not specified'): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const s = String(value).trim();
  return s.length > 0 ? s : fallback;
}

export function buildProjectRequirementTxt(params: {
  projectId: number;
  projectTitle: string;
  websiteType?: string;
  industry?: string;
  brief: ProjectBriefData;
  completedSections: string[];
  conversation: ChatMessageEntry[];
  attachmentNames?: string[];
  progressPercent?: number;
}): string {
  ensureLoaded();
  const { brief, conversation } = params;
  const now = new Date().toISOString();
  const status = getWeboraRagStatus();
  const divider = '='.repeat(76);
  const subDivider = '-'.repeat(76);

  const lines: string[] = [
    divider,
    'PROJECT REQUIREMENT DOCUMENT (PRD)',
    `Project: ${brief.projectName || params.projectTitle}`,
    `Generated By: BriefReady × Webora RAG AI Consultant (${status.totalDocuments} knowledge docs)`,
    `Generated At: ${now}`,
    `Project ID: ${params.projectId}`,
    `Discovery Progress: ${params.progressPercent ?? 0}%`,
    `Customer Confirmed: ${brief.confirmedByCustomer ? 'Yes' : 'Pending confirmation'}`,
    divider,
    '',
    'A. BASIC PROJECT INFORMATION',
    subDivider,
    `Project Name        : ${valueOrFallback(brief.projectName || params.projectTitle)}`,
    `Industry / Domain   : ${valueOrFallback(brief.industry || params.industry)}`,
    `Business Purpose    : ${valueOrFallback(brief.businessPurpose)}`,
    `Target Audience     : ${valueOrFallback(brief.targetAudience)}`,
    `Problem Solved      : ${valueOrFallback(brief.problemSolved)}`,
    `Existing Website    : ${valueOrFallback(brief.existingWebsite)}`,
    '',
    'B. WEBSITE TYPE & CATEGORY',
    subDivider,
    `Website Type        : ${valueOrFallback(brief.websiteType || params.websiteType)}`,
    `Custom Description  : ${valueOrFallback(brief.customWebsiteDescription)}`,
    '',
    'C. VISUAL DESIGN & BRANDING',
    subDivider,
    `Color Palette       : ${valueOrFallback(brief.colorPalette)}`,
    `Primary Color       : ${valueOrFallback(brief.primaryColor)}`,
    `Secondary Color     : ${valueOrFallback(brief.secondaryColor)}`,
    `Color Mode          : ${valueOrFallback(brief.colorMode)}`,
    `Design Style        : ${listOrFallback(brief.designStyle)}`,
    `Typography / Fonts  : ${valueOrFallback(brief.typographyPreference || brief.fontStyle)}`,
    `Animations / Motion : ${valueOrFallback(brief.animations)}`,
    `Color Grading       : ${valueOrFallback(brief.colorGrading)}`,
    `Preferred Layout    : ${valueOrFallback(brief.preferredLayout)}`,
    `Imagery Preference  : ${valueOrFallback(brief.imageryPreference)}`,
    `Reference Websites  : ${listOrFallback(brief.referenceWebsites)}`,
    `Has Existing Logo   : ${valueOrFallback(brief.hasLogo)}`,
    `Logo Details        : ${valueOrFallback(brief.logoDetails)}`,
    `Brand Guidelines    : ${valueOrFallback(brief.hasBrandGuidelines)}`,
    `Guidelines Details  : ${valueOrFallback(brief.brandGuidelinesDetails)}`,
    '',
    'D. WEBSITE FUNCTIONALITY & INTEGRATIONS',
    subDivider,
    `Core Features       : ${listOrFallback(brief.features)}`,
    `Feature Details     : ${valueOrFallback(brief.featureDetails)}`,
    `Required Pages      : ${listOrFallback(brief.websitePages)}`,
    `Integrations        : ${listOrFallback(brief.integrations)}`,
    '',
    'E. TECHNICAL REQUIREMENTS',
    subDivider,
    `Frontend            : ${valueOrFallback(brief.preferredFrontend)}`,
    `Backend             : ${valueOrFallback(brief.preferredBackend)}`,
    `Database            : ${valueOrFallback(brief.databasePreference)}`,
    `Hosting             : ${valueOrFallback(brief.hostingPreference)}`,
    `Domain Status       : ${valueOrFallback(brief.hasDomain)}`,
    `SEO Requirements    : ${valueOrFallback(brief.seoRequirements)}`,
    `Performance         : ${valueOrFallback(brief.performanceExpectations)}`,
    `Security            : ${valueOrFallback(brief.securityRequirements)}`,
    `Scalability         : ${valueOrFallback(brief.scalabilityExpectations)}`,
    `Mobile Responsive   : ${valueOrFallback(brief.mobileResponsiveness)}`,
    '',
    'F. CONTENT REQUIREMENTS',
    subDivider,
    `Content Needed      : ${listOrFallback(brief.needsContentCreation)}`,
  ];

  if (brief.contentAvailability && Object.keys(brief.contentAvailability).length > 0) {
    lines.push('Content Availability:');
    for (const [k, v] of Object.entries(brief.contentAvailability)) {
      lines.push(`  - ${k}: ${v}`);
    }
  }

  lines.push(
    '',
    'G. BUDGET & TIMELINE',
    subDivider,
    `Budget Label        : ${valueOrFallback(brief.budgetLabel)}`,
    `Budget Min          : ${brief.budgetMin !== undefined && brief.budgetMin !== null ? String(brief.budgetMin) : 'Not specified'}`,
    `Budget Max          : ${brief.budgetMax !== undefined && brief.budgetMax !== null ? String(brief.budgetMax) : 'Not specified'}`,
    `Delivery Timeline   : ${valueOrFallback(brief.deliveryTimeline)}`,
    `Target Launch Date  : ${valueOrFallback(brief.preferredDeliveryDate)}`,
    `Urgency             : ${valueOrFallback(brief.urgency)}`,
    `Maintenance Needed  : ${valueOrFallback(brief.maintenanceNeeded)}`,
    `Long-Term Support   : ${valueOrFallback(brief.longTermSupport)}`,
    '',
    'H. ADDITIONAL REQUIREMENTS & NOTES',
    subDivider,
    `Additional Notes    : ${valueOrFallback(brief.additionalNotes)}`,
    `Special Notes       : ${valueOrFallback(brief.specialConsiderations)}`,
    `Completed Sections  : ${listOrFallback(params.completedSections)}`,
  );

  if (params.attachmentNames && params.attachmentNames.length > 0) {
    lines.push(`Attached Files      : ${params.attachmentNames.join(', ')}`);
  }

  if (brief.openConflicts && brief.openConflicts.length > 0) {
    lines.push('', 'CONFLICTS / SCOPE CONSIDERATIONS', subDivider);
    for (const c of brief.openConflicts) {
      lines.push(`  ! ${c}`);
    }
  }

  if (brief.recommendations && brief.recommendations.length > 0) {
    lines.push('', 'AI CONSULTANT RECOMMENDATIONS', subDivider);
    for (const rec of brief.recommendations) {
      lines.push(`  * ${rec}`);
    }
  }

  lines.push('', divider, 'WEBORA RAG INTERVIEW TRANSCRIPT', divider, '');

  if (conversation.length === 0) {
    lines.push('(No conversation messages recorded yet.)');
  } else {
    for (const msg of conversation) {
      const speaker = msg.role === 'user' ? 'CUSTOMER' : 'WEBORA AI CONSULTANT';
      const sectionTag = msg.category ? ` [${msg.category}]` : '';
      lines.push(`[${msg.timestamp}] ${speaker}${sectionTag}:`);
      lines.push(msg.content);
      if (msg.ragReferences && msg.ragReferences.length > 0) {
        lines.push(
          `  RAG refs: ${msg.ragReferences
            .slice(0, 4)
            .map((r) => `${r.dataset}:${r.category} -> ${r.content}`)
            .join(' | ')}`,
        );
      }
      lines.push('');
    }
  }

  lines.push(divider, 'END OF PROJECT REQUIREMENT DOCUMENT', divider);
  return lines.join('\n');
}
