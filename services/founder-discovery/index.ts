/**
 * Founder discovery module.
 * Identifies and persists founders from permitted public company/about/team pages.
 */

export {
  founderCandidateSchema,
  normalizeLinkedInUrl,
  type FounderCandidateInput,
  type ValidatedFounderCandidate,
} from "./schema";

export {
  extractFoundersFromHtml,
  extractFoundersFromWebsite,
  isPathAllowedByRobots,
  parseRobotsDisallowPaths,
  type ExtractFoundersOptions,
  type ExtractFoundersResult,
} from "./extract";

export {
  FounderDiscoveryError,
  discoverFoundersForStartupWithClient,
  type DiscoverFoundersResult,
} from "./discover-core";
