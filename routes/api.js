// routes/api.js
const express = require("express");
const { mainHandler } = require('../services/mainHandler');
const { understandQuestion } = require('../services/questionUnderstanding');
const { maybeFormatResponse, ALWAYS_FALLBACK_MODES, PROTECTED_MODES } = require('../services/aiPresentationBridge');
const { aiAllowed } = require('../services/aiGate');
const { streamVerifiedResponse, getStatus, validatePresentationText, validatePresentationLanguage } = require('../services/aiProviderManager');
const { initializeSession } = require('../services/session');
const { getSearchConfig } = require('../services/searchConfig');
const { logFeedback } = require('../services/feedbackHandler');
const { logQuery } = require('../services/analytics');
const helpers = require("../utils/helpers");
const { getLocalAIStatus } = require('../services/localLlamaService');
const { interpret: universalInterpret } = require('../services/universalSemanticInterpreter');
const { parseApplicantProfile, recommendSchemes, buildReadiness, evidenceForRecord, buildActionPlan, handleAdvisorToolkitQuery } = require('../services/advisorToolkit');


function createApiRouter(getSchemeData) {
    const sendInternalServerError = (res, err, context = 'Internal server error') => {
        console.error(`❌ ${context}:`, err);
        return res.status(500).json({
            success: false,
            error: 'Internal server error. Please try again later.'
        });
    };

    const router = express.Router();

    // ================================================================
    // 🧪 AI UNDERSTANDING DIAGNOSTIC (read-only)
    // Does not touch golden business logic or session state.
    // ================================================================
    router.post("/api/understand", async (req, res) => {
        try {
            const question = String(req.body?.question || '').trim();
            if (!question) return res.status(400).json({ success: false, error: 'Question is required.' });
            const allSchemes = await getSchemeData();
            const sessionContext = {};
            const understanding = await understandQuestion(question, allSchemes, sessionContext, {
                useAI: String(process.env.QUESTION_UNDERSTANDING_AI || 'true').toLowerCase() !== 'false'
            });
            return res.json({ success: true, question, understanding });
        } catch (error) {
            return sendInternalServerError(res, error);
        }
    });

    // ================================================================
    // 🧭 APPLICANT COPILOT TOOLKIT (deterministic, source-grounded)
    // ================================================================
    router.post('/api/advisor/profile', async (req, res) => {
        try {
            const profile = parseApplicantProfile(String(req.body?.question || ''), req.body?.existingProfile || {});
            return res.json({ success: true, profile, source: 'user-provided-signals' });
        } catch (error) { return sendInternalServerError(res, error, 'Advisor profile failed'); }
    });

    router.post('/api/advisor/recommend', async (req, res) => {
        try {
            const records = await getSchemeData();
            const schemes = records.filter(r => r && r.record_type !== 'Service' && !r._isService);
            const result = recommendSchemes(String(req.body?.question || ''), schemes, req.body?.profile || {}, 6);
            return res.json({ success: true, ...result });
        } catch (error) { return sendInternalServerError(res, error, 'Advisor recommendation failed'); }
    });

    router.post('/api/advisor/readiness', async (req, res) => {
        try {
            const records = await getSchemeData();
            const id = String(req.body?.schemeId || req.body?.id || '');
            const record = records.find(r => String(r.id || r.scheme_id || '') === id);
            if (!record) return res.status(404).json({ success: false, error: 'Scheme not found.' });
            const profile = parseApplicantProfile(String(req.body?.question || ''), req.body?.profile || {});
            return res.json({ success: true, scheme: { id: record.id, name: record.name, name_hi: record.name_hi }, ...buildReadiness(record, profile) });
        } catch (error) { return sendInternalServerError(res, error, 'Advisor readiness failed'); }
    });

    router.get('/api/advisor/evidence/:id', async (req, res) => {
        try {
            const records = await getSchemeData();
            const id = String(req.params.id || '');
            const record = records.find(r => String(r.id || r.scheme_id || '') === id);
            if (!record) return res.status(404).json({ success: false, error: 'Scheme or service not found.' });
            return res.json({ success: true, ...evidenceForRecord(record) });
        } catch (error) { return sendInternalServerError(res, error, 'Evidence lookup failed'); }
    });

    router.post('/api/advisor/action-plan', async (req, res) => {
        try {
            const records = await getSchemeData();
            const schemes = records.filter(r => r && r.record_type !== 'Service' && !r._isService);
            const services = records.filter(r => r && (r.record_type === 'Service' || r._isService));
            const result = buildActionPlan(String(req.body?.question || ''), schemes, services, req.body?.profile || {});
            return res.json({ success: true, ...result });
        } catch (error) { return sendInternalServerError(res, error, 'Action plan failed'); }
    });

    router.get('/api/advisor/health', async (req, res) => {
        try {
            const records = await getSchemeData();
            const schemes = records.filter(r => r && r.record_type !== 'Service' && !r._isService);
            const services = records.filter(r => r && (r.record_type === 'Service' || r._isService));
            const sourceLinked = schemes.filter(r => r.source_url || r.official_portal || r.application_portal).length;
            const HindiFilled = schemes.filter(r => r.name_hi && r.description_hi && r.benefits_hi && r.eligibility_hi).length;
            const structuredDocs = schemes.filter(r => Array.isArray(r.required_documents) && r.required_documents.length).length;
            const structuredProcess = schemes.filter(r => Array.isArray(r.application_process) && r.application_process.length).length;
            return res.json({ success: true, counts:{schemes:schemes.length,services:services.length,source_linked:sourceLinked,hindi_core_fields:HindiFilled,structured_documents:structuredDocs,structured_process:structuredProcess},generated_at:new Date().toISOString() });
        } catch (error) { return sendInternalServerError(res, error, 'Advisor health failed'); }
    });

    // ================================================================
    // 🧠 LOCAL LLAMA STATUS (read-only diagnostic)
    // ================================================================
    router.get("/api/llama-status", async (req, res) => {
        try {
            return res.json({ success: true, provider: 'llama32', status: getLocalAIStatus() });
        } catch (error) {
            return sendInternalServerError(res, error);
        }
    });

    // ================================================================
    // 🧠 MAIN QUERY HANDLER
    // ================================================================
    async function unifiedQueryHandler(req, res) {
        try {
            const storage = req.app.locals.storage;
            const { question: originalQuestion, sessionId = "default" } = req.body;

            if (!originalQuestion || !String(originalQuestion).trim()) {
                return res.status(400).json({ success: false, error: "Question is required." });
            }

            const storageKey = `session_${sessionId || 'default'}`;
            let session = await storage.getItem(storageKey);
            session = initializeSession(session); // Ensures session has the new, correct structure

            const detectedLang = helpers.detectLanguage(originalQuestion);
            // Current-message language is authoritative. Only carry the stored
            // preference through numeric/comma selections that contain no
            // linguistic evidence (e.g. `1,2`).
            const selectionOnly = /^\s*[\d\s,.-]+\s*$/.test(String(originalQuestion || ''));
            const lang = selectionOnly
                ? (session.context?.preferredLanguage || detectedLang)
                : detectedLang;
            const allSchemes = await getSchemeData();

            // Explicit Advisor Toolkit commands are handled by a deterministic
            // action layer before the general conversational router. This keeps
            // profile/readiness/evidence outputs stable and auditable.
            const toolkitResult = handleAdvisorToolkitQuery(
                String(originalQuestion),
                allSchemes,
                allSchemes.filter(r => r && (r.record_type === 'Service' || r._isService)),
                session,
                lang
            );
            if (toolkitResult) {
                if (toolkitResult.updatedContext) {
                    session.context = { ...(session.context || {}), ...toolkitResult.updatedContext, userProfile: { ...(session.context?.userProfile || {}), ...(toolkitResult.updatedContext.userProfile || {}) } };
                    await storage.setItem(storageKey, session);
                }
                return res.json({ success:true, ...toolkitResult });
            }

            // For backward compatibility, find the activeScheme object mainHandler expects
            const activeEntityId = session.context?.activeEntity?.id || null;
            const activeScheme = activeEntityId
                ? allSchemes.find(s => s.id === activeEntityId)
                : null;

            // Build context for mainHandler, maintaining the expected structure
            const aiMode = String(process.env.AI_UNDERSTANDING_MODE || 'off').toLowerCase();
            const presentationOnlyMode = String(process.env.AI_MODE || '').trim().toLowerCase() === 'presentation';
            let questionUnderstanding = null;
            if (aiMode !== 'off' && !presentationOnlyMode) {
                questionUnderstanding = await understandQuestion(
                    String(originalQuestion),
                    allSchemes,
                    session.context || {},
                    { useAI: String(process.env.QUESTION_UNDERSTANDING_AI || 'true').toLowerCase() !== 'false' }
                );
                if (questionUnderstanding) {
                    session.context = { ...(session.context || {}), questionUnderstanding };
                }
            }

            const context = {
                ...session,
                sessionId,
                allSchemes,
                activeScheme
            };

            // Call the single, unified golden mainHandler.
            const deterministicResult = await mainHandler(originalQuestion, lang, context);
            const wantsEventStream = String(req.headers.accept || '').toLowerCase().includes('text/event-stream');
            const explicitPresentationStream = String(req.headers['x-odop-ai-stream'] || '').trim().toLowerCase() === 'presentation';
            const presentationMode = String(process.env.AI_MODE || '').trim().toLowerCase();
            const rawPresentationSource = deterministicResult?.scheme || deterministicResult?.data || deterministicResult;
            const sourceDataForStream = rawPresentationSource && typeof rawPresentationSource === 'object'
                ? { ...rawPresentationSource, __verifiedReply: String(deterministicResult?.reply || '').trim(), __userLanguage: lang }
                : rawPresentationSource;
            const resultModeForStream = String(deterministicResult?.mode || '').trim().toLowerCase();
            const hasInteractiveComponent = deterministicResult?.component === 'SchemeCardList' || deterministicResult?.component === 'ComparisonTable';
            // Streaming is reserved for plain-text presentation results so the
            // existing structured UI remains exactly as before for calculations,
            // comparisons and candidate-selection screens. Those responses still
            // get the same AI beautification through maybeFormatResponse below.
            const streamEligible = Boolean(
                (wantsEventStream || explicitPresentationStream) &&
                presentationMode === 'presentation' &&
                aiAllowed({ presentationOnly: true }) &&
                deterministicResult?.reply &&
                sourceDataForStream &&
                typeof sourceDataForStream === 'object' &&
                !ALWAYS_FALLBACK_MODES.has(resultModeForStream) &&
                !hasInteractiveComponent &&
                !PROTECTED_MODES.has(resultModeForStream)
            );
            console.log(`[AI Presentation] mode=${presentationMode} acceptStream=${wantsEventStream} explicitStream=${explicitPresentationStream} resultMode=${String(deterministicResult?.mode || '')} protected=${PROTECTED_MODES.has(resultModeForStream)} component=${deterministicResult?.component || ''} eligible=${streamEligible}`);

            const finalResult = streamEligible
                ? deterministicResult
                : await maybeFormatResponse(
                    String(originalQuestion),
                    deterministicResult,
                    process.env.AI_PRESENTATION_MODE || 'off',
                    lang
                );

            // --- Process and Respond ---
            if (finalResult) {
                // Update the new session context based on the handler's result
                if (finalResult.updatedContext) {
                    // Safely merge the userProfile object
                    if (finalResult.updatedContext.userProfile) {
                        session.context.userProfile = {
                            ...session.context.userProfile,
                            ...finalResult.updatedContext.userProfile
                        };
                    }
                    // Canonical context merge: preserve profile fields but allow other
                    // context state (including clarification memory) to be explicitly set or cleared.
                    const nextContext = { ...session.context, ...finalResult.updatedContext };
                    if (finalResult.updatedContext.userProfile) {
                        nextContext.userProfile = {
                            ...(session.context.userProfile || {}),
                            ...finalResult.updatedContext.userProfile
                        };
                    }
                    session.context = nextContext;
                }

                // Generic clarification checkpoint: keep the exact candidate set
                // shown to the user so a subsequent language/presentation request
                // can re-render the same verified choices without re-searching.
                if (String(finalResult?.mode || '').toLowerCase() === 'clarification_needed'
                    && Array.isArray(finalResult?.candidates)
                    && finalResult.candidates.length > 1) {
                    session.context.lastClarification = {
                        kind: finalResult.comparisonAmbiguity ? 'comparison_entity_selection' : 'entity_selection',
                        candidates: finalResult.candidates.slice(0, getSearchConfig().clarificationCandidateLimit).map(c => ({
                            id: c.id,
                            name: c.name,
                            type: c.type || 'scheme'
                        })),
                        createdFrom: String(originalQuestion || '').trim()
                    };
                }
                session.context.lastUserQuestion = String(originalQuestion || '').trim();

                // Save the entire, unified session object back to storage
                // Save the entire, unified session object back to storage
await storage.setItem(
    storageKey,
    session,
    {
        ttl: parseInt(
            process.env.SESSION_EXPIRY_MS || String(30 * 60 * 1000),
            10
        )
    }
);

// ---------------------------------------------------------------
// Analytics: log every successfully processed user query.
// Analytics failures must NEVER break the user response.
// ---------------------------------------------------------------
try {
    const loggedScheme =
        finalResult?.scheme ||
        finalResult?.activeEntity ||
        null;

    await logQuery({
        question: String(originalQuestion),
        intent:
            finalResult?.intent ||
            finalResult?.nlu?.intent ||
            finalResult?.mode ||
            null,
        mode: finalResult?.mode || null,
        entities: finalResult?.entities || {},
        schemeName:
            loggedScheme?.name ||
            finalResult?.scheme?.name ||
            null,
        schemeId:
            loggedScheme?.id ||
            finalResult?.scheme?.id ||
            null,
        sessionId: String(sessionId || "default")
    });
} catch (analyticsError) {
    // Analytics must be non-blocking and must never turn
    // a successful user query into HTTP 500.
    console.error(
        "Analytics logging failed:",
        analyticsError?.message || analyticsError
    );
}

if (streamEligible) {
                    const providerStatus = getStatus();
                    const abortController = new AbortController();
                    let clientDisconnected = false;
                    // IMPORTANT: req 'close' can fire when the incoming request body
                    // has finished, which is normal while the response is still streaming.
                    // Abort only when the RESPONSE connection actually closes.
                    const onResponseClose = () => {
                        if (!res.writableEnded) {
                            clientDisconnected = true;
                            abortController.abort();
                        }
                    };
                    res.on('close', onResponseClose);

                    res.status(200);
                    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
                    res.setHeader('Cache-Control', 'no-cache, no-transform');
                    res.setHeader('Connection', 'keep-alive');
                    res.setHeader('X-Accel-Buffering', 'no');
                    if (typeof res.flushHeaders === 'function') res.flushHeaders();

                    const writeEvent = (type, payload) => {
                        if (res.writableEnded) return false;
                        res.write(`event: ${type}\n`);
                        res.write(`data: ${JSON.stringify(payload)}\n\n`);
                        return true;
                    };

                    writeEvent('meta', {
                        mode: 'presentation',
                        provider: providerStatus.provider,
                        model: providerStatus.providers?.[providerStatus.provider]?.model || null
                    });

                    let streamed = '';
                    let released = '';
                    let pendingValidation = '';
                    let failed = false;
                    try {
                        // Local GGUF is a native model and can legitimately need longer to
                        // produce its first token than a remote API. Keep remote-provider
                        // watchdogs short, but give a preloaded local model a realistic
                        // first-token window so slow-but-valid generations are not discarded
                        // and replaced with the deterministic fallback.
                        const firstTokenTimeoutMs = providerStatus.streamFirstTokenTimeoutMs || (providerStatus.provider === 'local_gguf'
                            ? providerStatus.policy.localFirstTokenTimeoutMs
                            : providerStatus.policy.remoteFirstTokenTimeoutMs);
                        const stallTimeoutMs = providerStatus.streamStallTimeoutMs;
                        const stream = await streamVerifiedResponse(String(originalQuestion), sourceDataForStream, {
                            provider: providerStatus.provider,
                            signal: abortController.signal,
                            timeoutMs: providerStatus.presentationTimeoutMs,
                            maxTokens: providerStatus.presentationMaxTokens,
                            numCtx: providerStatus.policy.ollamaPresentationNumCtx,
                            temperature: Math.min(Number.isFinite(Number(providerStatus.temperature)) ? Number(providerStatus.temperature) : 0.2, 0.2)
                        });

                        let gotFirstToken = false;
                        let nextPromise = stream.iterator.next();
                        while (true) {
                            const timeoutMs = gotFirstToken ? stallTimeoutMs : firstTokenTimeoutMs;
                            let timerId;
                            const timer = new Promise((_, reject) => {
                                timerId = setTimeout(() => reject(new Error(`AI stream ${gotFirstToken ? 'stalled' : 'first-token timeout'} after ${timeoutMs}ms`)), timeoutMs);
                            });
                            let step;
                            try {
                                step = await Promise.race([nextPromise, timer]);
                            } catch (watchdogErr) {
                                abortController.abort();
                                throw watchdogErr;
                            } finally {
                                clearTimeout(timerId);
                            }
                            if (step.done) break;
                            const token = String(step.value || '');
                            if (token) {
                                gotFirstToken = true;
                                streamed += token;
                                pendingValidation += token;

                                // IMPORTANT: buffer provider output until the COMPLETE
                                // presentation passes grounding + language validation.
                                // Generation is still incremental underneath, but the browser
                                // never sees an unvalidated partial answer that may later be
                                // reset/replaced by the deterministic fallback.
                            }
                            nextPromise = stream.iterator.next();
                            if (abortController.signal.aborted || res.writableEnded) break;
                        }

                        if (!abortController.signal.aborted && streamed.trim()) {
                            const validation = validatePresentationText(streamed, sourceDataForStream);
                            if (!validation.ok) {
                                throw new Error(`AI presentation validation failed: ${validation.reason}`);
                            }
                            const languageValidation = validatePresentationLanguage(streamed, sourceDataForStream);
                            if (!languageValidation.ok) {
                                throw new Error(`AI presentation language validation failed: ${languageValidation.reason}`);
                            }
                            // Success path: emit only the COMPLETE validated AI answer.
                            // The browser types this single logical chunk, preserving the polished
                            // presentation effect without exposing truncated intermediate output.
                            writeEvent('token', { text: streamed });
                            released = streamed;
                            // The deterministic result remains authoritative input/evidence and is
                            // used only as fallback if presentation validation fails.
                            writeEvent('done', {
                                mode: 'presentation',
                                provider: stream.provider,
                                model: stream.model,
                                latencyMs: Date.now() - stream.started
                            });
                        } else if (!abortController.signal.aborted) {
                            failed = true;
                        }
                    } catch (streamErr) {
                        if (!clientDisconnected) {
                            failed = true;
                            console.error('[AI Streaming] provider failed:', streamErr?.message || streamErr);
                        }
                    } finally {
                        // Always terminate the SSE response cleanly. Never leave the
                        // browser spinner hanging because the provider/connection ended.
                        if (!res.writableEnded && abortController.signal.aborted && res.headersSent) {
                            // Client disconnected; nothing more to write.
                        }
                    }

                    if (failed && !res.writableEnded) {
                        // Remove any provisional streamed AI text before showing the verified fallback.
                        writeEvent('reset', { reason: 'ai_presentation_fallback' });
                        writeEvent('fallback', {
                            mode: finalResult.mode || 'fallback',
                            reply: finalResult.reply || '',
                            result: finalResult
                        });
                    }
                    if (!res.writableEnded && !res.destroyed) res.end();
                    res.off('close', onResponseClose);
                    return;
                }

                const responsePayload = {
    success: true,
    ...finalResult
};

return res.json(responsePayload);
            }

            // If no handler could process the query
            return res.json({
                success: true,
                reply: lang === 'hi' ? 'क्षमा करें, मैं आपके प्रश्न को समझ नहीं पाया।' : 'Sorry, I couldn\'t understand your question.',
                mode: 'not_found'
            });

        } catch (err) {
            console.error("❌ ROUTER ERROR:", err);
            return sendInternalServerError(res, err, 'ROUTER ERROR');
        }
    }

//  router.post("/ask-direct", (req, res) => handleDirectQuery(req, res, getSchemeData));
// ✅ Test runner compatibility
// Main API endpoint
router.post("/api/ask", unifiedQueryHandler);

// ✅ SURGICAL 1: Consolidate /ask-direct to use the same canonical engine
router.post("/ask-direct", unifiedQueryHandler);

    // Other routes (feedback, admin, etc.)
    router.post("/feedback", async (req, res) => {
        try {
            await logFeedback(req.body);
            res.json({ success: true, message: "Feedback received." });
        } catch (err) {
            return sendInternalServerError(res, err);
        }
    });
    // Admin routes would go here...

    return router;
}

module.exports = createApiRouter;