const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

// Important: do not initialize schemes/services/allSchemes as [] here.
// mainHandler uses a missing value to trigger canonical registry loading.
function makeSession() {
  return {
    sessionId: `language-context-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    context: {}
  };
}

test('language request preserves pending handloom clarification', async () => {
  const ctx = makeSession();

  const first = await mainHandler('handloom me subsidy kitni', 'hi', ctx);
  assert.strictEqual(first.intent, 'AMBIGUOUS_SCHEME_MATCH');
  assert.ok(
    first.updatedContext?.pendingClarification?.candidates?.length >= 2,
    'Pending clarification candidates should be persisted in updatedContext.'
  );

  // Mirror the runtime session merge used by the application/tests.
  ctx.context = { ...(ctx.context || {}), ...(first.updatedContext || {}) };

  const lang = await mainHandler('hindi me samjhaiye pls', 'hi', ctx);

  assert.strictEqual(lang.mode, 'clarification_needed');
  assert.strictEqual(lang.updatedContext?.preferredLanguage, 'hi');
  assert.ok(
    Array.isArray(lang.candidates) && lang.candidates.length >= 2,
    'The original pending clarification candidate list must survive a language-only follow-up.'
  );
  assert.match(lang.reply, /कृपया|ज़रूर/);

  const firstIds = first.updatedContext.pendingClarification.candidates
    .map(x => String(x.id || x.scheme_id))
    .filter(Boolean);
  const langIds = lang.candidates
    .map(x => String(x.id || x.scheme_id))
    .filter(Boolean);

  assert.deepStrictEqual(
    langIds,
    firstIds,
    'Language-only clarification must preserve the exact candidate ordering.'
  );
});

test('language request preserves active scheme and switches preference to Hindi', async () => {
  const ctx = makeSession();

  const first = await mainHandler('PMEGP योजना की जानकारी दें', 'hi', ctx);
  assert.ok(first.updatedContext?.activeEntity?.id, 'PMEGP should become the active scheme.');
  ctx.context = { ...(ctx.context || {}), ...(first.updatedContext || {}) };

  const lang = await mainHandler('hindi me bataiye', 'hi', ctx);

  assert.ok(lang.scheme || lang.data || lang.reply);
  assert.strictEqual(lang.updatedContext?.preferredLanguage, 'hi');
  assert.strictEqual(
    String(lang.updatedContext?.activeEntity?.id),
    String(first.updatedContext.activeEntity.id),
    'Language preference change must not switch the active scheme.'
  );
});
