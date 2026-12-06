import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { discoverFoundersForStartup } from "@/services/founder-discovery/discover";
import { handleDiscoverFoundersRequest } from "./handler";

/**
 * Authenticated endpoint to discover founders from a startup's public website
 * and persist deduplicated founder + provenance records server-side.
 */
export async function POST(request: Request) {
  const result = await handleDiscoverFoundersRequest(request, {
    authenticate: async () => {
      const supabase = await createClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user) {
        return { userId: null };
      }
      return { userId: user.id };
    },
    discoverForStartup: discoverFoundersForStartup,
  });

  return NextResponse.json(result.body, { status: result.status });
}
