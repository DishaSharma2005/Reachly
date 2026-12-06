import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generatePersonalizedColdEmail } from "@/services/email-generation/generate";
import { extractedProfileSchema } from "@/services/profile-extraction/schema";

const draftRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    founderId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("save"),
    founderId: z.string().uuid(),
    draftId: z.string().uuid().optional(),
    subject: z.string().trim().min(1, "Subject cannot be empty.").max(200),
    body: z.string().trim().min(1, "Body cannot be empty.").max(5000),
  }),
]);

export async function POST(request: Request) {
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = draftRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid draft request.",
        details: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  if (parsed.data.action === "save") {
    const { founderId, draftId, subject, body } = parsed.data;
    if (draftId) {
      const { data: updated, error: updateErr } = await supabase
        .from("email_drafts")
        .update({ subject, body })
        .eq("id", draftId)
        .eq("user_id", user.id)
        .eq("founder_id", founderId)
        .select("*")
        .single();

      if (updateErr) {
        return NextResponse.json(
          { error: `Failed to update draft: ${updateErr.message}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ status: "saved", draft: updated });
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("email_drafts")
      .insert({
        user_id: user.id,
        founder_id: founderId,
        subject,
        body,
        status: "draft",
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json(
        { error: `Failed to save draft: ${insertErr.message}` },
        { status: 500 }
      );
    }
    return NextResponse.json({ status: "saved", draft: inserted });
  }

  // action === "generate"
  const { founderId } = parsed.data;
  const [
    { data: profileRow, error: profileErr },
    { data: founderRow, error: founderErr },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("founders")
      .select("id, full_name, designation, startup_id")
      .eq("id", founderId)
      .maybeSingle(),
  ]);

  if (profileErr || founderErr) {
    return NextResponse.json(
      { error: profileErr?.message ?? founderErr?.message ?? "Load failed." },
      { status: 500 }
    );
  }
  if (!founderRow) {
    return NextResponse.json({ error: "Founder not found." }, { status: 404 });
  }

  const { data: startupRow, error: startupErr } = await supabase
    .from("startups")
    .select("id, name, website, description, industry, location, funding_stage")
    .eq("id", founderRow.startup_id)
    .maybeSingle();

  if (startupErr || !startupRow) {
    return NextResponse.json(
      { error: startupErr?.message ?? "Startup not found." },
      { status: 404 }
    );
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

  const profile = parsedProfile.success
    ? parsedProfile.data
    : {
        full_name: null,
        education: [],
        experience: [],
        skills: [],
        interests: [],
      };

  const generated = generatePersonalizedColdEmail({
    profile,
    startup: startupRow,
    founder: founderRow,
  });

  const { data: savedDraft, error: saveErr } = await supabase
    .from("email_drafts")
    .insert({
      user_id: user.id,
      founder_id: founderId,
      subject: generated.subject,
      body: generated.body,
      status: "draft",
    })
    .select("*")
    .single();

  if (saveErr) {
    return NextResponse.json(
      { error: `Failed to save generated draft: ${saveErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ status: "generated", draft: savedDraft });
}
