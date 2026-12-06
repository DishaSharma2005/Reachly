import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const testSendSchema = z.object({
  founderId: z.string().uuid(),
  draftId: z.string().uuid(),
});

/**
 * Records a safe test-send outreach event for the authenticated user.
 * NEVER sends emails to any real founder address during the assignment.
 */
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

  const parsed = testSendSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid test-send payload." },
      { status: 400 }
    );
  }

  const { founderId, draftId } = parsed.data;

  const { data: draft, error: draftErr } = await supabase
    .from("email_drafts")
    .select("id, subject, body")
    .eq("id", draftId)
    .eq("user_id", user.id)
    .eq("founder_id", founderId)
    .maybeSingle();

  if (draftErr) {
    return NextResponse.json(
      { error: `Failed to verify draft: ${draftErr.message}` },
      { status: 500 }
    );
  }
  if (!draft) {
    return NextResponse.json(
      { error: "Email draft not found for this founder." },
      { status: 404 }
    );
  }

  const now = new Date();
  const followUp = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

  const { error: updateDraftErr } = await supabase
    .from("email_drafts")
    .update({ status: "sent" })
    .eq("id", draftId)
    .eq("user_id", user.id);

  if (updateDraftErr) {
    return NextResponse.json(
      { error: `Failed to update draft status: ${updateDraftErr.message}` },
      { status: 500 }
    );
  }

  const { data: outreach, error: outreachErr } = await supabase
    .from("outreach")
    .insert({
      user_id: user.id,
      founder_id: founderId,
      email_draft_id: draftId,
      status: "sent",
      sent_at: now.toISOString(),
      follow_up_at: followUp.toISOString(),
    })
    .select("*")
    .single();

  if (outreachErr) {
    return NextResponse.json(
      { error: `Failed to record test outreach: ${outreachErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    status: "sent",
    mode: "simulated_self_test",
    recipient: user.email ?? "current-user",
    safetyNote:
      "Test send recorded safely for your own account — no email was sent to any real founder.",
    outreach,
  });
}
