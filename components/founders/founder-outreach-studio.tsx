"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export interface FounderEmailItem {
  id: string;
  email: string;
  discovery_source: string | null;
  verification_status: string;
  confidence: number | null;
}

export interface EmailDraftItem {
  id: string;
  subject: string;
  body: string;
  status: string;
}

interface FounderOutreachStudioProps {
  founderId: string;
  hasStartupWebsite: boolean;
  initialEmails: FounderEmailItem[];
  initialDraft: EmailDraftItem | null;
}

export function FounderOutreachStudio({
  founderId,
  hasStartupWebsite,
  initialEmails,
  initialDraft,
}: FounderOutreachStudioProps) {
  const router = useRouter();

  const [emails, setEmails] = useState<FounderEmailItem[]>(initialEmails);
  const [enriching, setEnriching] = useState(false);
  const [enrichMsg, setEnrichMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [draftId, setDraftId] = useState<string | null>(
    initialDraft?.id ?? null
  );
  const [subject, setSubject] = useState(initialDraft?.subject ?? "");
  const [body, setBody] = useState(initialDraft?.body ?? "");
  const [draftLoading, setDraftLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draftMsg, setDraftMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleEnrichEmails() {
    setEnriching(true);
    setEnrichMsg(null);
    try {
      const res = await fetch(`/api/founders/${founderId}/enrich-email`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        domain?: string;
        hasMx?: boolean;
        emails?: FounderEmailItem[];
      };

      if (!res.ok) {
        setEnrichMsg({
          type: "error",
          text: data.error ?? `Failed to enrich emails (HTTP ${res.status}).`,
        });
        return;
      }

      setEmails(data.emails ?? []);
      setEnrichMsg({
        type: "success",
        text: data.hasMx
          ? `Generated ${data.emails?.length ?? 0} pattern(s) for ${data.domain} (MX records verified).`
          : `Generated ${data.emails?.length ?? 0} pattern(s) for ${data.domain} (no MX records detected).`,
      });
      router.refresh();
    } catch {
      setEnrichMsg({
        type: "error",
        text: "Network error while enriching founder emails.",
      });
    } finally {
      setEnriching(false);
    }
  }

  async function handleGenerateDraft() {
    setDraftLoading(true);
    setDraftMsg(null);
    try {
      const res = await fetch("/api/outreach/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", founderId }),
      });
      const data = (await res.json()) as {
        error?: string;
        draft?: EmailDraftItem;
      };
      if (!res.ok || !data.draft) {
        setDraftMsg({
          type: "error",
          text: data.error ?? `Failed to generate draft (HTTP ${res.status}).`,
        });
        return;
      }

      setDraftId(data.draft.id);
      setSubject(data.draft.subject);
      setBody(data.draft.body);
      setDraftMsg({
        type: "success",
        text: "Personalized draft generated from your profile and startup context.",
      });
      router.refresh();
    } catch {
      setDraftMsg({
        type: "error",
        text: "Network error while generating draft.",
      });
    } finally {
      setDraftLoading(false);
    }
  }

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    setDraftLoading(true);
    setDraftMsg(null);
    try {
      const res = await fetch("/api/outreach/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          founderId,
          draftId: draftId ?? undefined,
          subject,
          body,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        draft?: EmailDraftItem;
      };
      if (!res.ok || !data.draft) {
        setDraftMsg({
          type: "error",
          text: data.error ?? `Failed to save draft (HTTP ${res.status}).`,
        });
        return;
      }

      setDraftId(data.draft.id);
      setDraftMsg({ type: "success", text: "Draft saved." });
      router.refresh();
    } catch {
      setDraftMsg({
        type: "error",
        text: "Network error while saving draft.",
      });
    } finally {
      setDraftLoading(false);
    }
  }

  async function handleTestSend() {
    if (!draftId) {
      setDraftMsg({
        type: "error",
        text: "Generate or save a draft before recording a test send.",
      });
      return;
    }

    setSending(true);
    setDraftMsg(null);
    try {
      const res = await fetch("/api/outreach/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ founderId, draftId }),
      });
      const data = (await res.json()) as {
        error?: string;
        recipient?: string;
        safetyNote?: string;
      };
      if (!res.ok) {
        setDraftMsg({
          type: "error",
          text: data.error ?? `Test send failed (HTTP ${res.status}).`,
        });
        return;
      }

      setDraftMsg({
        type: "success",
        text:
          data.safetyNote ??
          `Test send recorded for ${data.recipient ?? "your account"}.`,
      });
      router.refresh();
    } catch {
      setDraftMsg({
        type: "error",
        text: "Network error while recording test send.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Founder Emails & MX Verification */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Mail className="size-4 text-muted-foreground" />
              <span>Candidate Email Addresses &amp; MX Verification</span>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Generates standard corporate email patterns from the
              startup&apos;s domain and verifies DNS MX records (\$0 cost).
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleEnrichEmails}
            disabled={enriching || !hasStartupWebsite}
            className="gap-1.5"
          >
            {enriching ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Checking MX...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="size-4" />
                <span>Generate &amp; Verify Emails</span>
              </>
            )}
          </Button>
        </div>

        {enrichMsg && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              enrichMsg.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {enrichMsg.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            )}
            <span>{enrichMsg.text}</span>
          </div>
        )}

        {emails.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No candidate emails generated yet. Click &ldquo;Generate &amp;
            Verify Emails&rdquo; above.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Candidate Email</th>
                  <th className="px-4 py-2.5">Pattern</th>
                  <th className="px-4 py-2.5">MX Status</th>
                  <th className="px-4 py-2.5">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {emails.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-foreground">
                      {item.email}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {item.discovery_source ?? "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${
                          item.verification_status === "mx_valid"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {item.verification_status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs tabular-nums text-muted-foreground">
                      {item.confidence !== null
                        ? `${Math.round(item.confidence * 100)}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cold Email Draft & Safe Test Send */}
      <form
        onSubmit={handleSaveDraft}
        className="space-y-4 rounded-xl border bg-card p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Sparkles className="size-4 text-muted-foreground" />
              <span>Personalized Cold Email Draft</span>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Generated from your saved profile and startup overlap. Test sends
              are safely logged for your account only — never sent to real
              founders.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleGenerateDraft}
            disabled={draftLoading}
            className="gap-1.5"
          >
            {draftLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            <span>Generate Draft</span>
          </Button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="draft-subject"
            className="block text-sm font-medium text-foreground"
          >
            Subject
          </label>
          <input
            id="draft-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject line..."
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="draft-body"
            className="block text-sm font-medium text-foreground"
          >
            Email Body
          </label>
          <textarea
            id="draft-body"
            required
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Click 'Generate Draft' or write your cold email..."
            className="w-full rounded-lg border border-input bg-background p-3 text-sm leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        {draftMsg && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              draftMsg.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {draftMsg.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            )}
            <span>{draftMsg.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="outline"
            disabled={draftLoading || !subject.trim() || !body.trim()}
            className="gap-1.5"
          >
            <Save className="size-4" />
            <span>Save Draft</span>
          </Button>

          <Button
            type="button"
            disabled={sending || !draftId}
            onClick={handleTestSend}
            className="gap-1.5"
          >
            {sending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Recording Test Send...</span>
              </>
            ) : (
              <>
                <Send className="size-4" />
                <span>Record Test Send (Safe Mode)</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
