import { z } from "zod";
import {
  FounderDiscoveryError,
  type DiscoverFoundersResult,
} from "@/services/founder-discovery/discover-core";

export const discoverFoundersRequestSchema = z
  .object({
    startupId: z.string().uuid("startupId must be a valid UUID."),
  })
  .strict();

export interface DiscoverFoundersHandlerDeps {
  authenticate: () => Promise<{ userId: string | null }>;
  discoverForStartup: (startupId: string) => Promise<DiscoverFoundersResult>;
}

export interface DiscoverFoundersHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

export async function handleDiscoverFoundersRequest(
  request: Request,
  deps: DiscoverFoundersHandlerDeps
): Promise<DiscoverFoundersHttpResponse> {
  const auth = await deps.authenticate();
  if (!auth.userId) {
    return {
      status: 401,
      body: { error: "Authentication required." },
    };
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      status: 400,
      body: { error: "Request body must be valid JSON." },
    };
  }

  const parsed = discoverFoundersRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid request payload.",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      },
    };
  }

  try {
    const result = await deps.discoverForStartup(parsed.data.startupId);
    return {
      status: 200,
      body: {
        status: result.status,
        startupId: result.startupId,
        startupName: result.startupName,
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        foundersCount: result.founders.length,
        pagesChecked: result.pagesChecked,
        blockedByRobots: result.blockedByRobots,
      },
    };
  } catch (err) {
    if (err instanceof FounderDiscoveryError) {
      return {
        status: err.statusCode,
        body: { error: err.message },
      };
    }

    return {
      status: 500,
      body: { error: "Failed to discover founders for this startup." },
    };
  }
}
