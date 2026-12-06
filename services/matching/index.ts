/**
 * Matching module.
 * Deterministic, explainable scoring and ranking of startups & founders against user profiles.
 */

export {
  scoreStartupsForProfile,
  type MatchableFounder,
  type MatchableStartup,
  type StartupMatchScore,
} from "./score";

export {
  computeMatchesForUserWithClient,
  recalculateAndPersistMatchesWithClient,
  type ComputeMatchesResult,
} from "./match-core";
