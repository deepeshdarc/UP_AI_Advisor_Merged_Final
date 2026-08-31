const { mainHandler } = require('../services/mainHandler');

describe('MICE participant numeric parsing', () => {
  test.each([99, 100, 101, 250])('parses %i participants as the participant input', async (participants) => {
    const r = await mainHandler(`MICE scheme me ${participants} participants`, 'hi', {});
    expect(r.mode).toBe('calculation');
    expect(r.scheme?.id).toBe('MKT-007');
    expect(String(r.reply || '')).toContain(String(participants));
  });
});
