import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runCsvDiscoveryImportJob } from "@/services/discovery/csv-importer";
import { handleImportCsvRequest } from "./handler";

/**
 * Authenticated endpoint to import curated startup records from a CSV upload.
 * Verifies the user via the SSR Supabase client, then delegates database writes
 * to the server-only service-role discovery job runner.
 */
export async function POST(request: Request) {
  const result = await handleImportCsvRequest(request, {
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
    runImportJob: runCsvDiscoveryImportJob,
  });

  return NextResponse.json(result.body, { status: result.status });
}
