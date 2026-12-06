import {
  Building2,
  ExternalLink,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RecalculateMatchesButton } from "@/components/matches/recalculate-matches-button";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { computeMatchesForUser } from "@/services/matching/match";

function scoreBadgeStyle(score: number): string {
  if (score >= 60) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (score >= 30) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

async function MatchesContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let result;
  let loadError: string | null = null;
  try {
    result = await computeMatchesForUser(user.id);
  } catch (err) {
    loadError =
      err instanceof Error ? err.message : "Failed to compute startup matches.";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Startup &amp; Founder Matches
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Explainable recommendations ranked by skill overlap, industry/interest
            fit, and experience alignment.
          </p>
        </div>

        <RecalculateMatchesButton />
      </div>

      {loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {loadError}
        </div>
      ) : !result?.hasProfile ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card px-6 py-14 text-center">
          <UserCheck className="size-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            Complete your profile to see matches
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Upload your CV or add your skills, education, experience, and
            interests on the Profile page so Reachly can rank startups for you.
          </p>
          <div className="mt-4">
            <Link href="/profile" className={buttonVariants({ size: "sm" })}>
              Go to Profile
            </Link>
          </div>
        </div>
      ) : result.matches.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card px-6 py-14 text-center">
          <Building2 className="size-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            No startups in catalog yet
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Import curated startups or run a public connector from the Dashboard
            to generate matches.
          </p>
          <div className="mt-4">
            <Link href="/dashboard" className={buttonVariants({ size: "sm" })}>
              Go to Dashboard
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {result.matches.map((item) => (
            <article
              key={item.startup.id}
              className="rounded-xl border bg-card p-6 transition-colors hover:border-foreground/20"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/startups/${item.startup.id}`}
                      className="text-lg font-semibold tracking-tight text-foreground underline-offset-4 hover:underline"
                    >
                      {item.startup.name}
                    </Link>
                    {item.startup.industry && (
                      <span className="rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {item.startup.industry}
                      </span>
                    )}
                    {item.startup.location && (
                      <span className="text-xs text-muted-foreground">
                        {item.startup.location}
                      </span>
                    )}
                  </div>

                  {item.startup.website && (
                    <a
                      href={item.startup.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      <span>{item.startup.website}</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${scoreBadgeStyle(
                    item.score
                  )}`}
                >
                  <Sparkles className="size-3.5" />
                  <span>{item.score} / 100</span>
                </div>
              </div>

              {item.startup.description && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {item.startup.description}
                </p>
              )}

              {/* Match Reasons */}
              <div className="mt-4 space-y-2 border-t pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Why this matches
                </h3>
                <ul className="list-disc space-y-1 pl-4 text-sm text-foreground">
                  {item.reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>

              {/* Matched Profile Signals & Founders */}
              <div className="mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Matched Profile Signals
                  </h3>
                  {item.matchedSkills.length === 0 &&
                  item.matchedExperience.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Matched via domain/industry alignment rather than exact
                      keyword overlap.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {item.matchedSkills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground"
                        >
                          {skill}
                        </span>
                      ))}
                      {item.matchedExperience.map((exp) => (
                        <span
                          key={exp}
                          className="rounded-md border border-dashed px-2 py-0.5 text-xs text-muted-foreground"
                        >
                          {exp}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Users className="size-3.5" />
                    <span>Founders</span>
                  </h3>
                  {item.founders.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No founder data yet.{" "}
                      <Link
                        href={`/startups/${item.startup.id}`}
                        className="font-medium text-foreground underline-offset-4 hover:underline"
                      >
                        Discover founders
                      </Link>
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs">
                      {item.founders.map((founder) => (
                        <li
                          key={founder.id}
                          className="flex flex-wrap items-center gap-1.5 text-foreground"
                        >
                          <Link
                            href={`/founders/${founder.id}`}
                            className="font-medium text-foreground underline-offset-4 hover:underline"
                          >
                            {founder.full_name}
                          </Link>
                          {founder.designation && (
                            <span className="text-muted-foreground">
                              — {founder.designation}
                            </span>
                          )}
                          {founder.linkedin_url && (
                            <a
                              href={founder.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            >
                              <span>LinkedIn</span>
                              <ExternalLink className="size-2.5" />
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function MatchesLoadingState() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-48 animate-pulse rounded-xl border bg-card" />
      ))}
    </div>
  );
}

export default function MatchesPage() {
  return (
    <Suspense fallback={<MatchesLoadingState />}>
      <MatchesContent />
    </Suspense>
  );
}
