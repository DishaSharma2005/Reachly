"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const STATUS_OPTIONS = [
  "queued",
  "sent",
  "replied",
  "bounced",
  "cancelled",
] as const;

export function OutreachStatusSelect({
  outreachId,
  initialStatus,
}: {
  outreachId: string;
  initialStatus: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [saving, setSaving] = useState(false);

  async function handleChange(nextStatus: string) {
    setStatus(nextStatus);
    setSaving(true);
    try {
      await fetch(`/api/outreach/${outreachId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <select
      value={status}
      disabled={saving}
      onChange={(e) => handleChange(e.target.value)}
      aria-label="Outreach status"
      className="h-7 rounded-md border border-input bg-background px-2 text-xs capitalize outline-none focus-visible:border-ring"
    >
      {STATUS_OPTIONS.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}
