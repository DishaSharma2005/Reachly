import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database.types";
import {
  extractedProfileSchema,
  type ExtractedProfile,
} from "@/services/profile-extraction/schema";
import {
  scoreStartupsForProfile,
  type MatchableFounder,
  type MatchableStartup,
  type StartupMatchScore,
} from "./score";

export type MatchingReadClient = Pick<SupabaseClient<Database>, "from">;
export type MatchingWriteClient = Pick<SupabaseClient<Database>, "from">;

export interface ComputeMatchesResult {
  hasProfile: boolean;
  profile: ExtractedProfile | null;
  matches: StartupMatchScore[];
  persistedFounderMatches: number;
}

function isProfilePopulated(profile: ExtractedProfile): boolean {
  return Boolean(
    profile.full_name ||
      profile.skills.length > 0 ||
      profile.interests.length > 0 ||
      profile.education.length > 0 ||
      profile.experience.length > 0
  );
}

/**
 * Loads the user's profile, startups, and discovered founders, and computes
 * ranked, explainable startup matches without writing to the database.
 */
export async function computeMatchesForUserWithClient(
  readClient: MatchingReadClient,
  userId: string
): Promise<ComputeMatchesResult> {
  const [
    { data: profileRow, error: profileErr },
    { data: startupRows, error: startupsErr },
    { data: founderRows, error: foundersErr },
  ] = await Promise.all([
    readClient.from("profiles").select("*").eq("id", userId).maybeSingle(),
    readClient
      .from("startups")
      .select("id, name, website, description, industry, location, funding_stage")
      .order("created_at", { ascending: false })
      .limit(500),
    readClient
      .from("founders")
      .select("id, startup_id, full_name, designation, linkedin_url")
      .limit(2000),
  ]);

  if (profileErr) {
    throw new Error(`Failed to load user profile: ${profileErr.message}`);
  }
  if (startupsErr) {
    throw new Error(`Failed to load startups: ${startupsErr.message}`);
  }
  if (foundersErr) {
    throw new Error(`Failed to load founders: ${foundersErr.message}`);
  }

  const parsedProfile = extractedProfileSchema.safeParse({
    full_name: profileRow?.full_name ?? null,
    education: Array.isArray(profileRow?.education) ? profileRow.education : [],
    experience: Array.isArray(profileRow?.experience)
      ? profileRow.experience
      : [],
    skills: profileRow?.skills ?? [],
    interests: profileRow?.interests ?? [],
  });

  if (!profileRow || !parsedProfile.success || !isProfilePopulated(parsedProfile.data)) {
    return {
      hasProfile: false,
      profile: null,
      matches: [],
      persistedFounderMatches: 0,
    };
  }

  const startups = (startupRows ?? []) as MatchableStartup[];
  const founders = (founderRows ?? []) as MatchableFounder[];

  const matches = scoreStartupsForProfile(
    parsedProfile.data,
    startups,
    founders
  );

  return {
    hasProfile: true,
    profile: parsedProfile.data,
    matches,
    persistedFounderMatches: 0,
  };
}

/**
 * Computes startup matches for an authenticated user and persists founder-level
 * matches to `public.matches` using the server-only admin client.
 */
export async function recalculateAndPersistMatchesWithClient(
  readClient: MatchingReadClient,
  adminClient: MatchingWriteClient,
  userId: string
): Promise<ComputeMatchesResult> {
  const computed = await computeMatchesForUserWithClient(readClient, userId);

  if (!computed.hasProfile || computed.matches.length === 0) {
    return computed;
  }

  const rowsToUpsert: Database["public"]["Tables"]["matches"]["Insert"][] = [];

  for (const item of computed.matches) {
    for (const founder of item.founders) {
      rowsToUpsert.push({
        user_id: userId,
        founder_id: founder.id,
        match_score: item.score,
        match_reasons: item.reasons as unknown as Json,
      });
    }
  }

  if (rowsToUpsert.length > 0) {
    const { error: upsertErr } = await adminClient
      .from("matches")
      .upsert(rowsToUpsert, { onConflict: "user_id,founder_id" });

    if (upsertErr) {
      throw new Error(`Failed to persist founder matches: ${upsertErr.message}`);
    }
  }

  return {
    ...computed,
    persistedFounderMatches: rowsToUpsert.length,
  };
}
