const { mainHandler } = require('../services/mainHandler');

describe('Priority corrections: context, MSME, and textile safety', () => {
  test('generic PMEGP subsidy follow-up stays on active PMEGP calculation', async () => {
    const ctx = { context: {} };
    let r = await mainHandler('PMEGP me 10 lakh project', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(r.updatedContext || {}) };
    r = await mainHandler('urban general manufacturing', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(r.updatedContext || {}) };
    r = await mainHandler('PMEGP me subsidy kitni?', 'hi', ctx);
    expect(r.scheme?.id).toBe('CREDIT-004');
    expect(r.mode).toBe('calculation');
    expect(r.reply).toMatch(/1\.5/);
  });

  test('MSME turnover then investment stays in classification service', async () => {
    const ctx = { context: {} };
    let r = await mainHandler('100 crore turnover hai', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(r.updatedContext || {}) };
    expect(r.mode).toBe('msme_classification');
    expect(r.reply).toMatch(/निवेश/);
    r = await mainHandler('30 crore investment hai', 'hi', ctx);
    expect(r.mode).toBe('msme_classification');
    expect(r.reply).toMatch(/Medium Enterprise|मध्यम/);
  });

  test('textile policy does not calculate subsidy from total investment alone', async () => {
    const r = await mainHandler('Textile Policy me 8 lakh investment par subsidy?', 'hi', {});
    expect(r.scheme?.id).toBe('TECH-003');
    expect(r.mode).toBe('clarification_needed');
    expect(r.missingInputs).toEqual(expect.arrayContaining(['plant_machinery_investment', 'employment']));
  });

  test('textile interest subsidy requires actual interest paid, not loan principal', async () => {
    const r = await mainHandler('Textile Policy me 8 lakh plant machinery, 60 employment, Purvanchal, loan 6 lakh', 'hi', {});
    expect(r.scheme?.id).toBe('TECH-003');
    expect(r.mode).toBe('clarification_needed');
    expect(r.missingInputs).toContain('annual_interest_paid');
  });

  test('advisor bundle is not hijacked by textile calculator', async () => {
    const r = await mainHandler('Varanasi + textile + 8 lakh + new business. Mere liye best schemes, subsidy, documents aur kahan apply karna hai?', 'hi', {});
    expect(r.mode).toBe('recommendation');
    expect(r.reply).not.toMatch(/₹33\.6|4\.8 Lakh\/year|वार्षिक ब्याज प्रतिपूर्ति/);
  });
});
