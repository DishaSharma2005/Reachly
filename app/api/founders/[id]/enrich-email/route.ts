import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  EmailEnrichmentError,
  enrichFounderEmails,
} from "@/services/email-enrichment/persist";

const uuidSchema = z.string().uuid("Invalid founder ID.");

export async function POST(
  _request: Request,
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
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: "Invalid founder UUID." },
      { status: 400 }
    );
  }

  try {
    const result = await enrichFounderEmails(parsedId.data);
    return NextResponse.json({
      status: "ok",
      founderId: result.founderId,
      domain: result.domain,
      hasMx: result.hasMx,
      mxRecords: result.mxRecords,
      emails: result.emails,
    });
  } catch (err) {
    if (err instanceof EmailEnrichmentError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to enrich founder emails.",
      },
      { status: 500 }
    );
  }
}
