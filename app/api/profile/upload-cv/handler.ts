import type { Json } from "@/types/database.types";
import {
  validatePdfFile,
  type ExtractedProfile,
} from "@/services/profile-extraction/schema";

export interface UploadCvAuthResult {
  userId: string | null;
}

export interface UploadCvHandlerDeps {
  authenticate: () => Promise<UploadCvAuthResult>;
  uploadResumeToStorage: (input: {
    userId: string;
    path: string;
    bytes: Uint8Array;
  }) => Promise<void>;
  extractText: (bytes: Uint8Array) => Promise<string>;
  extractProfile: (text: string) => ExtractedProfile;
  saveProfile: (input: {
    userId: string;
    profile: ExtractedProfile;
    resumePath: string;
  }) => Promise<void>;
}

export interface UploadCvHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Framework-agnostic handler for POST /api/profile/upload-cv.
 * Uses only the authenticated user's session (no service-role key).
 */
export async function handleUploadCvRequest(
  request: Request,
  deps: UploadCvHandlerDeps
): Promise<UploadCvHttpResponse> {
  const auth = await deps.authenticate();
  if (!auth.userId) {
    return {
      status: 401,
      body: { error: "Authentication required." },
    };
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return {
      status: 400,
      body: { error: "Request must be multipart/form-data with a PDF file." },
    };
  }

  const uploaded = formData.get("file");
  if (!(uploaded instanceof File)) {
    return {
      status: 400,
      body: { error: 'Missing required "file" field in form-data.' },
    };
  }

  const bytes = new Uint8Array(await uploaded.arrayBuffer());
  const validation = validatePdfFile(
    { name: uploaded.name, type: uploaded.type, size: uploaded.size },
    bytes
  );

  if (!validation.valid) {
    const status = uploaded.size > 5 * 1024 * 1024 ? 413 : 400;
    return {
      status,
      body: { error: validation.error ?? "Invalid PDF file." },
    };
  }

  // User-isolated storage path: <userId>/resume-<timestamp>.pdf
  const storagePath = `${auth.userId}/resume-${Date.now()}.pdf`;

  try {
    await deps.uploadResumeToStorage({
      userId: auth.userId,
      path: storagePath,
      bytes,
    });
  } catch (err) {
    return {
      status: 500,
      body: {
        error:
          err instanceof Error
            ? `Failed to store resume PDF: ${err.message}`
            : "Failed to store resume PDF.",
      },
    };
  }

  let extractedText = "";
  let extractedProfile: ExtractedProfile;
  try {
    extractedText = await deps.extractText(bytes);
    extractedProfile = deps.extractProfile(extractedText);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[upload-cv] PDF text extraction failed:", reason);
    return {
      status: 422,
      body: {
        error:
          "The PDF was uploaded, but its text could not be parsed. Please try a text-based PDF or fill in your profile manually.",
        reason,
        resumePath: storagePath,
      },
    };
  }

  try {
    await deps.saveProfile({
      userId: auth.userId,
      profile: extractedProfile,
      resumePath: storagePath,
    });
  } catch (err) {
    return {
      status: 500,
      body: {
        error:
          err instanceof Error
            ? `Failed to save extracted profile: ${err.message}`
            : "Failed to save extracted profile.",
      },
    };
  }

  return {
    status: 200,
    body: {
      resumePath: storagePath,
      extractedTextLength: extractedText.length,
      profile: {
        full_name: extractedProfile.full_name,
        education: extractedProfile.education as unknown as Json,
        experience: extractedProfile.experience as unknown as Json,
        skills: extractedProfile.skills,
        interests: extractedProfile.interests,
      },
    },
  };
}
