// services/localLlamaService.js
const path = require("path");
const fs = require("fs");
const os = require("os");

const DEFAULT_LOCAL_MODEL_PATH = path.join(__dirname, "..", "models", "llama3.gguf");

function getAiPolicy() {
    try {
        return require('./aiProviderManager').getConfig().policy;
    } catch (_) {
        return {
            maxTokens: Number(process.env.AI_MAX_TOKENS || 800),
            understandingMaxTokens: Number(process.env.AI_UNDERSTANDING_MAX_TOKENS || 150),
            formattingMaxTokens: Number(process.env.AI_FORMATTING_MAX_TOKENS || 250),
            verifierMaxTokens: Number(process.env.AI_VERIFIER_MAX_TOKENS || 120),
            presentationMaxTokensMin: Number(process.env.AI_PRESENTATION_MAX_TOKENS_MIN || 320),
            presentationMaxTokens: Number(process.env.AI_PRESENTATION_MAX_TOKENS || 1800),
            presentationMaxTokensMax: Number(process.env.AI_PRESENTATION_MAX_TOKENS_MAX || 2400),
            ollamaPresentationNumCtxMin: Number(process.env.OLLAMA_PRESENTATION_NUM_CTX_MIN || 128),
            ollamaPresentationNumCtxMax: Number(process.env.OLLAMA_PRESENTATION_NUM_CTX_MAX || 256),
            ollamaPresentationNumCtx: Number(process.env.OLLAMA_PRESENTATION_NUM_CTX || 256)
        };
    }
}
function getLocalModelPath() {
    return process.env.LOCAL_GGUF_MODEL_PATH
        ? path.resolve(__dirname, "..", process.env.LOCAL_GGUF_MODEL_PATH)
        : DEFAULT_LOCAL_MODEL_PATH;
}
let modelInstance = null;
let llamaInstance = null;
let LlamaChatSessionClass = null;
let initPromise = null;
let lastInitError = null;
let loadedModelPath = null;

// ऑप्टिमाइज़्ड थ्रेड्स (CPU के कोर का बेहतर उपयोग)
const IDEAL_THREADS = Math.max(2, Math.floor(os.cpus().length * 0.75));

async function initLocalAI() {
    const aiEnabled = String(process.env.AI_ENABLED || '').toLowerCase() === 'true';
    const provider = String(process.env.AI_PROVIDER || '').trim().toLowerCase();
    const localRequested = provider === 'local_gguf' || provider === 'llama32' || String(process.env.USE_LLAMA32 || '').toLowerCase() === 'true';
    if (!aiEnabled || !localRequested) {
        lastInitError = 'AI disabled by .env AI_ENABLED=false';
        return false;
    }
    const desiredModelPath = getLocalModelPath();
    if (modelInstance && LlamaChatSessionClass && loadedModelPath === desiredModelPath) return true;
    if (modelInstance && loadedModelPath && loadedModelPath !== desiredModelPath) {
        try { await modelInstance.dispose(); } catch (_) {}
        modelInstance = null;
        loadedModelPath = null;
        lastInitError = null;
    }
    if (initPromise) return initPromise;

    initPromise = (async () => {
        try {
            const modelPath = desiredModelPath;
            if (!fs.existsSync(modelPath)) {
                lastInitError = `Local GGUF model not found: ${modelPath}`;
                console.warn(`⚠️ ${lastInitError}`);
                return false;
            }

            console.log("🧠 Local Llama-3.2-3B GGUF मॉडल लोड हो रहा है...");
            const llamaModule = await import("node-llama-cpp");
            const getLlama = llamaModule.getLlama;
            LlamaChatSessionClass = llamaModule.LlamaChatSession;

            // GPU का अधिकतम उपयोग और स्पीड बूस्ट
            llamaInstance = await getLlama({ gpu: "max" });
            modelInstance = await llamaInstance.loadModel({ modelPath: desiredModelPath });
            // Record the successfully loaded model path so subsequent requests reuse the
            // already-loaded native model instead of reloading it on every question.
            loadedModelPath = desiredModelPath;
           try {
                const dummyCtx = await modelInstance.createContext({ contextSize: 512, threads: IDEAL_THREADS });
                const dummySession = new LlamaChatSessionClass({ contextSequence: dummyCtx.getSequence() });
                await dummySession.prompt("Hi", { maxTokens: 5 });
                await dummyCtx.dispose();
                console.log("🔥 Llama AI Warmed up & Ready Instantly!");
            } catch (e) {}

            lastInitError = null;
            console.log("🧠 Local Llama-3.2-3B: ENABLED & LOADED ✅");
            console.log(`📦 GGUF: ${getLocalModelPath()}`);
            return true;
        } catch (err) {
            lastInitError = err?.message || String(err);
            console.warn("⚠️ Local Llama AI लोड नहीं हो सका:", lastInitError);
            modelInstance = null;
            LlamaChatSessionClass = null;
            return false;
        } finally {
            initPromise = null;
        }
    })();

    return initPromise;
}

async function shutdownLocalAI() {
    const currentModel = modelInstance;
    modelInstance = null;
    LlamaChatSessionClass = null;
    loadedModelPath = null;
    lastInitError = null;
    initPromise = null;
    try {
        if (currentModel) await currentModel.dispose();
    } catch (e) {
        console.warn("[LlamaService] Local GGUF dispose warning:", e.message);
    }
    try {
        if (llamaInstance && typeof llamaInstance.dispose === "function") await llamaInstance.dispose();
    } catch (e) {
        console.warn("[LlamaService] Llama runtime dispose warning:", e.message);
    }
    llamaInstance = null;
    return true;
}

function getLocalAIStatus() {
    return {
        enabled: String(process.env.AI_ENABLED || '').toLowerCase() === 'true' && (String(process.env.AI_PROVIDER || '').trim().toLowerCase() === 'local_gguf' || String(process.env.AI_PROVIDER || '').trim().toLowerCase() === 'llama32' || String(process.env.USE_LLAMA32 || '').toLowerCase() === 'true'),
        modelPath: getLocalModelPath(),
        modelPresent: fs.existsSync(getLocalModelPath()),
        loaded: Boolean(modelInstance && LlamaChatSessionClass),
        error: lastInitError
    };
}

function parseJsonObject(text) {
    const raw = String(text || '').trim();
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const candidate = fenced ? fenced[1] : raw;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(candidate.slice(start, end + 1)); } catch (_) { return null; }
}

// ============================================================
// 🔍 LAYER 1: Understanding AI (Speed-Optimized Context Size)
// ============================================================
async function understandQuestionWithAI(userQuestion, schemesContext = []) {
    if (!await initLocalAI()) return null;

    try {
        // स्पीड बढ़ाने के लिए contextSize को 2048 किया गया है (ताकि मॉडल भारी न पड़े)
        const contextSize = Number(process.env.LOCAL_GGUF_CONTEXT_SIZE || 2048);
        const context = await modelInstance.createContext({ contextSize, threads: IDEAL_THREADS });
        const knownRecords = (Array.isArray(schemesContext) ? schemesContext : [])
            .slice(0, Number(process.env.AI_UNDERSTANDING_MAX_RECORDS || 50)) // central AI understanding input policy
            .map(r => ({
                id: r.id || r.scheme_id,
                name: r.name || r.scheme_name,
                name_hi: r.name_hi,
                keywords: Array.isArray(r.keywords) ? r.keywords.slice(0, 8) : []
            }));

        const systemPrompt = `You are the semantic understanding layer for a UP Government Scheme Assistant.
Your job is ONLY to understand the user's question and return strict JSON. You are NOT the authority for facts, eligibility, ranking, or calculations.
Never invent a scheme. If a scheme is not clearly identifiable, use null.

Return ONLY this JSON shape:
{
  "intent": "CALCULATE" | "CHECK_ELIGIBILITY" | "DIC_INFO" | "COMPARE_SCHEMES" | "LIST_DOCUMENTS" | "ASK_PROCESS" | "INFO_GET" | "RECOMMEND_SCHEME" | "CHITCHAT" | "UNKNOWN",
  "specificSchemeId": "exact registry id or null",
  "schemeName": "exact registry name or null",
  "amount": number or null,
  "amountUnit": "lakh" | null,
  "age": number or null,
  "district": "UP district in English or null",
  "userCategory": "General" | "OBC" | "SC" | "ST" | "Women" | null,
  "comparisonTargets": [],
  "calculationRequested": true | false,
  "confidence": number between 0 and 1
}

Registry candidates:
${JSON.stringify(knownRecords)}

USER QUESTION:
${String(userQuestion || '')}`;

        const session = new LlamaChatSessionClass({
            contextSequence: context.getSequence(),
            systemPrompt: systemPrompt.trim()
        });

        // maxTokens को 150 किया ताकि AI तुरंत उत्तर पूरा करके तेजी से रिस्पॉन्स दे
        const response = await session.prompt(String(userQuestion || ''), {
            maxTokens: getAiPolicy().understandingMaxTokens,
            temperature: 0.05,
            topP: 0.4
        });

        await context.dispose();
        const parsed = parseJsonObject(response);
        if (!parsed || typeof parsed !== 'object') return null;

        const records = Array.isArray(schemesContext) ? schemesContext : [];
        let matched = null;
        if (parsed.specificSchemeId) {
            matched = records.find(r => String(r.id || r.scheme_id) === String(parsed.specificSchemeId));
        }
        if (!matched && parsed.schemeName) {
            const target = String(parsed.schemeName).trim().toLowerCase();
            const candidates = records.filter(r => [r.name, r.name_hi, r.short_name]
                .filter(Boolean).some(v => String(v).trim().toLowerCase() === target));
            if (candidates.length === 1) matched = candidates[0];
        }
        if (matched) {
            parsed.specificSchemeId = matched.id || matched.scheme_id;
            parsed.schemeName = matched.name || matched.scheme_name || matched.title;
        } else {
            parsed.specificSchemeId = null;
            parsed.schemeName = null;
        }

        parsed.source = "llama-3.2-3b";
        parsed.modelPath = getLocalModelPath();
        return parsed;
    } catch (err) {
        console.warn("[LlamaService] Layer 1 local GGUF fallback:", err.message);
        return null;
    }
}

// ============================================================
// 🛡️ LAYER 3: Evidence Verification AI (Fail-Closed)
// ============================================================
async function verifyEvidenceWithAI(userQuestion, understanding, sourceEvidence, engineResult) {
    if (!await initLocalAI()) {
        return { status: "NOT_VERIFIED", verified: false, reason: lastInitError || "Local Llama model unavailable" };
    }

    try {
        const contextSize = Number(process.env.LOCAL_GGUF_CONTEXT_SIZE || 2048);
        const context = await modelInstance.createContext({ contextSize, threads: IDEAL_THREADS });
        const systemPrompt = `You are the compliance verifier for a government scheme assistant.
The deterministic Golden Engine is authoritative for facts, eligibility, calculations, ranking and search.
Check only whether the engine result is logically consistent with the user's question and supplied evidence.
Return ONLY JSON:
{"status":"PASS"|"MISMATCH","reason":"brief evidence-based reason"}`;
        
        const payload = `USER QUESTION:\n${userQuestion}\n\nUNDERSTANDING:\n${JSON.stringify(understanding)}\n\nCERTIFIED EVIDENCE:\n${JSON.stringify(sourceEvidence)}\n\nENGINE RESULT:\n${JSON.stringify(engineResult)}`;
        
        const session = new LlamaChatSessionClass({ contextSequence: context.getSequence(), systemPrompt });
        const response = await session.prompt(payload, { maxTokens: getAiPolicy().verifierMaxTokens, temperature: 0.05, topP: 0.5 });
        await context.dispose();
        
        const parsed = parseJsonObject(response);
        if (!parsed || !['PASS', 'MISMATCH'].includes(parsed.status)) {
            return { status: "NOT_VERIFIED", verified: false, reason: "Verifier returned invalid JSON" };
        }
        return { ...parsed, verified: true, model: "llama-3.2-3b" };
    } catch (err) {
        console.warn("[LlamaService] Layer 3 verification unavailable:", err.message);
        return { status: "NOT_VERIFIED", verified: false, reason: err.message || "Verification error" };
    }
}


async function generateWithLocalAI(prompt, options = {}) {
    if (!await initLocalAI()) return null;
    const contextSize = Math.max(512, Number(options.contextSize || process.env.LOCAL_GGUF_CONTEXT_SIZE || 2048));
    const context = await modelInstance.createContext({ contextSize, threads: IDEAL_THREADS });
    try {
        const session = new LlamaChatSessionClass({
            contextSequence: context.getSequence(),
            systemPrompt: String(options.systemPrompt || '').trim() || undefined
        });
        return await session.prompt(String(prompt || ''), {
            maxTokens: Math.max(1, Number(options.maxTokens || getAiPolicy().maxTokens || process.env.AI_MAX_TOKENS || 800)),
            temperature: Number.isFinite(Number(options.temperature)) ? Number(options.temperature) : 0.15,
            topP: options.topP == null ? 0.8 : Number(options.topP)
        });
    } finally {
        try { await context.dispose(); } catch (_) {}
    }
}

// ============================================================
// 📢 LAYER 4: Presentation AI (Humanizer)
// ============================================================
async function formatWithAI(userQuestion, verifiedEvidence) {
    if (!await initLocalAI()) return null;
    try {
        const context = await modelInstance.createContext({ contextSize: 2048, threads: IDEAL_THREADS });
        const systemPrompt = `आप उत्तर प्रदेश सरकार की योजनाओं के आधिकारिक उत्तर प्रस्तुति सहायक हैं।
नियम:
1. संबोधन केवल "Sir" या "Madam" करें।
2. यूज़र की भाषा में उत्तर दें।
3. केवल CERTIFIED EVIDENCE से उत्तर दें। कोई नया तथ्य या संख्या न बनाएं।
4. यदि calculation मौजूद है तो project cost, subsidy, contribution और bank loan स्पष्ट दिखाएं।

CERTIFIED EVIDENCE:
${JSON.stringify(verifiedEvidence, null, 2)}`;

        const session = new LlamaChatSessionClass({ contextSequence: context.getSequence(), systemPrompt: systemPrompt.trim() });
        const response = await session.prompt(String(userQuestion || ''), { maxTokens: getAiPolicy().formattingMaxTokens, temperature: 0.15, topP: 0.8 });
        await context.dispose();
        return response;
    } catch (e) {
        console.warn("[LlamaService] Layer 4 formatting unavailable:", e.message);
        return null;
    }
}


async function* streamFormatWithAI(userQuestion, verifiedEvidence, options = {}) {
    if (!await initLocalAI()) {
        throw new Error(lastInitError || 'Local GGUF model unavailable');
    }

    const contextSize = Math.max(4096, Number(options.contextSize || process.env.LOCAL_GGUF_CONTEXT_SIZE || 8192));
    const policy = getAiPolicy();
    const maxTokens = Math.min(policy.presentationMaxTokensMax, Math.max(policy.presentationMaxTokensMin, Number(options.maxTokens || process.env.AI_PRESENTATION_MAX_TOKENS || policy.presentationMaxTokens || 1800)));
    const temperature = Number.isFinite(Number(options.temperature)) ? Number(options.temperature) : 0.15;
    const language = String(verifiedEvidence?.__userLanguage || '').trim() || 'same language as the user';
    const verifiedReply = String(verifiedEvidence?.__verifiedReply || verifiedEvidence?.verifiedReply || verifiedEvidence?.reply || '').trim();
    const q = String(userQuestion || '').normalize('NFKC').trim().toLowerCase();
    const languageFollowUp = /^(?:please|pls)?\s*(?:english|in\s+english|english\s+(?:me|mein)|hindi|हिंदी)(?:\s+(?:me|mein|में))?(?:\s+(?:batao|bataiye|samjhao|samjhaiye|explain|बताओ|बताइए|समझाओ|समझाइए))?\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q)
      || /^(?:please|pls)?\s*(?:explain|tell|describe)\s+(?:it\s+)?in\s+(?:english|hindi|हिंदी)\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q);
    const systemPrompt = [
        'You are the presentation layer for a deterministic government-scheme assistant.',
        'The VERIFIED ANSWER is authoritative and must not be changed.',
        'Rewrite it into ONE natural, polished user-facing answer.',
        `Write in ${language}.`,
        'Do not calculate, infer, invent, select schemes, alter facts, add numbers, add URLs, or expand acronyms unless they already appear in the VERIFIED ANSWER.',
        languageFollowUp
            ? 'This is a language-only follow-up. Do not reproduce the full structured scheme card again. Give a concise natural explanation or translation of the current answer, typically 3 to 6 sentences, while retaining the key facts needed to answer the request.'
            : 'Preserve all material facts and do not stop early or omit substantive sections solely because the answer is long.',
        'Return only the final answer; no meta commentary.'
    ].join(' ');
    const prompt = `USER QUESTION:\n${String(userQuestion || '').slice(0, policy.streamQuestionMaxChars || Number(process.env.AI_STREAM_QUESTION_MAX_CHARS || 500))}\n\nVERIFIED ANSWER (AUTHORITATIVE):\n${verifiedReply.slice(0, policy.streamVerifiedReplyMaxChars || Number(process.env.AI_STREAM_VERIFIED_REPLY_MAX_CHARS || 20000))}\n\n${languageFollowUp ? 'Give a concise language-only explanation or translation of the verified answer. Do not repeat the entire structured record.' : 'Rewrite the VERIFIED ANSWER faithfully and completely for the user. Preserve all substantive details; do not truncate the answer.'}`;

    const context = await modelInstance.createContext({ contextSize, threads: IDEAL_THREADS });
    const session = new LlamaChatSessionClass({
        contextSequence: context.getSequence(),
        systemPrompt
    });

    const queue = [];
    let resolver = null;
    let settled = false;
    let generationError = null;

    const push = (value) => {
        if (!value) return;
        queue.push(String(value));
        if (resolver) { const r = resolver; resolver = null; r(); }
    };

    const generation = session.prompt(prompt, {
        maxTokens,
        temperature,
        topP: 0.8,
        onTextChunk: push
    }).then(() => {
        settled = true;
        if (resolver) { const r = resolver; resolver = null; r(); }
    }).catch((err) => {
        generationError = err;
        settled = true;
        if (resolver) { const r = resolver; resolver = null; r(); }
    });

    try {
        while (!settled || queue.length) {
            if (!queue.length) await new Promise(resolve => { resolver = resolve; });
            while (queue.length) yield queue.shift();
            if (generationError) throw generationError;
        }
        await generation;
        if (generationError) throw generationError;
    } finally {
        try { await context.dispose(); } catch (_) {}
    }
}

module.exports = {
    initLocalAI,
    shutdownLocalAI,
    getLocalAIStatus,
    understandQuestionWithAI,
    verifyEvidenceWithAI,
    formatWithAI,
    generateWithLocalAI,
    streamFormatWithAI
};