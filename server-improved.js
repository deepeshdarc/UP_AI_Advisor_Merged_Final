const { initLocalAI, getLocalAIStatus } = require('./services/localLlamaService');
// server-improved.js
// 🔥 FINAL CORRECTED VERSION – ALL ORIGINAL ROUTES, MIDDLEWARES, HELPERS + IMAGE UPLOAD
// ✅ DUPLICATE ROUTES REMOVED, ERROR HANDLING IMPROVED, CACHE CLEAR FIXED

require("dotenv").config();
const express = require("express");
const path = require("path");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { OpenAI } = require("openai");
const fs = require("fs");
const crypto = require("crypto");
const storage = require('node-persist');
const multer = require('multer');
const createApiRouter = require("./routes/api");
const { warmupOllama, warmupLocalGGUF } = require('./services/aiProviderManager');
const { getStartupSummary, clearCache } = require('./services/schemeData');
const { mainHandler } = require('./services/mainHandler'); // Import mainHandler
const { initializeSession } = require('./services/session');
const app = express();

function sendInternalServerError(res, err, context = 'Internal server error') {
  console.error(`❌ ${context}:`, err);
  return res.status(500).json({
    success: false,
    error: 'Internal server error. Please try again later.'
  });
}


// Import all necessary services for debugging
const helpers = require('./utils/helpers');
const { handleChitChat } = require('./services/chitChatHandler');
const { handleAmbiguousQuery } = require('./services/ambiguityHandler');
const { parseQuery } = require('./services/queryParser');

// ============================================================
// 🔥 AI CLIENTS INIT (Gemini / DeepSeek / Groq / Ollama)
// ============================================================
const envTrue = (v) => String(v ?? '').trim().toLowerCase() === 'true';
const AI_ENABLED = envTrue(process.env.AI_ENABLED);
const AI_PROVIDER = AI_ENABLED ? (process.env.AI_PROVIDER || (envTrue(process.env.USE_LLAMA32) ? 'local_gguf' : 'none')) : 'none';
const USE_GEMINI = AI_ENABLED && (AI_PROVIDER === 'gemini' || envTrue(process.env.USE_GEMINI));
const USE_DEEPSEEK = AI_ENABLED && (AI_PROVIDER === 'deepseek' || envTrue(process.env.USE_DEEPSEEK));
const USE_GROQ = AI_ENABLED && (AI_PROVIDER === 'groq' || envTrue(process.env.USE_GROQ));
const USE_LLAMA32 = AI_ENABLED && (AI_PROVIDER === 'llama32' || AI_PROVIDER === 'local_gguf' || envTrue(process.env.USE_LLAMA32));
const USE_OLLAMA = AI_ENABLED && (AI_PROVIDER === 'ollama' || envTrue(process.env.USE_OLLAMA));

let geminiClient = null;
let deepseekClient = null;
let groqClient = null;
let activeProviders = [];

// 1️⃣ Gemini
if (USE_GEMINI) {
  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    geminiClient = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    console.log("🧠 Gemini AI: ENABLED ✅");
    activeProviders.push('gemini');
  } catch (error) {
    console.error("❌ Gemini init failed:", error.message);
    geminiClient = null;
  }
}

// 2️⃣ DeepSeek
if (USE_DEEPSEEK) {
  try {
    deepseekClient = new OpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: "https://api.deepseek.com/v1",
    });
    console.log("🧠 DeepSeek AI: ENABLED ✅");
    activeProviders.push('deepseek');
  } catch (error) {
    console.error("❌ DeepSeek init failed:", error.message);
    deepseekClient = null;
  }
}

// 3️⃣ Groq
if (USE_GROQ) {
  try {
    groqClient = new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: "https://api.groq.com/openai/v1",
    });
    console.log("🧠 Groq AI: ENABLED ✅ (Fastest)");
    console.log(`📌 Model: llama-3.3-70b-versatile`);
    activeProviders.push('groq');
  } catch (error) {
    console.error("❌ Groq init failed:", error.message);
    groqClient = null;
  }
}

// 4️⃣ Llama-3.2-3B (served locally through Ollama)
if (USE_LLAMA32) {
  console.log("🧠 Local GGUF AI: ENABLED ✅");
  console.log(`📌 Model: ${process.env.LOCAL_GGUF_MODEL_PATH || 'models/llama3.gguf'}`);
  activeProviders.push('llama32');
}

// 5️⃣ Generic Ollama provider (kept separately for backward compatibility)
if (USE_OLLAMA) {
  console.log("🧠 Ollama AI: ENABLED ✅ (Local)");
  console.log(`📌 Model: ${process.env.LOCAL_GGUF_MODEL_PATH || 'models/llama3.gguf'}`);
  activeProviders.push('ollama');
}

if (activeProviders.length === 0) {
  console.log("🧠 AI: ALL DISABLED ❌ (Using Local Search only)");
} else {
  console.log(`📌 Active Providers: ${activeProviders.join(' → ')}`);
  console.log(`📌 Priority Order: Gemini → DeepSeek → Groq → Llama-3.2-3B → Ollama`);
}

// Store AI clients in app.locals for routes to access
app.locals.aiEnabled = AI_ENABLED;
app.locals.useGemini = USE_GEMINI && !!geminiClient;
app.locals.geminiClient = geminiClient;
app.locals.useDeepSeek = USE_DEEPSEEK && !!deepseekClient;
app.locals.deepseekClient = deepseekClient;
app.locals.useGroq = USE_GROQ && !!groqClient;
app.locals.groqClient = groqClient;
app.locals.useLlama32 = USE_LLAMA32;
app.locals.useOllama = USE_OLLAMA;

/* ================================================================
   PERSISTENT STORAGE INITIALIZATION
================================================================ */
async function initializeStorage() {
  try {
    const storagePath = path.join(__dirname, ".data", "storage");
    await storage.init({
      dir: storagePath,
      logging: process.env.NODE_ENV === "development",
      expiredInterval: 10 * 60 * 1000,
      forgiveParseErrors: true
    });
    console.log("✅ Persistent storage initialized at:", storagePath);
    return true;
  } catch (err) {
    console.error("❌ Storage initialization error:", err);
    process.exit(1);
  }
}

const PORT = parseInt(process.env.PORT || "3000", 10);
const NODE_ENV = process.env.NODE_ENV || "development";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2:3b";
const OLLAMA_URL = `${process.env.OLLAMA_HOST || "http://127.0.0.1"}:${process.env.OLLAMA_PORT || "11434"}/api/generate`;
const CACHE_TIME = parseInt(process.env.CACHE_TIME || String(5 * 60 * 1000), 10);
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10);
const SESSION_EXPIRY_MS = parseInt(process.env.SESSION_EXPIRY_MS || String(30 * 60 * 1000), 10);
const RATE_LIMIT_MAX_REQUESTS = Number.parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "120", 10);
const BODY_LIMIT = process.env.BODY_LIMIT || "5mb";
const TRUST_PROXY = process.env.TRUST_PROXY || "false";
const ENABLE_HSTS = String(process.env.ENABLE_HSTS || (NODE_ENV === "production" ? "true" : "false")).toLowerCase() === "true";
const PERMISSIONS_POLICY = process.env.PERMISSIONS_POLICY || "geolocation=(), microphone=(), camera=()";

app.set("trust proxy", TRUST_PROXY === "true" ? true : (Number.isInteger(Number(TRUST_PROXY)) ? Number(TRUST_PROXY) : false));

app.locals.storage = storage;
app.locals.NODE_ENV = NODE_ENV;
app.locals.OLLAMA_MODEL = OLLAMA_MODEL;
app.locals.OLLAMA_URL = OLLAMA_URL;

/* ================================================================
   BASIC MIDDLEWARE
================================================================ */
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

/* ================================================================
   SECURITY HEADERS
================================================================ */
app.use((req, res, next) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
  if (ENABLE_HSTS) {
    res.setHeader("Strict-Transport-Security", process.env.HSTS_HEADER || "max-age=31536000; includeSubDomains");
  }
  next();
});

/* ================================================================
   RATE LIMITER (uses storage)
================================================================ */
async function rateLimiter(req, res, next) {
  try {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const normalizedIp = String(ip).replace(/[^a-zA-Z0-9:._-]/g, "_").slice(0, 120);
    const storageKey = `rate:${normalizedIp}:${req.baseUrl || "root"}`;
    const now = Date.now();
    const record = (await storage.getItem(storageKey)) || { count: 0, startTime: now };

    if (!Number.isFinite(record.startTime) || now - record.startTime >= RATE_LIMIT_WINDOW_MS) {
      record.count = 1;
      record.startTime = now;
    } else {
      record.count += 1;
    }

    await storage.setItem(storageKey, record, { ttl: RATE_LIMIT_WINDOW_MS });
    res.setHeader("RateLimit-Limit", String(RATE_LIMIT_MAX_REQUESTS));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, RATE_LIMIT_MAX_REQUESTS - record.count)));

    if (record.count > RATE_LIMIT_MAX_REQUESTS) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - record.startTime)) / 1000))));
      return res.status(429).json({ success: false, error: "Too many requests. Please wait and try again." });
    }
    return next();
  } catch (err) {
    console.error("Rate limiter error:", err.message);
    return res.status(503).json({ success: false, error: "Request protection is temporarily unavailable." });
  }
}

// ye abhi ke liye band kiya he.... app.use(rateLimiter);

/* ================================================================
   STATIC FILES
================================================================ */
app.use(express.static(path.join(__dirname, "public")));
const { getSchemeData } = require("./services/schemeData");

/* ================================================================
   🔥 IMAGE HELPER – सारी Images को Disk पर Save करता है
   ✅ EXPORTED so api.js can use it
================================================================ */
function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`📁 Created directory: ${dirPath}`);
  }
}

function processImages(imagesArray, schemeId, baseUrl = '/uploads/schemes/') {
  if (!imagesArray || !Array.isArray(imagesArray) || imagesArray.length === 0) {
    return [];
  }

  const uploadDir = path.join(__dirname, 'public', 'uploads', 'schemes');
  ensureDirectoryExists(uploadDir);

  const processedImages = [];

  for (let i = 0; i < imagesArray.length; i++) {
    const img = imagesArray[i];
    const title = img.title || 'Image';
    let imageUrl = img.url || img.data;

    // अगर URL पहले से ही /uploads/ से शुरू होता है, तो उसे वैसे ही रखें
    if (imageUrl && imageUrl.startsWith('/uploads/')) {
      processedImages.push({ title, url: imageUrl });
      continue;
    }

    // अगर Base64 है, तो उसे Disk पर Save करें
    if (imageUrl && imageUrl.startsWith('data:image')) {
      try {
        const matches = imageUrl.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
        if (!matches || matches.length !== 3) {
          console.warn(`⚠️ Invalid base64 image format for ${title}, skipping.`);
          continue;
        }

        const extension = matches[1]; // png, jpeg, webp
        const base64Data = matches[2];
        const buffer = Buffer.from(base64Data, 'base64');

        const timestamp = Date.now();
        const filename = `scheme_${schemeId}_${timestamp}_${i}.${extension}`;
        const filePath = path.join(uploadDir, filename);
        const urlPath = `${baseUrl}${filename}`;

        fs.writeFileSync(filePath, buffer);
        console.log(`✅ Image saved: ${filePath}`);

        processedImages.push({ title, url: urlPath });
      } catch (err) {
        console.error(`❌ Error saving image ${title}:`, err.message);
        // अगर Save नहीं हुई, तो Base64 ही रखें (ताकि Data Loss न हो)
        processedImages.push({ title, url: imageUrl });
      }
    } else {
      // अगर कुछ और है (URL या कुछ और), तो उसे वैसे ही रखें
      processedImages.push({ title, url: imageUrl });
    }
  }

  return processedImages;
}

// ✅ EXPORT processImages so api.js can use it
module.exports.processImages = processImages;

/* Canonical /ask-direct is registered by routes/api.js before legacy routes. */

app.post('/api/full-debug-flow', async (req, res) => { // This endpoint is now deprecated
    res.status(501).json({ success: false, error: "This debug endpoint is deprecated. Use /ask-direct for main functionality." });
});

app.post('/api/apply-suggestion', async (req, res) => { // This endpoint is now deprecated
    res.status(501).json({ success: false, error: "This endpoint is deprecated." });
});

// ================================================================
// 🆕 ADMIN EDITOR API ROUTES (Schemes + Services) – ONLY ONE COPY
// ================================================================

// ================================================================
// Admin API authentication helper. All protected admin APIs fail closed when
// ADMIN_SECRET_KEY is missing; no source fallback credential is permitted.
// ================================================================
app.use('/api', rateLimiter);
app.use(['/ask-direct', '/ask-file', '/feedback'], rateLimiter);

function requireAdminApi(req, res) {
  const secret = String(process.env.ADMIN_SECRET_KEY || "").trim();
  if (!secret) {
    res.status(503).json({ success: false, error: 'Admin protection is not configured.' });
    return false;
  }
  const provided = String(req.get('x-admin-key') || '').trim();
  const expected = Buffer.from(secret);
  const actual = Buffer.from(provided);
  const valid = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!valid) {
    res.status(401).json({ success: false, error: 'Unauthorized' });
    return false;
  }
  return true;
}

app.get('/admin/editor', (req, res) => { // Route for the new editor
  res.sendFile(path.join(__dirname, 'public', 'editor.html'));
});

app.get('/admin/ai-control', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'AIControl.html'));
});

// ================================================================
// AI CONTROL CENTER — secrets/config remain server-side in .env
// ================================================================
app.get('/api/admin/ai/config', (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getStatus } = require('./services/aiProviderManager');
    res.json({ success: true, config: getStatus() });
  } catch (err) { sendInternalServerError(res, err, 'AI config read failed'); }
});

app.put('/api/admin/ai/config', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { saveConfig, getStatus, warmupLocalGGUF, releaseLocalGGUF } = require('./services/aiProviderManager');
    const config = saveConfig(req.body || {});
    if (config.aiEnabled && config.provider === 'local_gguf' && String(process.env.LOCAL_GGUF_PRELOAD_ON_START || 'true').toLowerCase() === 'true') {
      console.log('[AI Control] Local GGUF selected/enabled; preloading before confirming save...');
      await warmupLocalGGUF();
      console.log('[AI Control] Local GGUF ready for user requests.');
    } else if (!config.aiEnabled || config.provider !== 'local_gguf') {
      try { await releaseLocalGGUF(); } catch (_) {}
    }
    res.json({ success: true, config: getStatus() });
  } catch (err) { sendInternalServerError(res, err, 'AI config save failed'); }
});

app.delete('/api/admin/ai/key/:provider', (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { removeApiKey, getStatus } = require('./services/aiProviderManager');
    removeApiKey(req.params.provider);
    res.json({ success: true, config: getStatus() });
  } catch (err) { sendInternalServerError(res, err, 'AI API key removal failed'); }
});

app.post('/api/admin/ai/test', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { testProvider } = require('./services/aiProviderManager');
    const provider = String(req.body?.provider || '').trim().toLowerCase();
    const prompt = String(req.body?.prompt || 'Reply with exactly: AI provider connection test OK.').slice(0, 4000);
    const result = await testProvider(provider, prompt);
    res.json({ success: true, result });
  } catch (err) {
    console.error('❌ AI provider test failed:', err);
    return res.status(502).json({ success: false, error: 'AI provider test failed.', detail: String(err?.message || err).slice(0, 500) });
  }
});

app.post('/api/admin/ai/test-presentation', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { formatVerifiedResponse, getStatus } = require('./services/aiProviderManager');
    const question = String(req.body?.question || '').slice(0, 1000);
    const evidence = req.body?.evidence && typeof req.body.evidence === 'object' ? req.body.evidence : {};
    const provider = String(req.body?.provider || getStatus().provider).trim().toLowerCase();
    const output = await formatVerifiedResponse(question, evidence, { provider, timeoutMs: 120000, maxTokens: 180, temperature: 0.1 });
    res.json({ success: true, result: { provider, output } });
  } catch (err) {
    console.error('❌ AI presentation test failed:', err);
    return res.status(502).json({ success: false, error: 'AI presentation test failed.', detail: String(err?.message || err).slice(0, 500) });
  }
});

app.get('/api/admin/schemes/list', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getSchemeData } = require('./services/schemeData');
    const data = await getSchemeData();
    // Ensure we always return an array
    const list = (data || []).map(item => {
      const isService = item._isService || false;
      const raw = item._raw || item;
      return {
        id: raw.id || raw.scheme_id || 'N/A',
        name: raw.name || raw.scheme_name || 'N/A',
        record_type: raw.record_type || (isService ? 'Service' : 'Scheme'),
        _isService: isService,
        _raw: raw
      };
    });
    res.json({ success: true, schemes: list });
  } catch (err) {
    console.error("❌ Error in /api/admin/schemes/list:", err);
    sendInternalServerError(res, err);
  }
});


// ================================================================
// ADMIN UI COMPATIBILITY ROUTES
// Keep legacy admin pages working against the hardened API contract.
// All admin routes are fail-closed through requireAdminApi().
// ================================================================
app.get('/api/admin/config', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  res.json({ success: true, config: { ocrEnabled: !!process.env.GROQ_API_KEY } });
});

app.get('/api/admin/schemes', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getSchemeData } = require('./services/schemeData');
    const data = await getSchemeData();
    const list = (data || []).map(item => {
      const isService = !!item._isService;
      const raw = item._raw || item;
      return { id: raw.id || raw.scheme_id || 'N/A', name: raw.name || raw.scheme_name || 'N/A', record_type: raw.record_type || (isService ? 'Service' : 'Scheme'), _isService: isService, _raw: raw };
    });
    res.json({ success: true, schemes: list });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});

app.get('/api/admin/schemes/:id', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getSchemeData } = require('./services/schemeData');
    const data = await getSchemeData();
    const item = (data || []).find(x => x.id === req.params.id || x.scheme_id === req.params.id);
    if (!item) return res.status(404).json({ success: false, error: 'Item not found' });
    const raw = item._isService && item._originalService ? item._originalService : (item._raw || item);
    res.json({ success: true, scheme: { ...raw, _isService: !!item._isService } });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});

app.post('/api/admin/schemes', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { schemeData } = req.body || {};
    if (!schemeData || !schemeData.name) return res.status(400).json({ success: false, error: 'Invalid scheme data' });
    const schemesPath = path.join(__dirname, 'public', 'schemes.json');
    const data = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
    if (!Array.isArray(data.schemes)) data.schemes = [];
    const item = { ...schemeData, id: schemeData.id || `SCHEME-${Date.now()}`, record_type: schemeData.record_type || 'Scheme', last_updated: new Date().toISOString() };
    if (data.schemes.some(x => x.id === item.id)) return res.status(409).json({ success: false, error: 'ID already exists' });
    data.schemes.push(item);
    fs.writeFileSync(schemesPath, JSON.stringify(data, null, 2), 'utf8');
    clearCache();
    res.json({ success: true, scheme: item });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});

app.put('/api/admin/schemes/:id', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const id = req.params.id;
    const schemeData = req.body?.schemeData || {};
    const schemesPath = path.join(__dirname, 'public', 'schemes.json');
    const servicesPath = path.join(__dirname, 'public', 'services.json');
    let data = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
    if (!Array.isArray(data.schemes)) data.schemes = [];
    let idx = data.schemes.findIndex(x => x.id === id || x.scheme_id === id);
    let targetPath = schemesPath;
    let collection = data.schemes;
    if (idx === -1) {
      let svc = JSON.parse(fs.readFileSync(servicesPath, 'utf8'));
      if (!Array.isArray(svc.services)) svc.services = [];
      idx = svc.services.findIndex(x => x.id === id);
      if (idx === -1) return res.status(404).json({ success: false, error: 'Item not found' });
      targetPath = servicesPath; collection = svc.services; data = svc;
    }
    collection[idx] = { ...collection[idx], ...schemeData, id };
    fs.writeFileSync(targetPath, JSON.stringify(data, null, 2), 'utf8');
    clearCache();
    res.json({ success: true, scheme: collection[idx] });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});

app.delete('/api/admin/schemes/:id', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const id = req.params.id;
    const schemePath = path.join(__dirname, 'public', 'schemes.json');
    const servicePath = path.join(__dirname, 'public', 'services.json');
    let data = JSON.parse(fs.readFileSync(schemePath, 'utf8'));
    if (!Array.isArray(data.schemes)) data.schemes = [];
    let idx = data.schemes.findIndex(x => x.id === id || x.scheme_id === id);
    if (idx !== -1) {
      const removed = data.schemes.splice(idx, 1)[0];
      fs.writeFileSync(schemePath, JSON.stringify(data, null, 2), 'utf8');
      clearCache();
      return res.json({ success: true, scheme: removed });
    }
    const svc = JSON.parse(fs.readFileSync(servicePath, 'utf8'));
    if (!Array.isArray(svc.services)) svc.services = [];
    idx = svc.services.findIndex(x => x.id === id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Item not found' });
    const removed = svc.services.splice(idx, 1)[0];
    fs.writeFileSync(servicePath, JSON.stringify(svc, null, 2), 'utf8');
    clearCache();
    res.json({ success: true, scheme: removed });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});

app.get('/api/admin/scheme/:id/fields', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getSchemeData } = require('./services/schemeData');
    const all = await getSchemeData();
    const item = (all || []).find(x => x.id === req.params.id || x.scheme_id === req.params.id);
    if (!item) return res.status(404).json({ success: false, error: 'Item not found' });
    const raw = item._isService && item._originalService ? item._originalService : (item._raw || item);
    const fields = Object.entries(raw).filter(([k]) => !['_raw','_originalService','_isService'].includes(k)).map(([name,value]) => ({ name, value, type: Array.isArray(value) ? 'array' : (value === null ? 'null' : typeof value) }));
    res.json({ success: true, fields });
  } catch (err) { sendInternalServerError(res, err); }
});

app.get('/api/admin/scheme/:id/field/:fieldName', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getSchemeData } = require('./services/schemeData');
    const all = await getSchemeData();
    const item = (all || []).find(x => x.id === req.params.id || x.scheme_id === req.params.id);
    if (!item) return res.status(404).json({ success: false, error: 'Item not found' });
    const raw = item._isService && item._originalService ? item._originalService : (item._raw || item);
    if (!(req.params.fieldName in raw)) return res.status(404).json({ success: false, error: 'Field not found' });
    res.json({ success: true, value: raw[req.params.fieldName] });
  } catch (err) { sendInternalServerError(res, err); }
});

app.get('/api/admin/analytics', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { getAnalyticsReport } = require('./services/analytics');
    const report = await getAnalyticsReport();
    res.json({ success: true, report });
  } catch (err) { sendInternalServerError(res, err); }
});

app.get('/api/admin/scheme/:id/full', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const { id } = req.params;
    const { getSchemeData } = require('./services/schemeData');
    const all = await getSchemeData();
    const item = all.find(s => (s.id === id || s.scheme_id === id));
    if (!item) {
      return res.status(404).json({ success: false, error: 'Item not found' });
    }
    let fullItem;
    if (item._isService && item._originalService) {
      // Services: return the original service object with necessary flags
      fullItem = { ...item._originalService, _isService: true, _raw: item._originalService };
    } else {
      // Schemes: return the scheme object as is
      fullItem = { ...item, _raw: item };
    }
    res.json({ success: true, item: fullItem });
  } catch (err) {
    sendInternalServerError(res, err);
  }
});


const ADMIN_EDITABLE_ROOT_FIELDS = new Set([
  // Identity / immutable fields are intentionally excluded.
  'name','name_hi','short_name','department','category','category_hi','sector','record_type',
  'description','description_hi','objective','objective_why','eligibility','eligibility_hi',
  'eligibility_profile','age_limit','age_min','age_max','gender','beneficiary_type',
  'applicant_type','education_req','exclusions','exclusions_hi','relaxations','rejection_criteria',
  'target_beneficiaries','benefits','benefits_hi','financial_assistance','funding_amount',
  'central_assistance','subsidy','subsidy_details','subsidy_percentage','margin_money',
  'loan','loan_amount','grant','maximum_assistance','minimum_assistance','max_limit','max_limit_value',
  'repayment_tenure','calculation','activities_covered','training_details','project_example',
  'application_process','application_process_en','application_process_hi','application_channels',
  'application_deadline','application_portal','official_portal','go_link',
  'process_source','process_source_type','process_source_url','process_verification','process_verified_date',
  'process_tier_1','process_tier_2','process_tier_3','process_features','process_template_id','process_verified_on',
  'source_url','source_type','source_verification_note','verification_note','last_updated','data_status','status',
  'contact_info','helpline_number','implementing_agency','government_level','state','launch_date',
  'scheme_code','scheme_type','policy_linkage','policy_under','policy_vision',
  'image_url','images',
  // Search/discovery fields that the current Easy Editor can intentionally maintain.
  'keywords','colloquial_searches','hinglish_queries','typo_variants','synonyms','related_questions','common_questions',
  'investment_limits','turnover_limits','msme_benefits','key_access','key_benefits','key_outputs','key_details_hi',
  'what_is_this','districts','service_subtype','Additional_Provisions','application_process'
]);

const ADMIN_PROTECTED_ROOT_FIELDS = new Set(['id','scheme_id']);
const ADMIN_UPLOAD_FIELDS = new Set(['image_url','images']);

function isAllowedAdminFieldPath(fieldName) {
  const parts = String(fieldName || '').split('.').filter(Boolean);
  if (!parts.length || parts.length > 20) return false;
  if (parts.some(part => ['__proto__','prototype','constructor'].includes(part))) return false;
  const root = parts[0];
  if (ADMIN_PROTECTED_ROOT_FIELDS.has(root)) return false;
  return ADMIN_EDITABLE_ROOT_FIELDS.has(root);
}

app.put('/api/admin/scheme/:id/field/:fieldName', async (req, res) => {
  try {
      if (!requireAdminApi(req, res)) return;

    const { id, fieldName } = req.params;
    const { value } = req.body;
    const pathParts = String(fieldName || '').split('.').filter(Boolean);
    if (!isAllowedAdminFieldPath(fieldName)) {
      if (pathParts[0] && ADMIN_PROTECTED_ROOT_FIELDS.has(pathParts[0])) {
        return res.status(400).json({ success: false, error: 'Record identity fields are protected' });
      }
      return res.status(400).json({ success: false, error: 'Field is not editable through the admin API' });
    }
    if (pathParts.length === 1 && pathParts[0] === 'process_template_id' && value != null && String(value).trim() !== '') {
      try {
        const processTemplates = JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'processTemplates.json'), 'utf8'))?.templates || {};
        if (!Object.prototype.hasOwnProperty.call(processTemplates, String(value).trim())) {
          return res.status(400).json({ success: false, error: 'Unknown process template' });
        }
      } catch (templateError) {
        return sendInternalServerError(res, templateError, 'Process template registry unavailable');
      }
    }
    const setNestedValue = (root, parts, nextValue) => {
      let cursor = root;
      for (let i = 0; i < parts.length - 1; i += 1) {
        const part = parts[i];
        if (cursor == null || typeof cursor !== 'object' || !(part in cursor)) {
          throw new Error('Field path not found');
        }
        cursor = cursor[part];
      }
      const leaf = parts[parts.length - 1];
      if (cursor == null || typeof cursor !== 'object') throw new Error('Field path not found');
      // Top-level allowlisted fields may be created when a record is missing them.
      if (parts.length === 1 || Object.prototype.hasOwnProperty.call(cursor, leaf)) {
        cursor[leaf] = nextValue;
        return;
      }
      throw new Error('Field path not found');
    };

    const schemesPath = path.join(__dirname, 'public', 'schemes.json');
    const servicesPath = path.join(__dirname, 'public', 'services.json');

    let backupCreated = false;
    let data = { schemes: [] };
    try {
      const raw = fs.readFileSync(schemesPath, 'utf8');
      data = JSON.parse(raw);
    } catch (e) { /* ignore */ }
    if (!data.schemes) data.schemes = [];

    let index = data.schemes.findIndex(s => s.id === id || s.scheme_id === id);
    let isService = false;

    if (index === -1) {
      let svcData = { services: [] };
      try {
        const raw = fs.readFileSync(servicesPath, 'utf8');
        svcData = JSON.parse(raw);
      } catch (e) { /* ignore */ }
      if (!svcData.services) svcData.services = [];
      index = svcData.services.findIndex(s => s.id === id);
      if (index !== -1) {
        isService = true;
        try {
          setNestedValue(svcData.services[index], pathParts, value);
        } catch (error) {
          return res.status(400).json({ success: false, error: error.message });
        }
        const backupDir = path.join(__dirname, '.data', 'masterpage-backups');
        fs.mkdirSync(backupDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(servicesPath, path.join(backupDir, `services_field_${stamp}.json`));
        backupCreated = true;
        fs.writeFileSync(servicesPath, JSON.stringify(svcData, null, 2), 'utf8');
        masterPageLogChange({action:'update',id,field:fieldName,file:servicesPath,backupPath:path.join(backupDir, `services_field_${stamp}.json`)});
      }
    } else {
      try {
        setNestedValue(data.schemes[index], pathParts, value);
      } catch (error) {
        return res.status(400).json({ success: false, error: error.message });
      }
      const backupDir = path.join(__dirname, '.data', 'masterpage-backups');
      fs.mkdirSync(backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.copyFileSync(schemesPath, path.join(backupDir, `schemes_field_${stamp}.json`));
      backupCreated = true;
      fs.writeFileSync(schemesPath, JSON.stringify(data, null, 2), 'utf8');
      masterPageLogChange({action:'update',id,field:fieldName,file:schemesPath,backupPath:path.join(backupDir, `schemes_field_${stamp}.json`)});
    }

    if (index === -1) {
      return res.status(404).json({ success: false, error: 'Item not found' });
    }

    const { clearCache } = require('./services/schemeData');
    clearCache();

    res.json({ success: true, message: 'Field updated', updatedValue: value, backup: backupCreated });
  } catch (err) {
    console.error("❌ Error in /api/admin/scheme/:id/field/:fieldName:", err);
    sendInternalServerError(res, err);
  }
});


/* ================================================================
   MASTERPAGE V13 SAFE CREATE / VALIDATE / PUBLISH
   Drafts remain browser-local. Publish is server-validated and backed up.
================================================================ */
const MASTERPAGE_CREATE_FIELDS = new Set([
  'name','name_hi','short_name','department','category','category_hi','sector','record_type',
  'description','description_hi','objective','objective_why','eligibility','eligibility_hi',
  'eligibility_profile','age_min','age_max','benefits','benefits_hi','financial_assistance',
  'funding_amount','central_assistance','subsidy','subsidy_details','subsidy_percentage',
  'margin_money','loan','loan_amount','grant','maximum_assistance','minimum_assistance',
  'max_limit','max_limit_value','repayment_tenure','calculation','activities_covered',
  'training_details','project_example','application_process','application_process_en','application_process_hi',
  'application_channels','application_deadline','application_portal','official_portal','go_link',
  'process_source','process_source_type','process_source_url','process_verification','process_verified_date',
  'process_tier_1','process_tier_2','process_tier_3','process_features','process_template_id','process_verified_on',
  'source_url','source_type','source_verification_note','verification_note','last_updated','data_status','status',
  'contact_info','helpline_number','implementing_agency','government_level','state','launch_date','scheme_code',
  'scheme_type','policy_linkage','policy_under','policy_vision','image_url','images','keywords',
  'colloquial_searches','hinglish_queries','typo_variants','synonyms','related_questions','common_questions'
]);
const MASTERPAGE_BLOCKED_KEYS = new Set(['__proto__','prototype','constructor','scheme_id']);

function masterPageValidateRecord(input, { existingIds = new Set(), publishing = false } = {}) {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const errors = [];
  const warnings = [];
  const type = String(raw.record_type || 'Scheme').trim();
  if (!['Scheme','Service'].includes(type)) errors.push('record_type must be Scheme or Service');
  const name = String(raw.name || '').trim();
  if (!name) errors.push('name is required');
  const id = String(raw.id || '').trim();
  if (id) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,79}$/.test(id)) errors.push('id must use only letters, numbers, hyphen and underscore');
    if (MASTERPAGE_BLOCKED_KEYS.has(id.toLowerCase())) errors.push('invalid protected id');
    if (existingIds.has(id)) errors.push('ID already exists');
  }
  const unknown = Object.keys(raw).filter(k => k !== 'id' && !MASTERPAGE_CREATE_FIELDS.has(k));
  if (unknown.length) errors.push(`unsupported fields: ${unknown.join(', ')}`);
  const empty = v => v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
  if (publishing) {
    for (const field of ['name_hi','description','eligibility','benefits','application_portal','source_url','source_verification_note','last_updated']) {
      if (empty(raw[field])) errors.push(`${field} is required before publish`);
    }
    if (empty(raw.application_process) && empty(raw.process_source_url)) warnings.push('Application process/source is empty; add a verified process before production release.');
  } else {
    if (empty(raw.description)) warnings.push('description is empty');
    if (empty(raw.benefits)) warnings.push('benefits is empty');
    if (empty(raw.source_url)) warnings.push('source_url is empty');
  }
  if (raw.calculation != null) {
    if (typeof raw.calculation !== 'object' || Array.isArray(raw.calculation)) errors.push('calculation must be an object');
    else {
      for (const k of ['inputs','rules','outputs']) if (raw.calculation[k] != null && !Array.isArray(raw.calculation[k])) errors.push(`calculation.${k} must be an array`);
      const inputs = Array.isArray(raw.calculation.inputs) ? raw.calculation.inputs : [];
      const rules = Array.isArray(raw.calculation.rules) ? raw.calculation.rules : [];
      const outputs = Array.isArray(raw.calculation.outputs) ? raw.calculation.outputs : [];
      const inputNames = inputs.map(x => String(x?.name || '').trim()).filter(Boolean);
      const outputNames = outputs.map(x => String(x?.name || '').trim()).filter(Boolean);
      if (new Set(inputNames).size !== inputNames.length) errors.push('calculation.inputs contains duplicate names');
      if (new Set(outputNames).size !== outputNames.length) errors.push('calculation.outputs contains duplicate names');
      rules.forEach((rule, i) => {
        if (!String(rule?.condition || '').trim()) errors.push(`calculation.rules[${i + 1}].condition is required`);
        if (rule?.variables != null && (typeof rule.variables !== 'object' || Array.isArray(rule.variables))) errors.push(`calculation.rules[${i + 1}].variables must be an object`);
      });
      outputs.forEach((output, i) => {
        if (!String(output?.formula || '').trim()) errors.push(`calculation.outputs[${i + 1}].formula is required`);
      });
      if (publishing && (inputs.length || rules.length || outputs.length) && !inputs.length) warnings.push('Calculation has rules/outputs but no declared inputs. Add every user-supplied input explicitly.');
      if (publishing && (inputs.length || rules.length || outputs.length) && !outputs.length) errors.push('calculation.outputs is required for a calculation-enabled record');
    }
  }
  if (raw.application_process != null && !Array.isArray(raw.application_process) && typeof raw.application_process !== 'string') errors.push('application_process must be an array or string');
  const readinessFields=['name','name_hi','description','eligibility','benefits','application_portal','source_url','source_verification_note','last_updated'];
  const good=readinessFields.filter(k=>!empty(raw[k])).length;
  const readiness=Math.round(good*100/readinessFields.length);
  return { valid: errors.length===0, errors, warnings, readiness, type, name, id };
}

app.post('/api/admin/masterpage/validate-record', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const draft = req.body?.record || {};
    const { getSchemeData } = require('./services/schemeData');
    const all = await getSchemeData();
    const existingIds = new Set((all || []).map(x => String(x.id || x.scheme_id || '')).filter(Boolean));
    const result = masterPageValidateRecord(draft, { existingIds, publishing: false });
    res.json({ success: true, validation: result });
  } catch (err) {
    sendInternalServerError(res, err, 'MasterPage record validation failed');
  }
});

app.post('/api/admin/masterpage/publish-record', async (req, res) => {
  if (!requireAdminApi(req, res)) return;
  try {
    const incoming = req.body?.record && typeof req.body.record === 'object' ? req.body.record : null;
    if (!incoming) return res.status(400).json({ success:false, error:'Invalid record payload' });
    const normalizeTop = obj => {
      const out = {};
      for (const [key, value] of Object.entries(obj)) {
        if (key === 'id') continue;
        if (MASTERPAGE_BLOCKED_KEYS.has(String(key).toLowerCase())) return null;
        if (!MASTERPAGE_CREATE_FIELDS.has(key)) continue;
        out[key] = value;
      }
      return out;
    };
    const clean = normalizeTop(incoming);
    if (!clean) return res.status(400).json({ success:false, error:'Invalid protected field' });
    const schemesPath = path.join(__dirname, 'public', 'schemes.json');
    const servicesPath = path.join(__dirname, 'public', 'services.json');
    let schemes = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
    let services = JSON.parse(fs.readFileSync(servicesPath, 'utf8'));
    if (!Array.isArray(schemes.schemes)) schemes.schemes=[];
    if (!Array.isArray(services.services)) services.services=[];
    const all = [...schemes.schemes, ...services.services];
    const existingIds = new Set(all.map(x => String(x.id || x.scheme_id || '')).filter(Boolean));
    let id = String(incoming.id || '').trim();
    if (!id) {
      const prefix = String(clean.record_type || 'Scheme') === 'Service' ? 'CUSTOM-SERVICE-' : 'CUSTOM-SCHEME-';
      let n=1; do { id = `${prefix}${String(n).padStart(3,'0')}`; n+=1; } while(existingIds.has(id));
    }
    const record = { ...clean, id, record_type: clean.record_type || 'Scheme', last_updated: clean.last_updated || new Date().toISOString().slice(0,10), status: clean.status || 'Active' };
    const validation = masterPageValidateRecord(record, { existingIds, publishing: true });
    if (!validation.valid) return res.status(400).json({ success:false, error:'Validation failed', validation });
    const targetPath = record.record_type === 'Service' ? servicesPath : schemesPath;
    const targetData = record.record_type === 'Service' ? services : schemes;
    const collection = record.record_type === 'Service' ? targetData.services : targetData.schemes;
    const backupDir = path.join(__dirname, '.data', 'masterpage-backups');
    fs.mkdirSync(backupDir, { recursive:true });
    const stamp = new Date().toISOString().replace(/[:.]/g,'-');
    fs.copyFileSync(targetPath, path.join(backupDir, `${path.basename(targetPath,'.json')}_${stamp}.json`));
    collection.push(record);
    fs.writeFileSync(targetPath, JSON.stringify(targetData, null, 2), 'utf8');
    clearCache();
    res.json({ success:true, record, validation, backup:'masterpage-backups' });
  } catch (err) {
    sendInternalServerError(res, err, 'MasterPage record publish failed');
  }
});


/* ================================================================
   MASTERPAGE V10 CHANGE IMPACT / DELETE / UNDO
================================================================ */
function masterPageReadJson(filePath, fallback) { try { return JSON.parse(fs.readFileSync(filePath,'utf8')); } catch (_) { return fallback; } }
function masterPageTestFiles(){ const dirs=['test','tests','tools']; const out=[]; for(const dir of dirs){const base=path.join(__dirname,dir); if(!fs.existsSync(base)) continue; const walk=d=>{for(const name of fs.readdirSync(d)){const p=path.join(d,name); const st=fs.statSync(p); if(st.isDirectory()) walk(p); else if(/\.(js|json|md)$/.test(name)) out.push(p);}}; walk(base);} return out; }
function masterPageFindReferences(id,name){ const needles=[String(id||''),String(name||'')].filter(x=>x.length>=3).map(x=>x.toLowerCase()); const refs=[]; for(const f of masterPageTestFiles()){let t=''; try{t=fs.readFileSync(f,'utf8').toLowerCase();}catch(_){continue;} if(needles.some(n=>t.includes(n))) refs.push(path.relative(__dirname,f));} return refs.slice(0,20); }
function masterPageImpact({action='update',field='',record}){ const f=String(field||'').toLowerCase(); const refs=masterPageFindReferences(record.id,record.name); let severity=action==='delete'?'CRITICAL':'LOW'; if(action!=='delete'){ if(['calculation','benefits','funding_amount','central_assistance','subsidy','subsidy_percentage','margin_money','loan','loan_amount','max_limit','max_limit_value'].includes(f)) severity='HIGH'; else if(['application_process','application_process_hi','application_process_en','process_source','process_verification','process_verified_date','application_portal','official_portal','source_url','source_verification_note','last_updated'].includes(f)) severity='MEDIUM'; else if(f.includes('name')||f==='id'||f==='__record__') severity='HIGH'; }
  const impacts=[]; const tests=[]; if(action==='delete') impacts.push('The entire record will be removed from canonical data. Queries, benchmarks, comparisons or tests that refer to it may fail.'); else if(severity==='HIGH') impacts.push('This field can change user-facing answers, routing or numeric calculations for this record.'); else if(severity==='MEDIUM') impacts.push('This field can change process/source presentation and related regression expectations.'); else impacts.push('Low direct runtime impact is expected; verify the change after saving.'); if(refs.length) impacts.push(`${refs.length} project test/support files reference this record by ID or name.`);
  if(action==='delete'||f==='calculation'||severity==='HIGH') tests.push('npm test -- --runInBand','npm run benchmark:714','node test\\finalStressTest.js','node tools\\concurrency_certification.js'); if(action==='delete'||f.includes('process')||f.includes('portal')||f.includes('source')) tests.push('npm run test:exact-process','npm run test:golden'); if(f.includes('source')||f.includes('last_updated')) tests.push('npm run test:source-dates','npm run test:source-reconciliation'); if(!tests.length) tests.push('npm test -- --runInBand');
  return {severity,title:action==='delete'?`Delete ${record.name||record.id}`:`Review change to ${field}`,summary:action==='delete'?'Deletion can invalidate references and benchmark expectations. Review before proceeding.':`This is a ${severity.toLowerCase()}-risk change. Review the recommended tests before applying it.`,impacts,recommendedTests:[...new Set(tests)],dependents:refs}; }
app.post('/api/admin/masterpage/change-impact',async(req,res)=>{if(!requireAdminApi(req,res))return;try{const {action='update',id,field=''}=req.body||{};if(!id)return res.status(400).json({success:false,error:'Record id is required'});const {getSchemeData}=require('./services/schemeData');const all=await getSchemeData();const record=(all||[]).find(x=>String(x.id||x.scheme_id||'')===String(id));if(!record)return res.status(404).json({success:false,error:'Item not found'});return res.json({success:true,impact:masterPageImpact({action,field,record})});}catch(err){sendInternalServerError(res,err,'MasterPage change impact analysis failed');}});
const MASTERPAGE_CHANGE_LOG=path.join(__dirname,'.data','masterpage-backups','masterpage-change-log.json');
function masterPageLogChange(entry){fs.mkdirSync(path.dirname(MASTERPAGE_CHANGE_LOG),{recursive:true});const log=masterPageReadJson(MASTERPAGE_CHANGE_LOG,[]);log.push({...entry,at:new Date().toISOString()});fs.writeFileSync(MASTERPAGE_CHANGE_LOG,JSON.stringify(log,null,2),'utf8');}
app.delete('/api/admin/masterpage/delete-record/:id',async(req,res)=>{if(!requireAdminApi(req,res))return;try{const id=String(req.params.id||'');const schemesPath=path.join(__dirname,'public','schemes.json');const servicesPath=path.join(__dirname,'public','services.json');let targetPath=schemesPath;let data=masterPageReadJson(schemesPath,{schemes:[]});let key='schemes';let idx=(data.schemes||[]).findIndex(x=>String(x.id||x.scheme_id||'')===id);if(idx<0){targetPath=servicesPath;data=masterPageReadJson(servicesPath,{services:[]});key='services';idx=(data.services||[]).findIndex(x=>String(x.id||'')===id);}if(idx<0)return res.status(404).json({success:false,error:'Item not found'});const backupDir=path.join(__dirname,'.data','masterpage-backups');fs.mkdirSync(backupDir,{recursive:true});const stamp=new Date().toISOString().replace(/[:.]/g,'-');const backupPath=path.join(backupDir,`${path.basename(targetPath,'.json')}_before_delete_${stamp}.json`);fs.copyFileSync(targetPath,backupPath);data[key].splice(idx,1);fs.writeFileSync(targetPath,JSON.stringify(data,null,2),'utf8');clearCache();masterPageLogChange({action:'delete',id,file:targetPath,backupPath});res.json({success:true,id,backup:backupPath});}catch(err){sendInternalServerError(res,err,'MasterPage record delete failed');}});
app.post('/api/admin/masterpage/undo-latest',async(req,res)=>{if(!requireAdminApi(req,res))return;try{const log=masterPageReadJson(MASTERPAGE_CHANGE_LOG,[]);const last=log[log.length-1];if(!last)return res.status(400).json({success:false,error:'No reversible change found'});if(!last.backupPath||!fs.existsSync(last.backupPath))return res.status(400).json({success:false,error:'Latest backup is unavailable'});fs.copyFileSync(last.backupPath,last.file);clearCache();log.push({action:'undo',id:last.id,file:last.file,restoredFrom:last.backupPath,at:new Date().toISOString()});fs.writeFileSync(MASTERPAGE_CHANGE_LOG,JSON.stringify(log,null,2),'utf8');res.json({success:true,id:last.id,message:`Latest change for ${last.id||'record'} was undone using the stored backup.`});}catch(err){sendInternalServerError(res,err,'MasterPage undo failed');}});

/* ================================================================
   MAIN ROUTING
================================================================ */
const apiRouter = createApiRouter(getSchemeData);
app.use(apiRouter);

// ================================================================
// 🖼️ IMAGE UPLOAD FOR ADMIN EDITOR
// ================================================================
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp'
]);

function isSupportedImageBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (!ALLOWED_IMAGE_MIME_TYPES.has(String(mimeType || '').toLowerCase())) return false;

  const b = buffer;
  const isJpeg = b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47
    && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A;
  const isGif = b.subarray(0, 6).toString('ascii') === 'GIF87a' || b.subarray(0, 6).toString('ascii') === 'GIF89a';
  const isWebp = b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';

  if (mimeType === 'image/jpeg') return isJpeg;
  if (mimeType === 'image/png') return isPng;
  if (mimeType === 'image/gif') return isGif;
  if (mimeType === 'image/webp') return isWebp;
  return false;
}

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      return cb(new Error('Unsupported image type. Allowed: JPEG, PNG, GIF, WEBP.'));
    }
    cb(null, true);
  }
});

function uploadImageMiddleware(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message || 'Invalid image upload.' });
    }
    next();
  });
}

function requireAdminApiMiddleware(req, res, next) {
  if (!requireAdminApi(req, res)) return;
  next();
}

function bufferToBase64(buffer, mimeType) {
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}

app.post('/api/admin/scheme/:id/field/:fieldName/upload', 
  requireAdminApiMiddleware,
  uploadImageMiddleware, 
  async (req, res) => {
    try {
      const { id, fieldName } = req.params;
      if (!ADMIN_UPLOAD_FIELDS.has(String(fieldName || ''))) {
        return res.status(400).json({ success: false, error: 'Image field is not editable through the upload API' });
      }
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No image file uploaded' });
      }

      const schemesPath = path.join(__dirname, 'public', 'schemes.json');
      const servicesPath = path.join(__dirname, 'public', 'services.json');

      let data = { schemes: [] };
      try { data = JSON.parse(fs.readFileSync(schemesPath, 'utf8')); } catch (e) {}
      if (!data.schemes) data.schemes = [];

      let index = data.schemes.findIndex(s => s.id === id || s.scheme_id === id);
      let isService = false;
      let targetData = data;

      if (index === -1) {
        let svcData = { services: [] };
        try { svcData = JSON.parse(fs.readFileSync(servicesPath, 'utf8')); } catch (e) {}
        if (!svcData.services) svcData.services = [];
        index = svcData.services.findIndex(s => s.id === id);
        if (index !== -1) {
          isService = true;
          targetData = svcData;
        }
      }

      if (index === -1) {
        return res.status(404).json({ success: false, error: 'Item not found' });
      }

      const item = targetData.schemes ? targetData.schemes[index] : targetData.services[index];
      const fileBuffer = req.file.buffer;
      const mimeType = String(req.file.mimetype || '').toLowerCase();
      if (!isSupportedImageBuffer(fileBuffer, mimeType)) {
        return res.status(400).json({ success: false, error: 'Invalid or mismatched image content.' });
      }
      const base64 = bufferToBase64(fileBuffer, mimeType);

      const processedImages = processImages(
        [{ title: 'Uploaded Image', url: base64 }],
        id,
        '/uploads/schemes/'
      );

      if (!processedImages || processedImages.length === 0) {
        return res.status(500).json({ success: false, error: 'Failed to process image' });
      }

      const imageUrl = processedImages[0].url;

      if (fieldName === 'image_url') {
        item[fieldName] = imageUrl;
      } else if (fieldName === 'images') {
        if (!Array.isArray(item.images)) item.images = [];
        item.images.push({ title: 'Uploaded Image', url: imageUrl });
      } else {
        item[fieldName] = imageUrl;
      }

      const targetPath = isService ? servicesPath : schemesPath;
      fs.writeFileSync(targetPath, JSON.stringify(targetData, null, 2), 'utf8');

      const { clearCache } = require('./services/schemeData');
      clearCache();

      res.json({ 
        success: true, 
        message: 'Image uploaded and field updated',
        updatedValue: item[fieldName],
        imageUrl: imageUrl
      });

    } catch (err) {
      console.error('Image upload error:', err);
      sendInternalServerError(res, err);
    }
  }
);

// ================================================================
// 📁 FILE UPLOAD ROUTE – /ask-file
// ================================================================
app.post('/ask-file', async (req, res) => {
    try {
        const { question, fileContent, fileName, sessionId = "default" } = req.body;
        if (!fileContent) {
            return res.status(400).json({ success: false, error: "No file content provided." });
        }

        const fullQuestion = question || "Analyze this file and suggest the best suitable scheme.";
        const combinedPrompt = `File Name: ${fileName || 'uploaded file'}\nContent:\n${fileContent.substring(0, 8000)}\n\nUser Question: ${fullQuestion}`;

        req.body.question = combinedPrompt;
        req.body.sessionId = sessionId;
        // Forward to the api router's /ask-direct handler
        // We need to call the handler from the router. Since we have apiRouter, we can't easily call it.
        // We'll just return a simplified response for now.
        res.json({
            success: true,
            reply: `📄 **File Analysis:** ${fileName || 'Uploaded file'}\n\nI have received your file. Please ask a specific question about it.`,
            mode: 'file_upload'
        });

    } catch (err) {
        console.error("FILE UPLOAD ERROR:", err);
        sendInternalServerError(res, err);
    }
});

// ================================================================
// 🧠 SMART PDF INGEST
// ================================================================
app.post('/api/admin/extract-pdf', async (req, res) => {
    try {
        const { fileName, pdfText } = req.body;
        if (!requireAdminApi(req, res)) return;

        if (!pdfText || pdfText.length < 50) {
            return res.status(400).json({ success: false, error: "PDF Text too short or empty." });
        }

        console.log(`📄 Admin: Processing PDF "${fileName}" (${pdfText.length} chars)`);

        if (!envTrue(process.env.AI_ENABLED)) {
            return res.status(503).json({ success: false, error: 'AI is disabled. Enable an AI provider before using PDF extraction.' });
        }
        if (!groqClient) {
            return res.status(503).json({ success: false, error: 'Configured PDF extraction provider is unavailable or not configured.' });
        }
        const client = groqClient;

        const prompt = `
आप एक Expert Data Extractor हैं। नीचे PDF Text को पढ़ें और सिर्फ VALID JSON लौटाएँ।

🔹 **Extract the following fields from the given text. Return JSON only.**

Fields:
- name (string): Scheme name in English
- name_hi (string): Scheme name in Hindi (if available)
- scheme_code (string): e.g., TECH-001 (if given, else generate)
- category (string): e.g., Technology Upgradation, Credit, Infrastructure, Marketing
- department (string): Department name (e.g., MSME, Handloom, Textile)
- state (string): State (default "Uttar Pradesh")
- objective (string): Short objective (max 2-3 lines)
- description (string): Full description (paragraph)
- eligibility (array of strings): Eligibility criteria points
- benefits (array of strings): Benefits list (English)
- benefits_hi (string): Benefits in Hindi (if available)
- applicant_type (array): Who can apply? e.g., ["Farmers", "Unemployed Youth", "Women", "SHG"]
- activities_covered (array): e.g., ["Mulberry Plantation", "Silkworm Rearing", "Reeling", "Spinning"]
- subsidy_details (string): Full subsidy description with rates, caps, conditions
- central_assistance (string): Central govt support details (e.g., CSB)
- training_details (string): Training eligibility, duration, stipend, venue
- project_example (string): A sample project scenario with investment and benefits
- application_channels (array): Where to apply? e.g., ["DIC", "Bank", "Nivesh Mitra Portal"]
- policy_linkage (string): Other policies linked (e.g., Textile & Garmenting Policy 2022)
- funding_amount (number): Total budget/corpus in Crores
- subsidy_percentage (number): Subsidy percentage (if any)
- loan_amount (number): Maximum loan amount in Lakhs
- repayment_tenure (string): e.g., "60 months" or "5 years"
- launch_date (string): YYYY-MM-DD or DD-MMM-YY
- application_deadline (string): YYYY-MM-DD
- status (string): "active" or "inactive"
- target_beneficiaries (array): e.g., ["SC", "ST", "OBC", "Women"]
- sector (array): e.g., ["Manufacturing", "Services", "Agriculture"]
- scheme_type (string): "credit", "subsidy", "infrastructure", etc.
- required_documents (array): list of documents
- application_process (string): step-by-step process
- contact_info (string): phone/email/helpline
- official_portal (string): URL
- keywords (array): relevant keywords for search
- colloquial_searches (array): Hinglish/alternate terms
- age_min (number): minimum age
- age_max (number): maximum age
- education_req (string): education requirement, if any
- relaxations (string): special relaxations
- rejection_criteria (string): reasons for rejection
- last_updated (string): ISO date (auto-set)

⚠️ **Important Instructions:**
- अगर कोई फील्ड न मिले तो null डालें या [] (arrays के लिए)।
- सिर्फ VALID JSON लौटाएँ, कोई Extra Text नहीं।
- Eligibility, Benefits, Applicant Types, Activities, Documents, Application Channels, Target Beneficiaries, Sector को Array में डालें।
- संभव हो तो numeric values को number में डालें (जैसे subsidy_percentage: 25).

PDF Text:
${pdfText.substring(0, 8000)}
        `;

        const completion = await client.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: [
                { role: "system", content: "You are a JSON data extractor. Return ONLY valid JSON. Never add extra text or explanations." },
                { role: "user", content: prompt }
            ],
            temperature: 0.2,
            max_tokens: 2000,
            response_format: { type: "json_object" }
        });

        const rawJson = completion.choices[0]?.message?.content || "{}";
        const data = JSON.parse(rawJson);

        if (!data.name) {
            throw new Error("AI ने Scheme Name Extract नहीं किया। कृपया PDF चेक करें।");
        }

        const schemesPath = path.join(__dirname, "public", "schemes.json");
        let schemesData = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
        if (!schemesData.schemes) schemesData = { schemes: [] };

        const exactMatch = schemesData.schemes.find(s => 
            s.name?.toLowerCase() === data.name.toLowerCase()
        );

        const similarSchemes = schemesData.schemes.filter(s => {
            if (s.id === exactMatch?.id) return false;
            const nameWords = data.name.toLowerCase().split(' ');
            const sNameWords = s.name.toLowerCase().split(' ');
            const matchCount = nameWords.filter(w => 
                w.length > 3 && sNameWords.some(sw => sw.includes(w) || w.includes(sw))
            ).length;
            const keywords = data.keywords || [];
            const sKeywords = s.keywords || [];
            const keywordMatch = keywords.some(kw => 
                sKeywords.some(sk => sk.toLowerCase().includes(kw.toLowerCase()) || kw.toLowerCase().includes(sk.toLowerCase()))
            );
            return matchCount >= 2 || keywordMatch;
        });

        if (!data.last_updated) data.last_updated = new Date().toISOString();

        res.json({ 
            success: true, 
            data,
            exactMatch: exactMatch || null,
            similarSchemes: similarSchemes || [],
            allSchemes: schemesData.schemes
        });

    } catch (error) {
        console.error("EXTRACT ERROR:", error);
        sendInternalServerError(res, error);
    }
});

app.post('/api/admin/save-scheme', async (req, res) => {
    try {
      if (!requireAdminApi(req, res)) return;

        const { schemeData, mode = 'add', targetId = null } = req.body;
        if (!schemeData || !schemeData.name) {
            return res.status(400).json({ success: false, error: 'Invalid scheme data' });
        }

        const schemesPath = path.join(__dirname, 'public', 'schemes.json');
        let data = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
        if (!data.schemes) data = { schemes: [] };

        const normalizedData = {
            ...schemeData,
            id: schemeData.id || (mode === 'update' && targetId ? targetId : `SCHEME-${Date.now()}`),
            name: schemeData.name,
            name_hi: schemeData.name_hi || '',
            category: schemeData.category || 'General',
            department: schemeData.department || 'Government',
            status: schemeData.status || 'active',
            last_updated: new Date().toISOString()
        };

        if (mode === 'update' && targetId) {
            const index = data.schemes.findIndex(s => s.id === targetId);
            if (index === -1) {
                return res.status(404).json({ success: false, error: 'Scheme not found' });
            }
            data.schemes[index] = { ...data.schemes[index], ...normalizedData, id: targetId };
        } else {
            data.schemes.push(normalizedData);
        }

        fs.writeFileSync(schemesPath, JSON.stringify(data, null, 2), 'utf8');
      masterPageLogChange({action:'update',id,field:fieldName,file:schemesPath,backupPath:path.join(backupDir, `schemes_field_${stamp}.json`)});
        clearCache();
        res.json({ success: true, scheme: normalizedData });
    } catch (error) {
        console.error('SAVE SCHEME ERROR:', error);
        sendInternalServerError(res, error);
    }
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "Index.html"));
});

app.use((req, res) => {
  res.status(404).json({ success: false, error: "Route Not Found", path: req.originalUrl });
});

async function startApp() {
  await initializeStorage();

  // Local GGUF Llama-3.2-3B is the configured AI provider.
  // Loading is attempted once at startup; a missing model never blocks the deterministic engine.
  if (USE_LLAMA32) {
    await initLocalAI();
    const llamaStatus = getLocalAIStatus();
    console.log(`🧠 Local Llama-3.2-3B: ${llamaStatus.loaded ? 'LOADED ✅' : 'NOT LOADED ⚠️'}`);
    console.log(`📦 GGUF Path: ${llamaStatus.modelPath}`);
  }

  const uploadsDir = path.join(__dirname, 'public', 'uploads', 'schemes');
  ensureDirectoryExists(uploadsDir);

  const server = app.listen(PORT, async () => {
    try {
      const startupSummary = await getStartupSummary();
      console.log("====================================");
      console.log("🤖 UP AI Advisor Started");
      console.log(`🌐 http://localhost:${PORT}`);
      console.log(`📂 Schemes Loaded: ${startupSummary.schemeCount}`);
      console.log(`📁 Images Upload Path: ${uploadsDir}`);
      if (!USE_LLAMA32) {
        console.log(`🧠 Ollama Model: ${OLLAMA_MODEL}`);
        console.log(`🔗 Ollama URL: ${OLLAMA_URL}`);
      }
      console.log(`⏱️ Cache TTL: ${CACHE_TIME / 1000}s`);
      console.log("====================================");
      if (USE_LLAMA32 && String(process.env.LOCAL_GGUF_PRELOAD_ON_START || 'true').toLowerCase() === 'true') {
        warmupLocalGGUF().then((result) => {
          console.log(`[AI GGUF] preload complete model=${result.model} latencyMs=${result.latencyMs}`);
        }).catch((error) => {
          console.warn('[AI GGUF] preload failed:', error.message);
        });
      }
      if (USE_OLLAMA && String(process.env.OLLAMA_WARMUP_ON_START || 'true').toLowerCase() === 'true') {
        warmupOllama().then((result) => {
          console.log(`[AI Ollama] warmup complete model=${result.model} latencyMs=${result.latencyMs} keepAlive=${result.keepAlive}`);
        }).catch((error) => {
          console.warn('[AI Ollama] warmup failed:', error.message);
        });
      }
    } catch (error) {
      console.error("Startup summary error:", error.message);
    }
  });

  function shutdown(signal) {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      console.log("Server closed.");
      await storage.clear();
      process.exit(0);
    });
    setTimeout(() => {
      console.error("Force shutdown.");
      process.exit(1);
    }, 10000);
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`⚠️ Port ${PORT} is already in use. Existing server is likely still running.`);
      process.exit(1);
    } else {
      console.error('Server error:', err);
      process.exit(1);
    }
  });

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

startApp();