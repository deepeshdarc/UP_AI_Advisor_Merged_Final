const fs = require('fs');
const path = require('path');

describe('AI V25 early verified presentation contract (legacy compatibility)', () => {
  test('presentation route keeps verified fallback capability while using single-visible-answer architecture', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
    expect(src).toContain("writeEvent('fallback'");
    expect(src).toContain("const finalResult = streamEligible");
    expect(src).not.toContain("writeEvent('verified', { reply: verifiedReplyEarly");
  });

  test('frontend keeps one visible AI answer and does not render a second verified block', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');
    expect(src).toContain('ai-presentation-summary');
    expect(src).toContain("eventName === 'token'");
    expect(src).toContain("eventName === 'fallback'");
    expect(src).toContain("eventName === 'verified'");
    expect(src).toContain('do not render a second verified answer');
  });
});
