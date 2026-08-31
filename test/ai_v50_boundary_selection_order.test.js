const fs = require('fs');
const path = require('path');

test('pending numeric selection is resolved before the generic external boundary', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'mainHandler.js'), 'utf8');
  const externalPos = src.indexOf('// Fail closed for clearly external/general-knowledge requests BEFORE any');
  const comparisonSelectionPos = src.indexOf("pendingSelection?.kind === 'comparison_multi_selection'");
  expect(externalPos).toBeGreaterThan(-1);
  expect(comparisonSelectionPos).toBeGreaterThan(-1);
  expect(comparisonSelectionPos).toBeLessThan(externalPos);
});
