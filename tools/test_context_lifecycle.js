const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

function applyContext(ctx, result) {
    ctx.context = { ...(ctx.context || {}), ...(result?.updatedContext || {}) };
}

async function main() {
    const ctx = { context: { userProfile: {}, activeEntity: null } };
    const first = await mainHandler('MSE-CDP me 10 crore CFC general project.', 'hi', ctx);
    assert.strictEqual(first?.mode, 'calculation');
    assert.strictEqual(first?.scheme?.id, 'INFRA-004');
    applyContext(ctx, first);

    const switched = await mainHandler('handloom me subsidy kitni', 'hi', ctx);
    assert.strictEqual(switched?.mode, 'clarification_needed');
    assert.ok(Array.isArray(switched?.candidates) && switched.candidates.length > 1);
    assert.ok(switched.candidates.some(c => String(c.id) === 'TECH-004'));
    assert.strictEqual(switched?.scheme?.id, undefined);
    assert.strictEqual(switched?.updatedContext?.activeEntity, null);
    assert.strictEqual(switched?.updatedContext?.calculationInputs, null);
    applyContext(ctx, switched);
    assert.strictEqual(ctx.context.activeEntity, null);
    assert.strictEqual(ctx.context.calculationInputs, null);
    assert.strictEqual(ctx.context.pendingClarification?.kind, 'entity_selection');

    const followCtx = { context: { userProfile: {}, activeEntity: null } };
    const pmegp = await mainHandler('PMEGP me 20 lakh project urban general manufacturing', 'hi', followCtx);
    assert.strictEqual(pmegp?.scheme?.id, 'CREDIT-004');
    applyContext(followCtx, pmegp);
    const follow = await mainHandler('subsidy kitni', 'hi', followCtx);
    assert.strictEqual(follow?.mode, 'calculation');
    assert.strictEqual(follow?.scheme?.id, 'CREDIT-004');

    console.log('PASS | old MSE-CDP calculation context is cleared on new ambiguous handloom subject');
    console.log('PASS | handloom remains clarification-first with multiple registry candidates');
    console.log('PASS | true generic subsidy follow-up still inherits PMEGP');
    console.log('SUMMARY | context lifecycle regression 3/3 PASS');
}

main().catch(err => {
    console.error('FAIL | context lifecycle regression');
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
});
