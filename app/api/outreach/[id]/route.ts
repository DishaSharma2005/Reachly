import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const updateOutreachSchema = z.object({
  status: z.enum([
    "queued",
    "sent",
    "failed",
    "replied",
    "bounced",
    "cancelled",
  ]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid outreach ID." },
      { status: 400 }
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

  const parsed = updateOutreachSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid outreach status." },
      { status: 400 }
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from("outreach")
    .update({ status: parsed.data.status })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (updateErr) {
    return NextResponse.json(
      { error: `Failed to update outreach: ${updateErr.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Outreach record not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ status: "updated", outreach: updated });
}
