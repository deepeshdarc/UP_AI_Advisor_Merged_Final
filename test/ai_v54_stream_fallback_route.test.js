const http = require('http');

describe('AI V54 stream grounding fallback route', () => {
  let server;
  let baseUrl;

  beforeAll(async () => {
    jest.resetModules();

    process.env.AI_MODE = 'presentation';
    process.env.AI_PRESENTATION_MODE = 'presentation';
    process.env.AI_ENABLED = 'true';
    process.env.AI_PRESENTATION_ONLY = 'true';

    jest.doMock('../services/mainHandler', () => ({
      mainHandler: jest.fn(async () => ({
        success: true,
        reply: 'PMEGP एक verified government scheme है। अधिकतम सीमा: Manufacturing ₹50 लाख; Service ₹20 लाख।',
        mode: 'answer',
        scheme: {
          id: 'CREDIT-004',
          name: "Prime Minister's Employment Generation Programme (PMEGP)",
          description: 'Central scheme for new micro enterprises.',
          max_limit: 'Manufacturing: ₹50 lakh / Service: ₹20 lakh',
          government_level: 'Central',
          implementing_agency: 'KVIC'
        }
      }))
    }));

    jest.doMock('../services/questionUnderstanding', () => ({
      understandQuestion: jest.fn(async () => null)
    }));

    jest.doMock('../services/aiPresentationBridge', () => ({
      ALWAYS_FALLBACK_MODES: new Set(),
      PROTECTED_MODES: new Set(),
      maybeFormatResponse: jest.fn(async (_q, result) => result)
    }));

    jest.doMock('../services/aiGate', () => ({
      aiAllowed: jest.fn(() => true)
    }));

    jest.doMock('../services/aiProviderManager', () => ({
      getStatus: jest.fn(() => ({
        provider: 'ollama',
        presentationMaxTokens: 1800,
        presentationTimeoutMs: 60000,
        streamFirstTokenTimeoutMs: 45000,
        streamStallTimeoutMs: 10000,
        policy: {
          localFirstTokenTimeoutMs: 45000,
          remoteFirstTokenTimeoutMs: 10000,
          ollamaPresentationNumCtx: 256
        },
        providers: { ollama: { model: 'test-model' } }
      })),
      streamVerifiedResponse: jest.fn(async () => ({
        provider: 'ollama',
        model: 'test-model',
        started: Date.now(),
        iterator: (async function* () {
          // Deliberately invalid AI output: introduces an unsupported acronym expansion.
          yield 'PMEGP (People Making Economic Growth Programme) is a government scheme.';
          yield ' This text must never be released to the browser.';
        })()
      })),
      validatePresentationText: jest.fn(() => ({
        ok: false,
        reason: 'unsupported_acronym_expansion:PMEGP'
      })),
      validatePresentationLanguage: jest.fn(() => ({ ok: true, reason: 'ok' }))
    }));

    jest.doMock('../services/session', () => ({
      initializeSession: jest.fn(session => session || { context: {} })
    }));

    jest.doMock('../services/searchConfig', () => ({
      getSearchConfig: jest.fn(() => ({
        clarificationCandidateLimit: 8
      }))
    }));

    jest.doMock('../services/feedbackHandler', () => ({
      logFeedback: jest.fn(async () => {})
    }));

    jest.doMock('../services/analytics', () => ({
      logQuery: jest.fn(async () => {})
    }));

    jest.doMock('../services/localLlamaService', () => ({
      getLocalAIStatus: jest.fn(() => ({ loaded: true })),
    }));

    jest.doMock('../utils/helpers', () => ({
      detectLanguage: jest.fn(() => 'en')
    }));

    const express = require('express');
    const createApiRouter = require('../routes/api');
    const { mainHandler } = require('../services/mainHandler');

    const router = createApiRouter(async () => [
      { id: 'CREDIT-004', name: "Prime Minister's Employment Generation Programme (PMEGP)" }
    ]);

    const app = express();
    app.use(express.json());
    app.locals.storage = {
      async getItem() { return { context: {} }; },
      async setItem() {}
    };
    app.use(router);

    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    expect(mainHandler).toHaveBeenCalledTimes(0);
  });

  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    jest.resetModules();
    jest.dontMock('../services/mainHandler');
    jest.dontMock('../services/questionUnderstanding');
    jest.dontMock('../services/aiPresentationBridge');
    jest.dontMock('../services/aiGate');
    jest.dontMock('../services/aiProviderManager');
    jest.dontMock('../services/session');
    jest.dontMock('../services/searchConfig');
    jest.dontMock('../services/feedbackHandler');
    jest.dontMock('../services/analytics');
    jest.dontMock('../services/localLlamaService');
    jest.dontMock('../utils/helpers');
  });

  test('invalid AI presentation is reset and replaced by deterministic fallback', async () => {
    const response = await fetch(`${baseUrl}/api/ask`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        'x-odop-ai-stream': 'presentation'
      },
      body: JSON.stringify({
        question: 'PMEGP kya hai',
        sessionId: 'fallback-route-test'
      })
    });

    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('event: meta');
    expect(body).toContain('event: reset');
    expect(body).toContain('"reason":"ai_presentation_fallback"');
    expect(body).toContain('event: fallback');
    expect(body).toContain('PMEGP एक verified government scheme है');
    expect(body).not.toContain('People Making Economic Growth Programme');
    expect(body).not.toContain('event: token');

    const { streamVerifiedResponse } = require('../services/aiProviderManager');
    expect(streamVerifiedResponse).toHaveBeenCalledTimes(1);
  });
});
