const { getStartupSummary } = require('../services/schemeData');

describe('getStartupSummary', () => {
  it('returns a non-negative scheme count for startup logging', async () => {
    const summary = await getStartupSummary();
    expect(summary).toHaveProperty('schemeCount');
    expect(typeof summary.schemeCount).toBe('number');
    expect(summary.schemeCount).toBeGreaterThanOrEqual(0);
  });
});
