const fs = require('fs');
const path = require('path');

test('local GGUF gets a realistic first-token watchdog without changing remote defaults', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  const manager = fs.readFileSync(path.join(__dirname, '..', 'services', 'aiProviderManager.js'), 'utf8');

  expect(api).toContain('providerStatus.policy.localFirstTokenTimeoutMs');
  expect(api).toContain('providerStatus.policy.remoteFirstTokenTimeoutMs');
  expect(api).toContain("providerStatus.provider === 'local_gguf'");

  expect(manager).toContain('AI_LOCAL_FIRST_TOKEN_TIMEOUT_MS');
  expect(manager).toContain('AI_REMOTE_FIRST_TOKEN_TIMEOUT_MS');
  expect(manager).toContain('localFirstTokenTimeoutMs');
  expect(manager).toContain('remoteFirstTokenTimeoutMs');
});
