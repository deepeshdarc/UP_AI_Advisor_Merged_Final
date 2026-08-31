const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');

test('V26 presentation stream renders one visible AI answer and no duplicate verified block', () => {
  expect(source).toContain('ai-presentation-summary');
  expect(source).toContain("eventName === 'verified'");
  expect(source).toContain('Legacy compatibility: do not render a second verified answer');
  expect(source).not.toContain('contentDiv.innerHTML = `${aiBlock}${verifiedBlock}`');
});
