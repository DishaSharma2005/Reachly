import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProfileEditor } from "@/components/profile/profile-editor";
import { createClient } from "@/lib/supabase/server";
import {
  extractedProfileSchema,
  type ExtractedProfile,
} from "@/services/profile-extraction/schema";

async function ProfileContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profileRow, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        Failed to load profile: {error.message}
      </div>
    );
  }

  const parsed = extractedProfileSchema.safeParse({
    full_name: profileRow?.full_name ?? null,
    education: Array.isArray(profileRow?.education)
      ? profileRow.education
      : [],
    experience: Array.isArray(profileRow?.experience)
      ? profileRow.experience
      : [],
    skills: profileRow?.skills ?? [],
    interests: profileRow?.interests ?? [],
  });

  const initialProfile: ExtractedProfile = parsed.success
    ? parsed.data
    : {
        full_name: null,
        education: [],
        experience: [],
        skills: [],
        interests: [],
      };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Your Profile
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload your CV to extract skills, education, and experience, or edit
          your details manually.
        </p>
      </div>

      <ProfileEditor
        initialProfile={initialProfile}
        initialResumePath={profileRow?.resume_url ?? null}
      />
    </div>
  );
}

function ProfileLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-44 animate-pulse rounded-md bg-muted" />
      <div className="h-44 animate-pulse rounded-xl border bg-card" />
      <div className="h-80 animate-pulse rounded-xl border bg-card" />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileContent />
    </Suspense>
  );
}
