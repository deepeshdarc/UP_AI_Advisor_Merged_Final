const { formatVerifiedResponse, getStatus } = require('./aiProviderManager');
const { aiAllowed } = require('./aiGate');

// Presentation never changes deterministic routing. It only rewrites the
// final deterministic reply after the canonical engine has completed.
// Components/candidates remain structured UI data owned by the app.
const PROTECTED_MODES = new Set(['calculation','eligibility_check','eligibility_info','documents','comparison','multi_intent','profile_ack','profile_view','profile_update','clarification_needed']);
const ALWAYS_FALLBACK_MODES = new Set(['not_found', 'error', 'internal_error']);
const PRESENTATION_ELIGIBLE_MODES = new Set([
  'scheme_detail_full',
  'service_detail_full',
  'info_get',
  'concept',
  'dic_info',
  'dic_info_not_found',
  'process'
]);

function presentationEnabled() {
  const mode = String(process.env.AI_MODE || '').trim().toLowerCase();
  const legacy = String(process.env.AI_PRESENTATION_MODE || '').trim().toLowerCase();
  return mode === 'presentation' || legacy === 'safe';
}

function resolveLanguage(question, result, requestedLanguage) {
  const explicit = String(requestedLanguage || result?.language || result?.lang || '').trim().toLowerCase();
  if (explicit === 'hi' || explicit === 'hindi') return 'Hindi';
  if (explicit === 'en' || explicit === 'english') return 'English';
  if (explicit === 'hinglish') return 'natural Hinglish';
  const q = String(question || '').toLowerCase();
  if (/[\u0900-\u097F]/.test(q)) return 'Hindi';
  if (/\b(kya|hai|me|mein|ka|ki|ke|ko|kitna|kaise|samjhao|batao|chahiye|milega|yojana|subsidy|loan)\b/.test(q)) return 'natural Hinglish';
  return 'English';
}

async function maybeFormatResponse(question, result, mode = process.env.AI_PRESENTATION_MODE || 'off', requestedLanguage = '') {
  if (!result || typeof result !== 'object' || !result.reply) return result;
  if (!presentationEnabled() || !aiAllowed({ presentationOnly: true })) return result;
  const effectiveMode = String(process.env.AI_MODE || '').trim().toLowerCase() === 'shadow' ? 'shadow' : (String(mode).toLowerCase() === 'shadow' ? 'shadow' : 'safe');
  const resultMode = String(result.mode || '').trim().toLowerCase();
  if (ALWAYS_FALLBACK_MODES.has(resultMode)) return result;
  // Protected factual/interactive workflows remain deterministic.
  // AI presentation is intentionally limited to informational prose.
  if (PROTECTED_MODES.has(resultMode)) return result;

  const source = (result.scheme && typeof result.scheme === 'object')
    ? { ...result.scheme }
    : (result.data && typeof result.data === 'object' ? { ...result.data } : { ...result });
  source.__verifiedReply = String(result.reply || '').trim();
  source.__userLanguage = resolveLanguage(question, result, requestedLanguage);

  if (effectiveMode === 'shadow') {
    void formatVerifiedResponse(question, source)
      .catch(err => console.warn('[AIPresentationBridge] shadow provider failed:', err.message));
    return { ...result, aiShadow: { provider: getStatus().provider, available: true, started: true } };
  }

  try {
    const formatted = await formatVerifiedResponse(question, source);
    if (!formatted || !formatted.trim()) return { ...result, aiFallback: true };
    return {
      ...result,
      reply: formatted.trim(),
      verifiedReply: String(result.reply || '').trim(),
      formattedByAI: true,
      aiProvider: getStatus().provider,
      aiPresentationSummary: formatted.trim()
    };
  } catch (err) {
    console.warn('[AIPresentationBridge] provider failed; deterministic answer preserved:', err.message);
    return { ...result, aiFallback: true };
  }
}

module.exports = { maybeFormatResponse, ALWAYS_FALLBACK_MODES, PROTECTED_MODES, PRESENTATION_ELIGIBLE_MODES };
