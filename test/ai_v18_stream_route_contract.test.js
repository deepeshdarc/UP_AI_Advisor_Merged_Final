const fs = require('fs');
const path = require('path');

test('V18 explicit presentation stream contract', () => {
  const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');
  expect(route).toContain("x-odop-ai-stream");
  expect(route).toContain("explicitPresentationStream");
  expect(client).toContain("X-ODOP-AI-STREAM");
});
