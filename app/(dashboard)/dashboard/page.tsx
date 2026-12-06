import { ArrowRight, Building2, CheckCircle2, Clock, ListChecks } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DiscoveryActions } from "@/components/dashboard/discovery-actions";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    completed:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    running:
      "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
    pending:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    failed:
      "border-destructive/30 bg-destructive/10 text-destructive",
    cancelled:
      "border-border bg-muted text-muted-foreground",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${
        styles[status] ?? styles.cancelled
      }`}
    >
      {status}
    </span>
  );
}

async function DashboardContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [
    { count: totalStartups, error: startupsErr },
    { count: totalJobs, error: jobsCountErr },
    { count: completedJobs, error: completedErr },
    { data: recentJobs, error: recentJobsErr },
  ] = await Promise.all([
    supabase.from("startups").select("id", { count: "exact", head: true }),
    supabase
      .from("discovery_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
    supabase
      .from("discovery_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "completed"),
    supabase
      .from("discovery_jobs")
      .select("id, job_type, status, records_found, error_message, created_at, completed_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const queryError =
    startupsErr?.message ??
    jobsCountErr?.message ??
    completedErr?.message ??
    recentJobsErr?.message ??
    null;

  const latestJob = recentJobs?.[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Discovery Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage Indian startup imports, run public connectors, and monitor
            job history.
          </p>
        </div>

        <Link
          href="/startups"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <span>Browse Startups</span>
          <ArrowRight className="size-4" />
        </Link>
      </div>

      {queryError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Unable to load some dashboard data: {queryError}
        </div>
      )}

      {/* Real KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Total Startups</span>
            <Building2 className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {totalStartups ?? 0}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Discovery Jobs</span>
            <ListChecks className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {totalJobs ?? 0}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Completed Jobs</span>
            <CheckCircle2 className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {completedJobs ?? 0}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Latest Import Records</span>
            <Clock className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {latestJob ? latestJob.records_found : 0}
          </p>
        </div>
      </div>

      {/* Discovery Actions */}
      <DiscoveryActions />

      {/* Import History */}
      <div className="rounded-xl border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-base font-semibold text-foreground">
            Import History
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Recent discovery jobs run under your account.
          </p>
        </div>

        {!recentJobs || recentJobs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-muted-foreground">
            No discovery jobs yet. Upload a CSV or run a YC OSS India import
            above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Job Type</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Records Found</th>
                  <th className="px-6 py-3">Created</th>
                  <th className="px-6 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-muted/20">
                    <td className="px-6 py-3 font-mono text-xs text-foreground">
                      {job.job_type}
                    </td>
                    <td className="px-6 py-3">
                      <StatusBadge status={job.status} />
                    </td>
                    <td className="px-6 py-3 tabular-nums text-foreground">
                      {job.records_found}
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {formatDate(job.created_at)}
                    </td>
                    <td className="px-6 py-3 text-xs text-muted-foreground">
                      {job.error_message ?? "—"}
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

function DashboardLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border bg-card" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl border bg-card" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <DashboardContent />
    </Suspense>
  );
}
