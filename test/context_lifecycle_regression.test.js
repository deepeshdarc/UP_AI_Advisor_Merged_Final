const { mainHandler } = require('../services/mainHandler');

function applyContext(ctx, result) {
  ctx.context = { ...(ctx.context || {}), ...(result?.updatedContext || {}) };
}

describe('context lifecycle regression', () => {
  test('new ambiguous handloom subject supersedes stale MSE-CDP calculation context', async () => {
    const ctx = { context: { userProfile: {}, activeEntity: null } };

    const first = await mainHandler('MSE-CDP me 10 crore CFC general project.', 'hi', ctx);
    expect(first.mode).toBe('calculation');
    expect(first.scheme?.id).toBe('INFRA-004');
    applyContext(ctx, first);

    const second = await mainHandler('handloom me subsidy kitni', 'hi', ctx);
    expect(second.mode).toBe('clarification_needed');
    expect(Array.isArray(second.candidates)).toBe(true);
    expect(second.candidates.length).toBeGreaterThan(1);
    expect(second.candidates.some(c => String(c.id) === 'TECH-004')).toBe(true);
    expect(second.scheme?.id).toBeUndefined();

    // The old calculator/entity must not survive a new ambiguous subject.
    expect(second.updatedContext?.activeEntity).toBeNull();
    expect(second.updatedContext?.calculationInputs).toBeNull();

    applyContext(ctx, second);
    expect(ctx.context.activeEntity).toBeNull();
    expect(ctx.context.calculationInputs).toBeNull();
    expect(ctx.context.pendingClarification?.kind).toBe('entity_selection');
  });

  test('true follow-up still inherits the active scheme', async () => {
    const ctx = { context: { userProfile: {}, activeEntity: null } };

    const first = await mainHandler(
      'PMEGP me 20 lakh project urban general manufacturing',
      'hi',
      ctx
    );
    expect(first.scheme?.id).toBe('CREDIT-004');
    applyContext(ctx, first);

    const followUp = await mainHandler('subsidy kitni', 'hi', ctx);
    expect(followUp.mode).toBe('calculation');
    expect(followUp.scheme?.id).toBe('CREDIT-004');
  });
});
