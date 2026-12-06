"use client";

import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  EducationEntry,
  ExperienceEntry,
  ExtractedProfile,
} from "@/services/profile-extraction/schema";

interface ProfileEditorProps {
  initialProfile: ExtractedProfile;
  initialResumePath: string | null;
}

export function ProfileEditor({
  initialProfile,
  initialResumePath,
}: ProfileEditorProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resumePath, setResumePath] = useState<string | null>(
    initialResumePath
  );
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [fullName, setFullName] = useState(initialProfile.full_name ?? "");
  const [education, setEducation] = useState<EducationEntry[]>(
    initialProfile.education
  );
  const [experience, setExperience] = useState<ExperienceEntry[]>(
    initialProfile.experience
  );
  const [skillsText, setSkillsText] = useState(
    initialProfile.skills.join(", ")
  );
  const [interestsText, setInterestsText] = useState(
    initialProfile.interests.join(", ")
  );

  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handlePdfUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setUploadStatus({
        type: "error",
        text: "Please select a PDF resume (max 5 MB).",
      });
      return;
    }

    setUploading(true);
    setUploadStatus(null);
    setSaveStatus(null);

    try {
      const formData = new FormData();
      formData.set("file", selectedFile);

      const response = await fetch("/api/profile/upload-cv", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        error?: string;
        resumePath?: string;
        profile?: ExtractedProfile;
      };

      if (!response.ok) {
        setUploadStatus({
          type: "error",
          text: data.error ?? `Upload failed (HTTP ${response.status}).`,
        });
        return;
      }

      if (data.resumePath) {
        setResumePath(data.resumePath);
      }

      if (data.profile) {
        setFullName(data.profile.full_name ?? "");
        setEducation(data.profile.education ?? []);
        setExperience(data.profile.experience ?? []);
        setSkillsText((data.profile.skills ?? []).join(", "));
        setInterestsText((data.profile.interests ?? []).join(", "));
      }

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setUploadStatus({
        type: "success",
        text: "Resume uploaded and profile extracted. Review and save any corrections below.",
      });
      router.refresh();
    } catch {
      setUploadStatus({
        type: "error",
        text: "Network error while uploading resume.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setSaveStatus(null);

    const payload: ExtractedProfile = {
      full_name: fullName.trim() || null,
      education: education.filter((ed) => ed.institution.trim().length > 0),
      experience: experience.filter((ex) => ex.title.trim().length > 0),
      skills: skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      interests: interestsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };

    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setSaveStatus({
          type: "error",
          text: data.error ?? `Failed to save profile (HTTP ${response.status}).`,
        });
        return;
      }

      setSaveStatus({
        type: "success",
        text: "Profile saved successfully.",
      });
      router.refresh();
    } catch {
      setSaveStatus({
        type: "error",
        text: "Network error while saving profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* PDF Upload Card */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Upload Resume (PDF)
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload your PDF resume (max 5 MB). Stored in a private,
              user-isolated bucket and parsed automatically.
            </p>
          </div>
          {resumePath && (
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground">
              <FileText className="size-3.5" />
              <span>Resume on file</span>
            </span>
          )}
        </div>

        <form onSubmit={handlePdfUpload} className="mt-4 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => {
              setSelectedFile(e.target.files?.[0] ?? null);
              setUploadStatus(null);
            }}
            className="block w-full cursor-pointer rounded-lg border border-input bg-background px-3 py-2 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80"
          />

          <Button
            type="submit"
            disabled={uploading || !selectedFile}
            className="gap-1.5"
          >
            {uploading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Uploading &amp; Extracting...</span>
              </>
            ) : (
              <>
                <Upload className="size-4" />
                <span>Upload &amp; Extract Profile</span>
              </>
            )}
          </Button>
        </form>

        {uploadStatus && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
              uploadStatus.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {uploadStatus.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{uploadStatus.text}</span>
          </div>
        )}
      </div>

      {/* Editable Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="space-y-6 rounded-xl border bg-card p-6"
      >
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Extracted Profile Details
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Review and edit your information before saving.
          </p>
        </div>

        {/* Full Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="full-name"
            className="block text-sm font-medium text-foreground"
          >
            Full Name
          </label>
          <input
            id="full-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        {/* Education */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">
              Education &amp; College
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() =>
                setEducation((prev) => [
                  ...prev,
                  { institution: "", degree: null, field: null, period: null },
                ])
              }
              className="gap-1"
            >
              <Plus className="size-3.5" />
              <span>Add Education</span>
            </Button>
          </div>

          {education.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No education entries yet.
            </p>
          ) : (
            <div className="space-y-3">
              {education.map((ed, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    placeholder="Institution / College"
                    value={ed.institution}
                    onChange={(e) =>
                      setEducation((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, institution: e.target.value }
                            : item
                        )
                      )
                    }
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-5"
                  />
                  <input
                    type="text"
                    placeholder="Degree"
                    value={ed.degree ?? ""}
                    onChange={(e) =>
                      setEducation((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, degree: e.target.value || null }
                            : item
                        )
                      )
                    }
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-4"
                  />
                  <input
                    type="text"
                    placeholder="Period"
                    value={ed.period ?? ""}
                    onChange={(e) =>
                      setEducation((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, period: e.target.value || null }
                            : item
                        )
                      )
                    }
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-2"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      setEducation((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove education entry"
                    className="text-muted-foreground hover:text-destructive sm:col-span-1"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Experience & Projects */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">
              Work Experience, Internships &amp; Projects
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setExperience((prev) => [
                    ...prev,
                    {
                      kind: "experience",
                      title: "",
                      organization: null,
                      period: null,
                      description: null,
                    },
                  ])
                }
                className="gap-1"
              >
                <Plus className="size-3.5" />
                <span>Add Experience</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setExperience((prev) => [
                    ...prev,
                    {
                      kind: "project",
                      title: "",
                      organization: null,
                      period: null,
                      description: null,
                    },
                  ])
                }
                className="gap-1"
              >
                <Plus className="size-3.5" />
                <span>Add Project</span>
              </Button>
            </div>
          </div>

          {experience.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No experience or project entries yet.
            </p>
          ) : (
            <div className="space-y-3">
              {experience.map((ex, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-lg border bg-muted/20 p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-12">
                    <select
                      value={ex.kind}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  kind:
                                    e.target.value === "project"
                                      ? "project"
                                      : "experience",
                                }
                              : item
                          )
                        )
                      }
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                    >
                      <option value="experience">Experience</option>
                      <option value="project">Project</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Role or Project Title"
                      value={ex.title}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, title: e.target.value }
                              : item
                          )
                        )
                      }
                      className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-4"
                    />
                    <input
                      type="text"
                      placeholder="Company / Organization"
                      value={ex.organization ?? ""}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  organization: e.target.value || null,
                                }
                              : item
                          )
                        )
                      }
                      className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-3"
                    />
                    <input
                      type="text"
                      placeholder="Period"
                      value={ex.period ?? ""}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, period: e.target.value || null }
                              : item
                          )
                        )
                      }
                      className="h-8 rounded-md border border-input bg-background px-2.5 text-sm sm:col-span-2"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() =>
                        setExperience((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label="Remove entry"
                      className="text-muted-foreground hover:text-destructive sm:col-span-1"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <input
                    type="text"
                    placeholder="Summary / highlights (optional)"
                    value={ex.description ?? ""}
                    onChange={(e) =>
                      setExperience((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, description: e.target.value || null }
                            : item
                        )
                      )
                    }
                    className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Skills */}
        <div className="space-y-1.5">
          <label
            htmlFor="skills"
            className="block text-sm font-medium text-foreground"
          >
            Skills &amp; Technologies{" "}
            <span className="text-xs font-normal text-muted-foreground">
              (comma-separated)
            </span>
          </label>
          <input
            id="skills"
            type="text"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="TypeScript, Next.js, PostgreSQL, Python"
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        {/* Interests */}
        <div className="space-y-1.5">
          <label
            htmlFor="interests"
            className="block text-sm font-medium text-foreground"
          >
            Interests{" "}
            <span className="text-xs font-normal text-muted-foreground">
              (comma-separated)
            </span>
          </label>
          <input
            id="interests"
            type="text"
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="FinTech, Developer Tools, AI Systems"
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        {saveStatus && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
              saveStatus.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {saveStatus.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{saveStatus.text}</span>
          </div>
        )}

        <Button type="submit" disabled={saving} className="gap-1.5">
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save className="size-4" />
              <span>Save Profile</span>
            </>
          )}
        </Button>
      </form>
    </div>
  );
}
