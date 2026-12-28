import type { MatchBreakdown } from '../db/schema.ts';

export interface MatchableProject {
  businessCategory: string;
  websiteType: string;
  requiredSkills: string[];
  preferredTechStack: string[];
  budgetMin: number | null;
  budgetMax: number | null;
}

export interface MatchableFreelancer {
  skills: string[];
  languages: string[];
  frameworks: string[];
  designTools: string[];
  preferredCategories: string[];
  yearsExperience: number;
  minProjectBudget: number;
  availability: string;
}

function normalize(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim().toLowerCase()).filter(Boolean)));
}

function overlapCount(source: string[], target: string[]): { count: number; matched: string[] } {
  const sourceSet = new Set(normalize(source));
  const matched: string[] = [];
  for (const raw of target) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    if (
      sourceSet.has(token) ||
      Array.from(sourceSet).some((s) => s.includes(token) || token.includes(s))
    ) {
      matched.push(raw);
    }
  }
  return { count: matched.length, matched: Array.from(new Set(matched)) };
}

export function calculateProjectMatch(
  project: MatchableProject,
  freelancer: MatchableFreelancer,
): { score: number; breakdown: MatchBreakdown } {
  const freelancerSkillsPool = [
    ...freelancer.skills,
    ...freelancer.designTools,
  ];
  const freelancerTechPool = [
    ...freelancer.languages,
    ...freelancer.frameworks,
    ...freelancer.skills,
  ];

  // 1. Skills match (30%)
  const reqSkills = project.requiredSkills ?? [];
  const skillOverlap = overlapCount(freelancerSkillsPool, reqSkills);
  const skillsScore =
    reqSkills.length === 0
      ? freelancerSkillsPool.length > 0
        ? 75
        : 50
      : Math.min(100, Math.round((skillOverlap.count / reqSkills.length) * 100));

  // 2. Tech stack match (25%)
  const reqTech = project.preferredTechStack ?? [];
  const techOverlap = overlapCount(freelancerTechPool, reqTech);
  const techScore =
    reqTech.length === 0
      ? freelancerTechPool.length > 0
        ? 75
        : 50
      : Math.min(100, Math.round((techOverlap.count / reqTech.length) * 100));

  // 3. Category & website type alignment (15%)
  const prefCats = normalize(freelancer.preferredCategories ?? []);
  const projCat = project.businessCategory.trim().toLowerCase();
  const projType = project.websiteType.trim().toLowerCase();
  let categoryScore = 40;
  if (prefCats.length === 0) {
    categoryScore = 60;
  } else if (
    prefCats.some((c) => c === projType || c === projCat || projType.includes(c) || c.includes(projType))
  ) {
    categoryScore = 100;
  } else if (prefCats.some((c) => projCat.includes(c) || c.includes(projCat))) {
    categoryScore = 85;
  }

  // 4. Budget compatibility (15%)
  let budgetScore = 70;
  const maxBudget = project.budgetMax ?? project.budgetMin;
  if (maxBudget !== null && maxBudget > 0 && freelancer.minProjectBudget > 0) {
    if (maxBudget >= freelancer.minProjectBudget) {
      budgetScore = 100;
    } else if (maxBudget >= freelancer.minProjectBudget * 0.75) {
      budgetScore = 72;
    } else if (maxBudget >= freelancer.minProjectBudget * 0.5) {
      budgetScore = 45;
    } else {
      budgetScore = 20;
    }
  } else if (maxBudget !== null && maxBudget > 0) {
    budgetScore = 85;
  }

  // 5. Experience fit (10%)
  let experienceScore = 50;
  if (freelancer.yearsExperience >= 6) experienceScore = 100;
  else if (freelancer.yearsExperience >= 4) experienceScore = 88;
  else if (freelancer.yearsExperience >= 2) experienceScore = 72;
  else if (freelancer.yearsExperience >= 1) experienceScore = 58;

  // 6. Availability (5%)
  const availabilityScore =
    freelancer.availability === 'available'
      ? 100
      : freelancer.availability === 'limited'
        ? 65
        : 20;

  const total = Math.round(
    skillsScore * 0.3 +
      techScore * 0.25 +
      categoryScore * 0.15 +
      budgetScore * 0.15 +
      experienceScore * 0.1 +
      availabilityScore * 0.05,
  );

  const reasons: string[] = [];
  if (skillOverlap.matched.length > 0) {
    reasons.push(`Matches ${skillOverlap.matched.slice(0, 3).join(', ')}`);
  }
  if (techOverlap.matched.length > 0) {
    reasons.push(`Stack fit: ${techOverlap.matched.slice(0, 3).join(', ')}`);
  }
  if (categoryScore >= 85) {
    reasons.push('Preferred category match');
  }
  if (budgetScore >= 85) {
    reasons.push('Within budget target');
  }
  if (freelancer.availability === 'available') {
    reasons.push('Available now');
  }

  return {
    score: Math.max(0, Math.min(100, total)),
    breakdown: {
      skillsScore,
      techScore,
      categoryScore,
      budgetScore,
      experienceScore,
      availabilityScore,
      matchedSkills: skillOverlap.matched,
      matchedTech: techOverlap.matched,
      summary: reasons.length > 0 ? reasons.join(' · ') : 'General profile compatibility',
    },
  };
}
