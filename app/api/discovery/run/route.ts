import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runConnectorDiscoveryJob } from "@/services/discovery/connector-runner";
import { handleRunDiscoveryRequest } from "./handler";

/**
 * Authenticated endpoint to trigger startup discovery from an approved
 * public source connector. Never accepts arbitrary URLs from clients.
 */
export async function POST(request: Request) {
  const result = await handleRunDiscoveryRequest(request, {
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
    runConnectorJob: runConnectorDiscoveryJob,
  });

  return NextResponse.json(result.body, {
    status: result.status,
    headers: result.headers,
  });
}
