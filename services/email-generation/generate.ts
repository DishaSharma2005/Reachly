import { scoreStartupsForProfile } from "@/services/matching/score";
import type { ExtractedProfile } from "@/services/profile-extraction/schema";

export interface EmailGenerationInput {
  profile: ExtractedProfile;
  startup: {
    id: string;
    name: string;
    website: string | null;
    description: string | null;
    industry: string | null;
    location: string | null;
    funding_stage: string | null;
  };
  founder: {
    id: string;
    full_name: string;
    designation: string | null;
  };
  matchReasons?: string[];
}

export interface GeneratedColdEmail {
  subject: string;
  body: string;
}

/**
 * Deterministically generates a concise, truthful cold email grounded in
 * commonalities between the user's profile and the founder's startup.
 * Never invents skills, projects, or company facts.
 */
export function generatePersonalizedColdEmail(
  input: EmailGenerationInput
): GeneratedColdEmail {
  const founderFirstName =
    input.founder.full_name.trim().split(/\s+/)[0] || "there";
  const senderName = input.profile.full_name?.trim() || "A candidate";

  const scored = scoreStartupsForProfile(
    input.profile,
    [input.startup],
    [
      {
        id: input.founder.id,
        startup_id: input.startup.id,
        full_name: input.founder.full_name,
        designation: input.founder.designation,
        linkedin_url: null,
      },
    ]
  )[0];

  const matchedSkills = scored?.matchedSkills ?? [];
  const topSkills =
    matchedSkills.length > 0
      ? matchedSkills.slice(0, 4)
      : input.profile.skills.slice(0, 4);

  const topExperience =
    input.profile.experience.find((e) =>
      scored?.matchedExperience.includes(e.title)
    ) ?? input.profile.experience[0];

  const topEducation = input.profile.education[0];

  const industryPhrase = input.startup.industry
    ? ` in ${input.startup.industry}`
    : "";

  const subject =
    topSkills.length > 0
      ? `${senderName} — ${topSkills.slice(0, 2).join(" & ")} for ${input.startup.name}`
      : `Reaching out regarding ${input.startup.name}`;

  const lines: string[] = [
    `Hi ${founderFirstName},`,
    "",
    `I've been following ${input.startup.name}${industryPhrase}${
      input.startup.description
        ? ` and your work on ${input.startup.description.replace(/\.+$/, "")}`
        : ""
    }.`,
  ];

  const backgroundParts: string[] = [];
  if (topExperience) {
    backgroundParts.push(
      `Previously, I worked on ${topExperience.title}${
        topExperience.organization ? ` at ${topExperience.organization}` : ""
      }${
        topExperience.description
          ? ` (${topExperience.description.replace(/\.+$/, "")})`
          : ""
      }.`
    );
  }
  if (topSkills.length > 0) {
    backgroundParts.push(
      `My core stack includes ${topSkills.join(", ")}.`
    );
  }
  if (topEducation) {
    backgroundParts.push(
      `I'm currently studying${
        topEducation.degree ? ` ${topEducation.degree}` : ""
      } at ${topEducation.institution}.`
    );
  }

  if (backgroundParts.length > 0) {
    lines.push("", backgroundParts.join(" "));
  }

  lines.push(
    "",
    `I'd love to contribute to ${input.startup.name}'s engineering/product team. Would you be open to a brief 15-minute chat this week?`,
    "",
    "Best regards,",
    senderName
  );

  return {
    subject,
    body: lines.join("\n"),
  };
}
