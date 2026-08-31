// Central AI master switch. The ONLY user-facing AI on/off control is AI_ENABLED in .env.
function aiEnabled() {
  return String(process.env.AI_ENABLED || 'false').trim().toLowerCase() === 'true';
}

function selectedProvider() {
  if (!aiEnabled()) return 'none';
  return String(process.env.AI_PROVIDER || 'none').trim().toLowerCase();
}

function aiAllowed(options = {}) {
  if (!aiEnabled()) return false;
  if (options.presentationOnly) {
    const mode = String(process.env.AI_MODE || '').trim().toLowerCase();
    const presentationMode = String(process.env.AI_PRESENTATION_MODE || 'off').trim().toLowerCase();
    if (mode !== 'presentation' && presentationMode === 'off') return false;
  }
  if (options.understandingOnly && String(process.env.QUESTION_UNDERSTANDING_AI || 'true').toLowerCase() === 'false') return false;
  return true;
}

module.exports = { aiEnabled, selectedProvider, aiAllowed };
