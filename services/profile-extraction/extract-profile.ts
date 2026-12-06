import { normalizeWhitespace } from "@/services/company-extraction/normalize";
import {
  extractedProfileSchema,
  type EducationEntry,
  type ExperienceEntry,
  type ExtractedProfile,
} from "./schema";

type SectionKey =
  | "header"
  | "education"
  | "skills"
  | "experience"
  | "projects"
  | "interests"
  | "other";

const SECTION_PATTERNS: Array<{ key: SectionKey; pattern: RegExp }> = [
  {
    key: "education",
    pattern: /^(education|academic background|academics|qualifications)\b/i,
  },
  {
    key: "skills",
    pattern:
      /^(skills|technical skills|core competencies|technologies|tech stack|tools)\b/i,
  },
  {
    key: "experience",
    pattern:
      /^(experience|work experience|employment|internships|professional experience)\b/i,
  },
  {
    key: "projects",
    pattern: /^(projects|personal projects|academic projects|selected projects)\b/i,
  },
  {
    key: "interests",
    pattern: /^(interests|hobbies|areas of interest)\b/i,
  },
  {
    key: "other",
    pattern:
      /^(summary|objective|profile|coding profiles|certifications|achievements|awards|publications|languages|references|relevant coursework|extracurriculars?)\b/i,
  },
];

const PERIOD_REGEX =
  /\b((?:\d{1,2}\/\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\s*[-–—to]+\s*(?:Present|Current|\d{1,2}\/\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})|\d{4}\s*[-–—to]+\s*(?:Present|Current|\d{4}))\b/i;

const DEGREE_REGEX =
  /\b(B\.?\s?Tech|B\.?\s?E\.?|M\.?\s?Tech|M\.?\s?E\.?|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?A\.?|M\.?\s?A\.?|BCA|MCA|MBA|BBA|Ph\.?\s?D|Bachelor(?:'s)?|Master(?:'s)?|Diploma|ISC\s*\([^)]+\)|ICSE\s*\([^)]+\))\b[^|\n•]*/i;

const INSTITUTION_REGEX =
  /\b(University|Institute|College|School|IIT|NIT|IIIT|BITS|Academy|Polytechnic)\b/i;

function detectSectionHeading(line: string): SectionKey | null {
  const colonIdx = line.indexOf(":");
  if (colonIdx !== -1 && line.slice(colonIdx + 1).trim().length > 0) {
    return null;
  }
  const cleaned = line.replace(/[:\-–—_|]+$/, "").trim();
  if (!cleaned || cleaned.length > 45) return null;

  for (const { key, pattern } of SECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      return key;
    }
  }
  return null;
}

function splitSections(rawText: string): Record<SectionKey, string[]> {
  const sections: Record<SectionKey, string[]> = {
    header: [],
    education: [],
    skills: [],
    experience: [],
    projects: [],
    interests: [],
    other: [],
  };

  let current: SectionKey = "header";
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = normalizeWhitespace(rawLine);
    if (!line) continue;

    const heading = detectSectionHeading(line);
    if (heading) {
      current = heading;
      continue;
    }

    sections[current].push(line);
  }

  return sections;
}

function extractFullName(headerLines: string[]): string | null {
  for (const line of headerLines.slice(0, 5)) {
    const firstPart = line.split("|")[0]?.trim() ?? line;
    if (
      /@|https?:\/\/|linkedin\.com|github\.com|\+?\d[\d\s\-()]{6,}/i.test(
        firstPart
      )
    ) {
      continue;
    }
    if (/^(resume|curriculum vitae|cv)$/i.test(firstPart)) {
      continue;
    }
    const words = firstPart.split(" ");
    if (
      words.length >= 2 &&
      words.length <= 4 &&
      words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w))
    ) {
      // Title-case ALL CAPS names like "DISHA SHARMA" -> "Disha Sharma"
      const isAllCaps = firstPart === firstPart.toUpperCase();
      return isAllCaps
        ? words
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(" ")
        : firstPart;
    }
  }
  return null;
}

function parseListItems(lines: string[]): string[] {
  const seen = new Set<string>();
  const items: string[] = [];

  for (const line of lines) {
    const segments = line.split(/\s*\|\s*/);
    for (const segment of segments) {
      const stripped = segment.replace(/^[-•*▪◦]\s*/, "").trim();
      if (!stripped) continue;

      const colonIdx = stripped.indexOf(":");
      const withoutPrefix =
        colonIdx !== -1 ? stripped.slice(colonIdx + 1) : stripped;

      for (const part of withoutPrefix.split(/[,•;/]+/)) {
        const cleaned = normalizeWhitespace(part);
        if (!cleaned || cleaned.length > 50) continue;
        const key = cleaned.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          items.push(cleaned);
        }
      }
    }
  }

  return items;
}

function parseEducationEntries(lines: string[]): EducationEntry[] {
  const entries: EducationEntry[] = [];
  let current: EducationEntry | null = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/^[-•*▪◦]\s*/, "").trim();
    if (!line || /^relevant coursework/i.test(line)) continue;

    const periodMatch = line.match(PERIOD_REGEX);
    const degreeMatch = line.match(DEGREE_REGEX);
    const hasInstitution = INSTITUTION_REGEX.test(line);

    if (hasInstitution) {
      if (current) entries.push(current);

      const withoutPeriod = line
        .replace(PERIOD_REGEX, "")
        .replace(/\s*\|\s*/g, " | ")
        .trim();

      // If degree and institution are on the same line, split out the institution
      const segments = withoutPeriod.split(/\s*\|\s*|,\s*(?=[^,]*\b(?:University|Institute|College|School|IIT|NIT|IIIT|BITS|Academy|Polytechnic)\b)/i);
      const institutionSeg =
        segments.find((s) => INSTITUTION_REGEX.test(s))?.trim() ??
        withoutPeriod;

      let cleanInstitution = institutionSeg;
      let cleanDegree = degreeMatch ? normalizeWhitespace(degreeMatch[0]) : null;

      // Handle "(Overall) Dronacharya College..." where degree precedes institution without comma
      if (cleanDegree && cleanInstitution.includes(cleanDegree)) {
        const afterDegree = cleanInstitution
          .replace(cleanDegree, "")
          .replace(/^[,;\s\-–—()]+/, "")
          .trim();
        if (INSTITUTION_REGEX.test(afterDegree)) {
          cleanInstitution = afterDegree;
        }
      }

      // Trim trailing city/CGPA artifacts from degree if institution was attached
      if (cleanDegree && INSTITUTION_REGEX.test(cleanDegree)) {
        cleanDegree = cleanDegree
          .split(/\s+(?=[A-Z][a-z]+\s+(?:University|Institute|College|School|Academy))/)[0]
          ?.trim() ?? cleanDegree;
      }

      current = {
        institution: cleanInstitution || withoutPeriod,
        degree: cleanDegree,
        field: null,
        period: periodMatch ? periodMatch[0] : null,
      };
    } else if (degreeMatch) {
      if (!current) {
        current = {
          institution: line.replace(PERIOD_REGEX, "").trim(),
          degree: normalizeWhitespace(degreeMatch[0]),
          field: null,
          period: periodMatch ? periodMatch[0] : null,
        };
      } else {
        if (!current.degree) {
          current.degree = normalizeWhitespace(degreeMatch[0]);
        }
        if (!current.period && periodMatch) {
          current.period = periodMatch[0];
        }
      }
    } else if (current && !current.period && periodMatch) {
      current.period = periodMatch[0];
    }
  }

  if (current) entries.push(current);
  return entries;
}

function parseExperienceEntries(lines: string[]): ExperienceEntry[] {
  const entries: ExperienceEntry[] = [];
  let current: ExperienceEntry | null = null;

  for (const rawLine of lines) {
    const isBullet = /^[-•*▪◦]\s*/.test(rawLine);
    const cleaned = rawLine
      .replace(/^[-•*▪◦]\s*/, "")
      .replace(/\s*\|\s*/g, " | ")
      .trim();
    if (!cleaned) continue;

    // Skip standalone work-mode lines like "Remote" or "Hybrid"
    if (/^(remote|hybrid|on-?site)$/i.test(cleaned)) {
      continue;
    }

    const periodMatch = cleaned.match(PERIOD_REGEX);
    const looksLikeHeader =
      !isBullet &&
      (Boolean(periodMatch) ||
        /\b(intern|trainee|engineer|developer|analyst|lead|manager|founder)\b/i.test(
          cleaned
        ) && cleaned.length <= 120);

    if (looksLikeHeader) {
      if (current) entries.push(current);
      const withoutPeriod = cleaned
        .replace(PERIOD_REGEX, "")
        .replace(/\s*\|\s*(Remote|Hybrid|On-?site)\s*$/i, "")
        .replace(/\s*\|\s*$/, "")
        .trim();

      const parts = withoutPeriod.split(/\s[-–—|@]\s|\s+at\s+|,\s+(?=[A-Z])/);
      const title = parts[0]?.trim() || withoutPeriod;
      const organization = parts.slice(1).join(", ").trim() || null;

      current = {
        kind: "experience",
        title,
        organization,
        period: periodMatch ? periodMatch[0] : null,
        description: null,
      };
    } else if (current) {
      current.description = current.description
        ? `${current.description} ${cleaned}`
        : cleaned;
    } else {
      current = {
        kind: "experience",
        title: cleaned.slice(0, 80),
        organization: null,
        period: periodMatch ? periodMatch[0] : null,
        description: null,
      };
    }
  }

  if (current) entries.push(current);
  return entries;
}

function parseProjectEntries(lines: string[]): ExperienceEntry[] {
  const entries: ExperienceEntry[] = [];
  let current: ExperienceEntry | null = null;
  let inBullet = false;

  for (const rawLine of lines) {
    const isBullet = /^[-•*▪◦]\s*/.test(rawLine);
    const cleaned = rawLine
      .replace(/^[-•*▪◦]\s*/, "")
      .replace(/\s*\|\s*/g, " | ")
      .trim();
    if (!cleaned) continue;

    if (isBullet) {
      inBullet = true;
      if (current) {
        current.description = current.description
          ? `${current.description} ${cleaned}`
          : cleaned;
      }
      continue;
    }

    const prevEndedCleanly =
      !current?.description || /[.!?]$/.test(current.description);

    const looksLikeProjectHeader =
      /\b(demo link|github|live link)\b/i.test(cleaned) ||
      (!inBullet && !current) ||
      (prevEndedCleanly &&
        /^[A-Z]/.test(cleaned) &&
        !/[.]$/.test(cleaned) &&
        cleaned.length <= 90);

    if (looksLikeProjectHeader) {
      if (current) entries.push(current);
      inBullet = false;
      const title = cleaned
        .replace(/[|,]\s*(Demo Link|GitHub|Live).*$/i, "")
        .trim();
      current = {
        kind: "project",
        title: title || cleaned,
        organization: null,
        period: null,
        description: null,
      };
    } else if (current) {
      current.description = current.description
        ? `${current.description} ${cleaned}`
        : cleaned;
    }
  }

  if (current) entries.push(current);
  return entries;
}

/**
 * Deterministically extracts structured profile fields from resume plain text
 * without paid AI APIs. Never invents missing fields.
 */
export function extractStructuredProfileFromText(
  rawText: string
): ExtractedProfile {
  const sections = splitSections(rawText);

  const full_name = extractFullName(sections.header);
  const education = parseEducationEntries(sections.education);
  const skills = parseListItems(sections.skills);
  const workItems = parseExperienceEntries(sections.experience);
  const projectItems = parseProjectEntries(sections.projects);
  const interests = parseListItems(sections.interests);

  return extractedProfileSchema.parse({
    full_name,
    education,
    experience: [...workItems, ...projectItems],
    skills,
    interests,
  });
}
