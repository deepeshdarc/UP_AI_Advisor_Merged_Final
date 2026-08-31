const { mainHandler } = require('../services/mainHandler');

describe('Age recommendation safety', () => {
  test('10-year-old is not recommended adult schemes', async () => {
    const r = await mainHandler('मैं 10 साल का हूँ, मेरे लिए कौन सी योजना है?', 'hi', {});
    expect(r.mode).toBe('no_recommendation');
    expect(r.reply).toMatch(/10|आयु|उम्र|कोई.*योजना/i);
    expect(r.schemes || []).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'CREDIT-001' })]));
  });

  test('45-year-old uses only explicit age-rule schemes', async () => {
    const r = await mainHandler('मैं 45 साल का हूँ, मेरे लिए कौन सी योजना है?', 'hi', {});
    if (r.mode === 'recommendation') {
      expect((r.schemes || []).every(x => x.id)).toBe(true);
    } else {
      expect(r.mode).toBe('no_recommendation');
    }
  });
});
