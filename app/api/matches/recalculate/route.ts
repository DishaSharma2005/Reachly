import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recalculateAndPersistMatchesForUser } from "@/services/matching/match";

/**
 * Authenticated endpoint to recalculate ranked startup & founder matches
 * for the current user and persist founder matches via service-role access.
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const result = await recalculateAndPersistMatchesForUser(user.id);
    return NextResponse.json({
      status: "ok",
      hasProfile: result.hasProfile,
      totalMatches: result.matches.length,
      persistedFounderMatches: result.persistedFounderMatches,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to recalculate matches.",
      },
      { status: 500 }
    );
  }
}
