const { mainHandler } = require('../services/mainHandler');
const { getSchemeData } = require('../services/schemeData');

jest.setTimeout(20000);

describe('AI V54 V28 ODOP vs MDA multi-side comparison regression', () => {
  let all;
  beforeAll(async () => { all = await getSchemeData(); });

  function makeContext() {
    return {
      context: { userProfile: {} },
      allSchemes: all,
      schemes: all.filter(r => r.record_type !== 'Service'),
      services: all.filter(r => r.record_type === 'Service')
    };
  }

  async function start() {
    const context = makeContext();
    const first = await mainHandler('ODOP vs MDA', 'en', context);
    context.context = { ...context.context, ...first.updatedContext };
    return { context, first };
  }

  test('shows independent candidate groups and preserves multi-side pending state', async () => {
    const { first } = await start();
    expect(first.comparisonMultiAmbiguity).toBe(true);
    expect(first.comparisonGroups.map(g => g.key)).toEqual(['odop', 'mda']);
    expect(first.updatedContext.pendingClarification.kind).toBe('comparison_multi_selection');
    expect(first.updatedContext.pendingClarification.groups).toHaveLength(2);
  });

  test.each(['1,1', '1,2', '2,1', '2,2', '3,1', '4,1', '4,2'])('resolves valid distinct selection %s', async pair => {
    const { context } = await start();
    const result = await mainHandler(pair, 'en', context);
    expect(result.mode).toBe('comparison');
    expect(result.component).toBe('ComparisonTable');
    expect(result.schemeA?.id).toBeTruthy();
    expect(result.schemeB?.id).toBeTruthy();
    expect(result.schemeA.id).not.toBe(result.schemeB.id);
  });

  test('rejects same-record cross-family selection without losing picker state', async () => {
    const { context, first } = await start();
    const result = await mainHandler('3,2', 'en', context);
    expect(result.mode).toBe('clarification_needed');
    expect(result.comparisonMultiAmbiguity).toBe(true);
    expect(result.reply).toMatch(/two different schemes/i);
    expect(result.updatedContext.pendingClarification.kind).toBe('comparison_multi_selection');
    expect(result.comparisonGroups).toEqual(first.comparisonGroups);
  });
});
