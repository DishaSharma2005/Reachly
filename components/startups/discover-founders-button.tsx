"use client";

import { AlertCircle, CheckCircle2, Loader2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface DiscoverFoundersResponse {
  status?: "found" | "not_found";
  inserted?: number;
  updated?: number;
  skipped?: number;
  foundersCount?: number;
  blockedByRobots?: boolean;
  error?: string;
}

export function DiscoverFoundersButton({
  startupId,
  hasWebsite,
}: {
  startupId: string;
  hasWebsite: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "empty" | "error";
    text: string;
  } | null>(null);

  async function handleDiscover() {
    setLoading(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/founders/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startupId }),
      });

      const data = (await response.json()) as DiscoverFoundersResponse;

      if (!response.ok) {
        setFeedback({
          type: "error",
          text:
            data.error ??
            `Founder discovery failed (HTTP ${response.status}).`,
        });
        return;
      }

      if (data.status === "not_found") {
        setFeedback({
          type: "empty",
          text: data.blockedByRobots
            ? "Discovery skipped because the website's robots.txt disallows automated access."
            : "No publicly listed founders were found on the company's website.",
        });
      } else {
        setFeedback({
          type: "success",
          text: `Found ${data.foundersCount ?? 0} founder(s) — ${data.inserted ?? 0} added, ${data.updated ?? 0} updated, ${data.skipped ?? 0} unchanged.`,
        });
      }

      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while running founder discovery.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="sm"
          onClick={handleDiscover}
          disabled={loading || !hasWebsite}
          className="gap-1.5"
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Discovering Founders...</span>
            </>
          ) : (
            <>
              <Users className="size-4" />
              <span>Discover Founders</span>
            </>
          )}
        </Button>

        {!hasWebsite && (
          <span className="text-xs text-muted-foreground">
            Add a website URL to enable public founder discovery.
          </span>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : feedback.type === "empty"
                ? "border-border bg-muted/50 text-muted-foreground"
                : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
