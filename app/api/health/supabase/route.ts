import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Temporary Supabase connectivity check using the server-side SSR client
 * (anon/publishable key only — never uses the service-role key).
 */
export async function GET() {
  try {
    const supabase = await createClient();

    // Perform a minimal, read-only PostgREST head query to verify live connectivity
    // and API key validity without returning any table rows or sensitive metadata.
    const { error } = await supabase
      .from("profiles")
      .select("id", { head: true, count: "exact" });

    // PGRST205 / 42P01 indicate Supabase and PostgREST are reachable and the key
    // is valid, even if migrations have not been applied yet.
    const isReachableWithoutSchema =
      error?.code === "PGRST205" || error?.code === "42P01";

    if (error && !isReachableWithoutSchema) {
      return NextResponse.json({ status: "error" }, { status: 503 });
    }

    return NextResponse.json({ status: "ok" }, { status: 200 });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
