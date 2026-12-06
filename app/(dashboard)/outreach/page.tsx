import { Mail, Send } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { OutreachStatusSelect } from "@/components/outreach/outreach-status-select";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

async function OutreachContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: records, error } = await supabase
    .from("outreach")
    .select(
      `
      id,
      status,
      sent_at,
      follow_up_at,
      created_at,
      founder_id,
      founders ( id, full_name, designation, startups ( id, name ) ),
      email_drafts ( id, subject )
    `
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Outreach Tracker
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track test-sent cold emails, replies, and follow-up reminders.
          </p>
        </div>

        <Link
          href="/matches"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Find Matched Founders
        </Link>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Failed to load outreach records: {error.message}
        </div>
      ) : !records || records.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card px-6 py-14 text-center">
          <Send className="size-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            No outreach recorded yet
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Open a matched founder&apos;s profile to generate a personalized
            cold email draft and record a safe test send.
          </p>
          <div className="mt-4">
            <Link href="/matches" className={buttonVariants({ size: "sm" })}>
              Go to Matches
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Founder</th>
                  <th className="px-5 py-3">Startup</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Sent At</th>
                  <th className="px-5 py-3">Follow-up</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((rec) => {
                  const founder = rec.founders as unknown as {
                    id: string;
                    full_name: string;
                    designation: string | null;
                    startups: { id: string; name: string } | null;
                  } | null;
                  const draft = rec.email_drafts as unknown as {
                    id: string;
                    subject: string;
                  } | null;

                  return (
                    <tr key={rec.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3.5 font-medium">
                        {founder ? (
                          <Link
                            href={`/founders/${founder.id}`}
                            className="text-foreground underline-offset-4 hover:underline"
                          >
                            {founder.full_name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground">
                        {founder?.startups ? (
                          <Link
                            href={`/startups/${founder.startups.id}`}
                            className="underline-offset-4 hover:text-foreground hover:underline"
                          >
                            {founder.startups.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="max-w-xs truncate px-5 py-3.5 text-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate">
                            {draft?.subject ?? "—"}
                          </span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <OutreachStatusSelect
                          outreachId={rec.id}
                          initialStatus={rec.status}
                        />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">
                        {formatDate(rec.sent_at)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">
                        {formatDate(rec.follow_up_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OutreachPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-8 w-44 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-xl border bg-card" />
        </div>
      }
    >
      <OutreachContent />
    </Suspense>
  );
}
