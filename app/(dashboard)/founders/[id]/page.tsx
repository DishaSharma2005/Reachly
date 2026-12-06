import { ArrowLeft, Building2, ExternalLink, Sparkles, User } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FounderOutreachStudio } from "@/components/founders/founder-outreach-studio";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function FounderDetailContent({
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

  const { data: founder, error: founderErr } = await supabase
    .from("founders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (founderErr) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        Failed to load founder: {founderErr.message}
      </div>
    );
  }
  if (!founder) {
    notFound();
  }

  const [
    { data: startup },
    { data: matchRow },
    { data: emails },
    { data: latestDraft },
  ] = await Promise.all([
    supabase
      .from("startups")
      .select("id, name, website, industry, location, description")
      .eq("id", founder.startup_id)
      .maybeSingle(),
    supabase
      .from("matches")
      .select("match_score, match_reasons")
      .eq("user_id", user.id)
      .eq("founder_id", founder.id)
      .maybeSingle(),
    supabase
      .from("founder_emails")
      .select("id, email, discovery_source, verification_status, confidence")
      .eq("founder_id", founder.id)
      .order("confidence", { ascending: false }),
    supabase
      .from("email_drafts")
      .select("id, subject, body, status")
      .eq("user_id", user.id)
      .eq("founder_id", founder.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const reasons = Array.isArray(matchRow?.match_reasons)
    ? (matchRow.match_reasons as string[])
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={startup ? `/startups/${startup.id}` : "/matches"}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="size-4" />
          <span>{startup ? `Back to ${startup.name}` : "Back to Matches"}</span>
        </Link>

        <Link
          href="/outreach"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          View Outreach Tracker
        </Link>
      </div>

      {/* Founder Profile Header */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <User className="size-5 text-muted-foreground" />
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {founder.full_name}
              </h1>
            </div>
            <p className="text-sm text-muted-foreground">
              {founder.designation ?? "Founder"}
              {startup ? ` at ${startup.name}` : ""}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              {startup && (
                <Link
                  href={`/startups/${startup.id}`}
                  className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                >
                  <Building2 className="size-3.5" />
                  <span>{startup.name}</span>
                </Link>
              )}
              {founder.linkedin_url && (
                <a
                  href={founder.linkedin_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                >
                  <span>LinkedIn Profile</span>
                  <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          </div>

          {matchRow && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Sparkles className="size-3.5" />
              <span>Match: {matchRow.match_score} / 100</span>
            </div>
          )}
        </div>

        {reasons.length > 0 && (
          <div className="mt-4 border-t pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Why this founder matches you
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-foreground">
              {reasons.map((r, idx) => (
                <li key={idx}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <FounderOutreachStudio
        founderId={founder.id}
        hasStartupWebsite={Boolean(startup?.website)}
        initialEmails={emails ?? []}
        initialDraft={latestDraft ?? null}
      />
    </div>
  );
}

export default function FounderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-44 animate-pulse rounded-xl border bg-card" />
          <div className="h-64 animate-pulse rounded-xl border bg-card" />
        </div>
      }
    >
      <FounderDetailContent params={params} />
    </Suspense>
  );
}
