"use client";

import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function RecalculateMatchesButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleRecalculate() {
    setLoading(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/matches/recalculate", {
        method: "POST",
      });
      const data = (await response.json()) as {
        error?: string;
        totalMatches?: number;
        persistedFounderMatches?: number;
      };

      if (!response.ok) {
        setFeedback({
          type: "error",
          text:
            data.error ??
            `Failed to recalculate matches (HTTP ${response.status}).`,
        });
        return;
      }

      setFeedback({
        type: "success",
        text: `Recalculated ${data.totalMatches ?? 0} startup match(es) (${data.persistedFounderMatches ?? 0} founder match(es) saved).`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while recalculating matches.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        type="button"
        size="sm"
        onClick={handleRecalculate}
        disabled={loading}
        className="gap-1.5"
      >
        {loading ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Recalculating...</span>
          </>
        ) : (
          <>
            <RefreshCw className="size-4" />
            <span>Recalculate Matches</span>
          </>
        )}
      </Button>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="size-3.5 shrink-0" />
          ) : (
            <AlertCircle className="size-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
