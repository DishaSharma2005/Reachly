import { normalizeWhitespace } from "@/services/company-extraction/normalize";
import type { ExtractedProfile } from "@/services/profile-extraction/schema";

export interface MatchableStartup {
  id: string;
  name: string;
  website: string | null;
  description: string | null;
  industry: string | null;
  location: string | null;
  funding_stage: string | null;
}

export interface MatchableFounder {
  id: string;
  startup_id: string;
  full_name: string;
  designation: string | null;
  linkedin_url: string | null;
}

export interface StartupMatchScore {
  startup: MatchableStartup;
  founders: MatchableFounder[];
  score: number;
  reasons: string[];
  matchedSkills: string[];
  matchedExperience: string[];
}

const STOPWORDS = new Set([
  "with",
  "from",
  "that",
  "this",
  "using",
  "built",
  "build",
  "developed",
  "platform",
  "system",
  "application",
  "software",
  "solution",
  "solutions",
  "management",
  "service",
  "services",
  "online",
  "india",
  "indian",
  "based",
  "users",
  "business",
  "businesses",
  "company",
  "startup",
  "and",
  "for",
  "the",
  "into",
  "their",
  "your",
]);

const DOMAIN_AFFINITY_MAP: Array<{
  domainKeywords: string[];
  profileKeywords: string[];
  label: string;
}> = [
  {
    domainKeywords: ["fintech", "payment", "payments", "banking", "trading", "finance", "credit", "investment", "billing"],
    profileKeywords: ["stripe", "payment", "payments", "fintech", "trading", "portfolio", "transaction", "oauth", "postgresql", "sql"],
    label: "payments/FinTech systems",
  },
  {
    domainKeywords: ["ai", "ml", "ai/ml", "llm", "conversational", "voice", "nlp", "copilot"],
    profileKeywords: ["ai", "llm", "copilot", "python", "fastapi", "ml", "machine learning", "nlp"],
    label: "AI/LLM engineering",
  },
  {
    domainKeywords: ["saas", "b2b", "developer tools", "devtools", "api", "cloud", "infrastructure", "crm", "observability"],
    profileKeywords: ["typescript", "react", "next.js", "node.js", "express.js", "fastapi", "rest", "graphql", "postgresql", "supabase", "rls", "docker", "openapi"],
    label: "SaaS & full-stack web engineering",
  },
  {
    domainKeywords: ["healthtech", "health", "healthcare", "medical", "pharmacy", "diagnostics", "fitness"],
    profileKeywords: ["healthcare", "health", "healthtech", "fastapi", "rbac", "authentication"],
    label: "healthcare software systems",
  },
  {
    domainKeywords: ["edtech", "education", "learning", "upskilling", "exam"],
    profileKeywords: ["edtech", "learning", "language", "quiz", "quizzes", "education"],
    label: "learning & EdTech platforms",
  },
  {
    domainKeywords: ["e-commerce", "ecommerce", "marketplace", "shopping", "retail", "travel", "booking"],
    profileKeywords: ["mern", "marketplace", "booking", "stripe", "cloudinary", "react", "mongodb"],
    label: "consumer & marketplace web apps",
  },
];

function extractKeywords(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9.+#/-]{3,}/g) ?? [];
  return Array.from(
    new Set(matches.filter((token) => !STOPWORDS.has(token)))
  );
}

function containsWholeTerm(haystackLower: string, termLower: string): boolean {
  if (!termLower) return false;
  const escaped = termLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
  return regex.test(haystackLower);
}

/**
 * Scores and ranks a list of startups against a user's extracted profile
 * using deterministic, explainable rules (0-100, no external AI APIs).
 */
export function scoreStartupsForProfile(
  profile: ExtractedProfile,
  startups: MatchableStartup[],
  founders: MatchableFounder[]
): StartupMatchScore[] {
  const foundersByStartup = new Map<string, MatchableFounder[]>();
  for (const founder of founders) {
    const list = foundersByStartup.get(founder.startup_id) ?? [];
    list.push(founder);
    foundersByStartup.set(founder.startup_id, list);
  }

  const normalizedSkills = profile.skills
    .map((s) => normalizeWhitespace(s))
    .filter((s): s is string => Boolean(s));

  const normalizedInterests = profile.interests
    .map((i) => normalizeWhitespace(i))
    .filter((i): i is string => Boolean(i));

  const experienceBlob = profile.experience
    .map((e) =>
      [e.title, e.organization ?? "", e.description ?? ""].join(" ")
    )
    .join(" ")
    .toLowerCase();

  const skillAndExpCorpus = [
    ...normalizedSkills.map((s) => s.toLowerCase()),
    experienceBlob,
  ].join(" ");

  const results: StartupMatchScore[] = startups.map((startup) => {
    const startupCorpus = [
      startup.name,
      startup.industry ?? "",
      startup.description ?? "",
      startup.location ?? "",
      startup.funding_stage ?? "",
    ]
      .join(" ")
      .toLowerCase();

    // 1. Skill overlap (0-40)
    const directSkillMatches = normalizedSkills.filter((skill) =>
      containsWholeTerm(startupCorpus, skill.toLowerCase())
    );

    const domainAffinities = DOMAIN_AFFINITY_MAP.filter(
      (group) =>
        group.domainKeywords.some((kw) =>
          containsWholeTerm(startupCorpus, kw)
        ) &&
        group.profileKeywords.some((kw) =>
          containsWholeTerm(skillAndExpCorpus, kw)
        )
    );

    const directSkillPoints = Math.min(25, directSkillMatches.length * 8);
    const domainSkillPoints = Math.min(15, domainAffinities.length * 8);
    const skillScore = Math.min(40, directSkillPoints + domainSkillPoints);

    // 2. Industry & interest relevance (0-30)
    const matchedInterests = normalizedInterests.filter((interest) =>
      containsWholeTerm(startupCorpus, interest.toLowerCase())
    );
    const interestPoints = Math.min(20, matchedInterests.length * 15);
    const industryAlignmentPoints =
      startup.industry && domainAffinities.length > 0 ? 10 : 0;
    const industryScore = Math.min(30, interestPoints + industryAlignmentPoints);

    // 3. Experience & project relevance (0-25)
    const matchedExperienceTitles: string[] = [];
    let expPoints = 0;

    for (const exp of profile.experience) {
      const expText = [exp.title, exp.organization ?? "", exp.description ?? ""]
        .join(" ")
        .toLowerCase();
      const expTokens = extractKeywords(expText);
      const overlapCount = expTokens.filter((tok) =>
        containsWholeTerm(startupCorpus, tok)
      ).length;

      if (overlapCount >= 2 || (overlapCount >= 1 && domainAffinities.length > 0)) {
        matchedExperienceTitles.push(exp.title);
        expPoints += overlapCount >= 3 ? 12 : 8;
      }
    }
    const experienceScore = Math.min(25, expPoints);

    // 4. Metadata completeness bonus (0-5)
    let metadataScore = 0;
    if (startup.description) metadataScore += 2;
    if (startup.industry) metadataScore += 2;
    if (startup.website) metadataScore += 1;

    const totalScore = Math.min(
      100,
      Math.max(0, skillScore + industryScore + experienceScore + metadataScore)
    );

    // Build 2-3 specific, grounded reasons
    const reasons: string[] = [];

    if (directSkillMatches.length > 0) {
      reasons.push(
        `Direct skill overlap: ${directSkillMatches.slice(0, 4).join(", ")} appear in ${startup.name}'s profile.`
      );
    } else if (domainAffinities.length > 0) {
      reasons.push(
        `Technical stack alignment: Your background in ${domainAffinities
          .map((d) => d.label)
          .slice(0, 2)
          .join(" and ")} fits ${startup.industry ?? startup.name}.`
      );
    }

    if (matchedInterests.length > 0) {
      reasons.push(
        `Interest & industry match: Matches your stated interest in ${matchedInterests.join(", ")}.`
      );
    } else if (startup.industry && domainAffinities.length > 0) {
      reasons.push(
        `Industry fit: ${startup.name} operates in ${startup.industry}${startup.location ? ` (${startup.location})` : ""}.`
      );
    }

    if (matchedExperienceTitles.length > 0) {
      reasons.push(
        `Relevant experience/projects: ${matchedExperienceTitles.slice(0, 2).join(", ")} align with ${startup.name}'s domain.`
      );
    }

    // Ensure 2-3 concise grounded reasons
    if (reasons.length < 2) {
      if (startup.industry) {
        reasons.push(
          `Catalog context: ${startup.name} is listed in ${startup.industry}${startup.location ? ` (${startup.location})` : ""}.`
        );
      }
      if (reasons.length < 2) {
        reasons.push(
          normalizedSkills.length === 0 && profile.experience.length === 0
            ? "Profile has limited skills/experience data; upload a CV or add skills to improve match precision."
            : "Limited direct keyword overlap with your current skills and projects."
        );
      }
    }

    const startupFounders = foundersByStartup.get(startup.id) ?? [];

    return {
      startup,
      founders: startupFounders,
      score: totalScore,
      reasons: reasons.slice(0, 3),
      matchedSkills: directSkillMatches,
      matchedExperience: matchedExperienceTitles,
    };
  });

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.founders.length !== a.founders.length) {
      return b.founders.length - a.founders.length;
    }
    return a.startup.name.localeCompare(b.startup.name);
  });

  return results;
}
