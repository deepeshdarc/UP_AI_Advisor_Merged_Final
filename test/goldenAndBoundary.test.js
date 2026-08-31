const { mainHandler } = require('../services/mainHandler');
const { handleCalculation } = require('../services/calculator');
const { getSchemeData } = require('../services/schemeData');
const golden = require('../tests/golden_test_cases.json');
const boundary = require('../tests/boundary_calculation_cases.json');

function esc(s) { return String(s ?? ''); }
function numbers(text) {
  return (esc(text).match(/\b\d+(?:,\d{2,3})*(?:\.\d+)?\b/g) || []).map(x => Number(x.replace(/,/g, '')));
}
function hasNumber(text, n) { return numbers(text).some(x => Math.abs(x - n) < 0.011); }
function modeMatches(actual, expected) { return String(expected).split('|').includes(String(actual)); }
function tokenMatches(reply, token) {
  const alts = String(token).split('|');
  return alts.some(x => reply.toLowerCase().includes(x.toLowerCase()));
}

describe('Golden 50 — final user-behavior gate', () => {
  jest.setTimeout(120000);
  test.each(golden)('$id — $q', async (tc) => {
    const r = await mainHandler(tc.q, 'hi', {});
    expect(r).toBeTruthy();
    expect(r.reply).toBeTruthy();
    expect(modeMatches(r.mode, tc.mode)).toBe(true);
    if (tc.scheme) expect(r.scheme?.id).toBe(tc.scheme);
    for (const token of (tc.contains || [])) expect(tokenMatches(r.reply, token)).toBe(true);
  });
});

describe('Boundary 30 — canonical calculation edge gate', () => {
  jest.setTimeout(120000);
  let allSchemes;
  beforeAll(async () => { allSchemes = await getSchemeData(); });
  test.each(boundary)('$id — $q', (tc) => {
    const scheme = allSchemes.find(s => String(s.id) === tc.scheme);
    expect(scheme).toBeTruthy();
    const result = handleCalculation({
      originalQuestion: tc.q,
      intent: 'calculation',
      entities: tc.contextEntities || {},
      keywords: tc.q.split(/\s+/)
    }, 'hi', { activeScheme: scheme, allSchemes, sessionId: `boundary-${tc.id}` });
    expect(result).toBeTruthy();
    expect(result.reply).toBeTruthy();
    for (const n of tc.expected) expect(hasNumber(result.reply, n)).toBe(true);
  });
});
