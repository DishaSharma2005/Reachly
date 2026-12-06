import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { extractStructuredProfileFromText } from "@/services/profile-extraction/extract-profile";
import { extractTextFromPdfBytes } from "@/services/profile-extraction/pdf-parser";
import { handleUploadCvRequest } from "./handler";

/**
 * Authenticated endpoint to upload a PDF resume to the user's private
 * `resumes` Storage folder, extract structured profile fields, and save them
 * to `public.profiles` under the user's own RLS session.
 */
export async function POST(request: Request) {
  const supabase = await createClient();

  const result = await handleUploadCvRequest(request, {
    authenticate: async () => {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) {
        return { userId: null };
      }
      return { userId: user.id };
    },
    uploadResumeToStorage: async ({ path, bytes }) => {
      const { error } = await supabase.storage
        .from("resumes")
        .upload(path, bytes, {
          contentType: "application/pdf",
          upsert: true,
        });
      if (error) {
        throw new Error(error.message);
      }
    },
    extractText: extractTextFromPdfBytes,
    extractProfile: extractStructuredProfileFromText,
    saveProfile: async ({ userId, profile, resumePath }) => {
      const { error } = await supabase.from("profiles").upsert(
        {
          id: userId,
          full_name: profile.full_name,
          education: profile.education as unknown as Json,
          experience: profile.experience as unknown as Json,
          skills: profile.skills,
          interests: profile.interests,
          resume_url: resumePath,
        },
        { onConflict: "id" }
      );
      if (error) {
        throw new Error(error.message);
      }
    },
  });

  return NextResponse.json(result.body, { status: result.status });
}
