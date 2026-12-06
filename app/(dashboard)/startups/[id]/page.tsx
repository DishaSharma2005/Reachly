import { ArrowLeft, Calendar, ExternalLink, Globe, MapPin, Tag, Users } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DiscoverFoundersButton } from "@/components/startups/discover-founders-button";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

async function StartupDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { id } = await params;
  if (!UUID_REGEX.test(id)) {
    notFound();
  }

  const [
    { data: startup, error: startupErr },
    { data: sources, error: sourcesErr },
    { data: founders, error: foundersErr },
  ] = await Promise.all([
    supabase.from("startups").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("data_sources")
      .select("id, source_name, source_url, collected_at")
      .eq("entity_type", "startup")
      .eq("entity_id", id)
      .order("collected_at", { ascending: false }),
    supabase
      .from("founders")
      .select("id, full_name, designation, linkedin_url, source_confidence, created_at")
      .eq("startup_id", id)
      .order("created_at", { ascending: true }),
  ]);

  const founderIds = (founders ?? []).map((f) => f.id);
  const { data: founderSources } =
    founderIds.length > 0
      ? await supabase
          .from("data_sources")
          .select("entity_id, source_name, source_url")
          .eq("entity_type", "founder")
          .in("entity_id", founderIds)
          .order("collected_at", { ascending: false })
      : { data: [] as Array<{ entity_id: string; source_name: string; source_url: string | null }> };

  const founderSourceMap = new Map<
    string,
    { source_name: string; source_url: string | null }
  >();
  for (const row of founderSources ?? []) {
    if (!founderSourceMap.has(row.entity_id)) {
      founderSourceMap.set(row.entity_id, {
        source_name: row.source_name,
        source_url: row.source_url,
      });
    }
  }

  if (startupErr) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        Failed to load startup details: {startupErr.message}
      </div>
    );
  }

  if (!startup) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/startups"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="size-4" />
          <span>Back to Startups</span>
        </Link>
      </div>

      {/* Startup Header & Summary */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {startup.name}
              </h1>
              <span className="inline-flex items-center rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs font-medium capitalize text-foreground">
                {startup.source_status}
              </span>
            </div>

            {startup.website && (
              <a
                href={startup.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                <Globe className="size-3.5" />
                <span>{startup.website}</span>
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          {startup.description ?? "No description recorded yet."}
        </p>

        <div className="mt-6 grid gap-4 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Tag className="size-3.5" />
              Industry
            </span>
            <p className="text-sm font-medium text-foreground">
              {startup.industry ?? "—"}
            </p>
          </div>

          <div className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <MapPin className="size-3.5" />
              Location
            </span>
            <p className="text-sm font-medium text-foreground">
              {startup.location ?? "—"}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              Funding Stage
            </span>
            <p className="text-sm font-medium text-foreground">
              {startup.funding_stage ?? "—"}
            </p>
          </div>

          <div className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Calendar className="size-3.5" />
              Added
            </span>
            <p className="text-sm font-medium text-foreground">
              {formatDate(startup.created_at)}
            </p>
          </div>
        </div>
      </div>

      {/* Founders Section */}
      <div className="rounded-xl border bg-card">
        <div className="flex flex-col gap-4 border-b px-6 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Users className="size-4 text-muted-foreground" />
              <span>Founders</span>
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Publicly listed founders discovered from the startup&apos;s
              official website.
            </p>
          </div>

          <DiscoverFoundersButton
            startupId={startup.id}
            hasWebsite={Boolean(startup.website)}
          />
        </div>

        {foundersErr ? (
          <div className="px-6 py-4 text-sm text-destructive">
            Unable to load founders: {foundersErr.message}
          </div>
        ) : !founders || founders.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-muted-foreground">
            No founders discovered yet. Click &ldquo;Discover Founders&rdquo; to
            check publicly accessible company pages.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Designation</th>
                  <th className="px-6 py-3">LinkedIn</th>
                  <th className="px-6 py-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {founders.map((founder) => {
                  const prov = founderSourceMap.get(founder.id);
                  return (
                    <tr key={founder.id} className="hover:bg-muted/20">
                      <td className="px-6 py-3 font-medium text-foreground">
                        <Link
                          href={`/founders/${founder.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {founder.full_name}
                        </Link>
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {founder.designation ?? "—"}
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {founder.linkedin_url ? (
                          <a
                            href={founder.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                          >
                            <span>Profile</span>
                            <ExternalLink className="size-3 shrink-0" />
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {prov?.source_url ? (
                          <a
                            href={prov.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                          >
                            <span className="max-w-xs truncate">
                              {prov.source_url}
                            </span>
                            <ExternalLink className="size-3 shrink-0" />
                          </a>
                        ) : (
                          prov?.source_name ?? "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Provenance / Data Sources */}
      <div className="rounded-xl border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-base font-semibold text-foreground">
            Source Provenance
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Supporting records from{" "}
            <code className="font-mono text-xs">data_sources</code>.
          </p>
        </div>

        {sourcesErr ? (
          <div className="px-6 py-4 text-sm text-destructive">
            Unable to load provenance records: {sourcesErr.message}
          </div>
        ) : !sources || sources.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-muted-foreground">
            No provenance records found for this startup.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Source Name</th>
                  <th className="px-6 py-3">Source URL</th>
                  <th className="px-6 py-3">Collected At</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sources.map((src) => (
                  <tr key={src.id} className="hover:bg-muted/20">
                    <td className="px-6 py-3 font-medium text-foreground">
                      {src.source_name}
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {src.source_url ? (
                        <a
                          href={src.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                        >
                          <span className="max-w-md truncate">
                            {src.source_url}
                          </span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {formatDate(src.collected_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function StartupDetailFallback() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-36 animate-pulse rounded-md bg-muted" />
      <div className="h-52 animate-pulse rounded-xl border bg-card" />
      <div className="h-44 animate-pulse rounded-xl border bg-card" />
    </div>
  );
}

export default function StartupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<StartupDetailFallback />}>
      <StartupDetailContent params={params} />
    </Suspense>
  );
}
