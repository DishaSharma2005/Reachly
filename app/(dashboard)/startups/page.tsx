import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { StartupFilters } from "@/components/startups/startup-filters";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 20;

interface StartupsSearchParams {
  q?: string;
  industry?: string;
  location?: string;
  page?: string;
}

function buildPageHref(
  params: StartupsSearchParams,
  nextPage: number
): string {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.industry) qs.set("industry", params.industry);
  if (params.location) qs.set("location", params.location);
  if (nextPage > 1) qs.set("page", String(nextPage));
  const str = qs.toString();
  return str ? `/startups?${str}` : "/startups";
}

async function StartupsContent({
  searchParams,
}: {
  searchParams: Promise<StartupsSearchParams>;
}) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const resolvedParams = await searchParams;
  const query = resolvedParams.q?.trim() ?? "";
  const industry = resolvedParams.industry?.trim() ?? "";
  const location = resolvedParams.location?.trim() ?? "";
  const page = Math.max(1, Number.parseInt(resolvedParams.page ?? "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let listQuery = supabase
    .from("startups")
    .select(
      "id, name, website, industry, location, funding_stage, source_status, created_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (query) {
    listQuery = listQuery.ilike("name", `%${query}%`);
  }
  if (industry) {
    listQuery = listQuery.eq("industry", industry);
  }
  if (location) {
    listQuery = listQuery.eq("location", location);
  }

  const [{ data: startups, count, error: listError }, { data: facetRows }] =
    await Promise.all([
      listQuery,
      supabase
        .from("startups")
        .select("industry, location")
        .limit(1000),
    ]);

  const industries = Array.from(
    new Set(
      (facetRows ?? [])
        .map((r) => r.industry?.trim())
        .filter((v): v is string => Boolean(v))
    )
  ).sort((a, b) => a.localeCompare(b));

  const locations = Array.from(
    new Set(
      (facetRows ?? [])
        .map((r) => r.location?.trim())
        .filter((v): v is string => Boolean(v))
    )
  ).sort((a, b) => a.localeCompare(b));

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Startups
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {totalCount} startup{totalCount === 1 ? "" : "s"} in your catalog.
          </p>
        </div>

        <Link
          href="/dashboard"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Import More Startups
        </Link>
      </div>

      <StartupFilters
        initialQuery={query}
        initialIndustry={industry}
        initialLocation={location}
        industries={industries}
        locations={locations}
      />

      {listError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Failed to load startups: {listError.message}
        </div>
      ) : !startups || startups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card px-6 py-14 text-center">
          <Building2 className="size-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            No startups found
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {query || industry || location
              ? "Try clearing or adjusting your search and filter criteria."
              : "Import a CSV or run the YC OSS India connector from the dashboard to populate your catalog."}
          </p>
          <div className="mt-4">
            <Link
              href={query || industry || location ? "/startups" : "/dashboard"}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {query || industry || location
                ? "Clear filters"
                : "Go to Dashboard"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Startup</th>
                  <th className="px-5 py-3">Website</th>
                  <th className="px-5 py-3">Industry</th>
                  <th className="px-5 py-3">Location</th>
                  <th className="px-5 py-3">Stage</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {startups.map((startup) => (
                  <tr key={startup.id} className="hover:bg-muted/20">
                    <td className="px-5 py-3.5 font-medium">
                      <Link
                        href={`/startups/${startup.id}`}
                        className="text-foreground underline-offset-4 hover:underline"
                      >
                        {startup.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {startup.website ? (
                        <a
                          href={startup.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                        >
                          <span className="max-w-[180px] truncate">
                            {startup.website.replace(/^https?:\/\/(www\.)?/, "")}
                          </span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {startup.industry ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {startup.location ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {startup.funding_stage ?? "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center rounded-full border bg-muted/50 px-2 py-0.5 text-xs font-medium capitalize text-foreground">
                        {startup.source_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted-foreground">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                {page > 1 ? (
                  <Link
                    href={buildPageHref(resolvedParams, page - 1)}
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    <ChevronLeft className="size-3.5" />
                    <span>Previous</span>
                  </Link>
                ) : (
                  <span className="inline-flex h-6 items-center gap-1 rounded-md border px-2 opacity-40">
                    <ChevronLeft className="size-3.5" />
                    <span>Previous</span>
                  </span>
                )}

                {page < totalPages ? (
                  <Link
                    href={buildPageHref(resolvedParams, page + 1)}
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    <span>Next</span>
                    <ChevronRight className="size-3.5" />
                  </Link>
                ) : (
                  <span className="inline-flex h-6 items-center gap-1 rounded-md border px-2 opacity-40">
                    <span>Next</span>
                    <ChevronRight className="size-3.5" />
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StartupsLoadingState() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
      <div className="h-14 animate-pulse rounded-xl border bg-card" />
      <div className="h-72 animate-pulse rounded-xl border bg-card" />
    </div>
  );
}

export default function StartupsPage({
  searchParams,
}: {
  searchParams: Promise<StartupsSearchParams>;
}) {
  return (
    <Suspense fallback={<StartupsLoadingState />}>
      <StartupsContent searchParams={searchParams} />
    </Suspense>
  );
}
