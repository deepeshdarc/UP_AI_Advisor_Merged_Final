'use strict';

/**
 * Central search/recommendation runtime policy.
 *
 * All values may be overridden from .env so search behaviour is configurable
 * without duplicating limits across handlers/routes. Defaults preserve the
 * existing V54 behaviour.
 */

const SEARCH_DEFAULTS = {
  SEARCH_SINGLE_RESULT_MIN_SCORE: '100',
  SEARCH_DEFAULT_LIMIT: '10',
  SEARCH_DEFAULT_MIN_SCORE: '10',
  SEARCH_TARGETED_LIMIT: '3',
  SEARCH_TARGETED_MIN_SCORE: '1',
  SEARCH_HIGH_PRECISION_LIMIT: '3',
  SEARCH_HIGH_PRECISION_MIN_SCORE: '150',
  SEARCH_MAX_RESULT_LIMIT: '50',
  SEARCH_CLARIFICATION_CANDIDATE_LIMIT: '8',
  SEARCH_RECOMMENDATION_LIMIT: '5',
  SEARCH_RECOMMENDATION_SEARCH_MULTIPLIER: '4',
  SEARCH_RECOMMENDATION_SEARCH_MIN_CANDIDATES: '20',
  SEARCH_EXPANSION_ALTERNATIVES_LIMIT: '3',
  SEARCH_MULTI_SCHEME_LIMIT: '5'
};

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function int(value, fallback) {
  return Math.floor(num(value, fallback));
}

function boundedInt(value, fallback, min, max) {
  return Math.min(max, Math.max(min, int(value, fallback)));
}

function getSearchConfig() {
  return {
    singleResultMinScore: num(process.env.SEARCH_SINGLE_RESULT_MIN_SCORE, 100),
    defaultLimit: boundedInt(process.env.SEARCH_DEFAULT_LIMIT, 10, 1, 100),
    defaultMinScore: num(process.env.SEARCH_DEFAULT_MIN_SCORE, 10),
    targetedLimit: boundedInt(process.env.SEARCH_TARGETED_LIMIT, 3, 1, 100),
    targetedMinScore: num(process.env.SEARCH_TARGETED_MIN_SCORE, 1),
    highPrecisionLimit: boundedInt(process.env.SEARCH_HIGH_PRECISION_LIMIT, 3, 1, 100),
    highPrecisionMinScore: num(process.env.SEARCH_HIGH_PRECISION_MIN_SCORE, 150),
    maxResultLimit: boundedInt(process.env.SEARCH_MAX_RESULT_LIMIT, 50, 1, 500),
    clarificationCandidateLimit: boundedInt(process.env.SEARCH_CLARIFICATION_CANDIDATE_LIMIT, 8, 1, 100),
    recommendationLimit: boundedInt(process.env.SEARCH_RECOMMENDATION_LIMIT, 5, 1, 100),
    recommendationSearchMultiplier: boundedInt(process.env.SEARCH_RECOMMENDATION_SEARCH_MULTIPLIER, 4, 1, 20),
    recommendationSearchMinCandidates: boundedInt(process.env.SEARCH_RECOMMENDATION_SEARCH_MIN_CANDIDATES, 20, 1, 500),
    expansionAlternativesLimit: boundedInt(process.env.SEARCH_EXPANSION_ALTERNATIVES_LIMIT, 3, 1, 100),
    multiSchemeLimit: boundedInt(process.env.SEARCH_MULTI_SCHEME_LIMIT, 5, 1, 100)
  };
}

module.exports = { getSearchConfig, SEARCH_DEFAULTS };
