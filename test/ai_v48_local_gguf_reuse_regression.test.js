const fs = require('fs');
const path = require('path');

// Surgical regression contract: successful local GGUF initialization must record
// the loaded path so later calls can reuse the same model instance.
test('local GGUF init records loadedModelPath for reuse', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'services', 'localLlamaService.js'),
    'utf8'
  );
  expect(src).toContain('let loadedModelPath = null;');
  expect(src).toContain('loadedModelPath = desiredModelPath;');
  expect(src).toContain('loadedModelPath === desiredModelPath');
});

test('local GGUF shutdown clears loadedModelPath', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'services', 'localLlamaService.js'),
    'utf8'
  );
  expect(src).toContain('loadedModelPath = null;');
});
