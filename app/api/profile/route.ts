import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { extractedProfileSchema } from "@/services/profile-extraction/schema";

/**
 * Authenticated endpoint for a user to save manual edits to their own profile.
 */
export async function PUT(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = extractedProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid profile data.",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "profile",
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { error: upsertError } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      full_name: parsed.data.full_name,
      education: parsed.data.education as unknown as Json,
      experience: parsed.data.experience as unknown as Json,
      skills: parsed.data.skills,
      interests: parsed.data.interests,
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    return NextResponse.json(
      { error: `Failed to save profile: ${upsertError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    status: "saved",
    profile: parsed.data,
  });
}
