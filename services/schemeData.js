const fs = require("fs").promises; // 🔥 Async file read
const path = require("path");

let SCHEME_ONLY_CACHE = [];
let SERVICE_ONLY_CACHE = [];
let COMBINED_CACHE = []; // For backward compatibility
let BUSINESS_RULES_CACHE = {};

let LAST_LOAD = 0;
let LAST_FILE_MTIME = 0;
let CACHE_LOCK = false; // Backward-compatible status flag
let CACHE_LOAD_PROMISE = null; // Shared in-flight load promise

const CACHE_TIME = parseInt(process.env.CACHE_TIME || String(5 * 60 * 1000), 10);
const SCHEMES_PATH = path.join(__dirname, "..", "public", "schemes.json");
const SERVICES_PATH = path.join(__dirname, "..", "public", "services.json");

/**
 * Safe JSON parse with error handling
 */
function safeParseJSON(data, fallback = null) {
    try {
        return JSON.parse(data);
    } catch (err) {
        console.error("JSON Parse Error:", err.message);
        return fallback;
    }
}

/**
 * Load schemes and services from disk (Async)
 */
async function getFileMTime(filePath) {
    try {
        const stat = await fs.stat(filePath);
        return stat.mtimeMs || 0;
    } catch (err) {
        return 0;
    }
}

async function loadDataFromDisk() {
    let schemeData = [];
    let serviceData = [];

    try {
        // 1. Schemes
        const schemesExists = await fs.access(SCHEMES_PATH).then(() => true).catch(() => false);
        if (schemesExists) {
            const rawData = await fs.readFile(SCHEMES_PATH, "utf8");
            const jsonData = safeParseJSON(rawData, null);
            if (jsonData && jsonData.schemes && Array.isArray(jsonData.schemes)) {
                schemeData = jsonData.schemes;
                BUSINESS_RULES_CACHE = (jsonData.business_rules && typeof jsonData.business_rules === 'object') ? jsonData.business_rules : {};
            } else if (Array.isArray(jsonData)) {
                schemeData = jsonData;
                BUSINESS_RULES_CACHE = {};
            }
        }

        // 2. Services
        const servicesExists = await fs.access(SERVICES_PATH).then(() => true).catch(() => false);
        if (servicesExists) {
            const rawServices = await fs.readFile(SERVICES_PATH, "utf8");
            const jsonData = safeParseJSON(rawServices, null);
            if (jsonData && jsonData.services && Array.isArray(jsonData.services)) {
                // Add the _isService flag during loading itself.
                serviceData = jsonData.services.map(s => ({ ...s, _isService: true }));
            }
        }
    } catch (err) {
        console.error("Error loading data from disk:", err.message);
        return null; // Return null on error
    }

    return { schemes: schemeData, services: serviceData };
}

/**
 * Get separated scheme and service data – async with cache
 */
async function loadAndCacheData(forceRefresh = false) {
    const now = Date.now();
    const schemesMTime = await getFileMTime(SCHEMES_PATH);
    const servicesMTime = await getFileMTime(SERVICES_PATH);
    const latestMTime = Math.max(schemesMTime, servicesMTime);
    const shouldReload = forceRefresh || COMBINED_CACHE.length === 0 || (now - LAST_LOAD) > CACHE_TIME || (latestMTime > 0 && latestMTime > LAST_FILE_MTIME);

    // अगर forceRefresh है या Cache expired है, तो reload करें
    if (shouldReload) {
        // अगर पहले से कोई लोड चल रहा है, तो wait करें
        if (CACHE_LOAD_PROMISE) {
            await CACHE_LOAD_PROMISE;
            return;
        }

        CACHE_LOCK = true;
        CACHE_LOAD_PROMISE = (async () => {
          try {
            console.log("🔄 Reloading schemes from disk...");
            const loadedData = await loadDataFromDisk();
            if (loadedData) {
                SCHEME_ONLY_CACHE = loadedData.schemes || [];
                SERVICE_ONLY_CACHE = loadedData.services || [];
                COMBINED_CACHE = [...SCHEME_ONLY_CACHE, ...SERVICE_ONLY_CACHE];
                LAST_LOAD = now;
                LAST_FILE_MTIME = latestMTime;
                console.log(`✅ Loaded ${SCHEME_ONLY_CACHE.length} schemes and ${SERVICE_ONLY_CACHE.length} services.`);
            } else {
                console.warn("⚠️ Loaded empty data, keeping existing cache.");
            }
          } catch (err) {
            console.error("❌ Failed to reload schemes:", err.message);
          } finally {
            CACHE_LOCK = false;
          }
        })();
        try {
          await CACHE_LOAD_PROMISE;
        } finally {
          CACHE_LOAD_PROMISE = null;
        }
    }
}

async function getSchemes(forceRefresh = false) {
    await loadAndCacheData(forceRefresh);
    return SCHEME_ONLY_CACHE;
}

async function getServices(forceRefresh = false) {
    await loadAndCacheData(forceRefresh);
    return SERVICE_ONLY_CACHE;
}

/**
 * @deprecated Use getSchemes() or getServices() instead.
 * This function returns the combined array for backward compatibility.
 */
async function getSchemeData(forceRefresh = false) {
    await loadAndCacheData(forceRefresh);
    return COMBINED_CACHE;
}

async function getStartupSummary() {
    const schemes = await getSchemes();
    const services = await getServices();
    return {
        schemeCount: schemes.length + services.length, // Combined count for startup summary
        loadedAt: LAST_LOAD || null
    };
}

function clearCache() {
    SCHEME_ONLY_CACHE = [];
    BUSINESS_RULES_CACHE = {};
    SERVICE_ONLY_CACHE = [];
    COMBINED_CACHE = [];
    LAST_LOAD = 0;
    console.log("🧹 Scheme and Service cache cleared.");
}

module.exports = {
    getSchemes,          // ✅ NEW: Returns only schemes
    getServices,         // ✅ NEW: Returns only services
    getSchemeData,       // Kept for backward compatibility (returns combined list)
    clearCache,          // Admin refresh ke liye
    getStartupSummary,   // For server-improved.js startup log
    getBusinessRules: async function getBusinessRules(forceRefresh = false) {
        await loadAndCacheData(forceRefresh);
        return BUSINESS_RULES_CACHE;
    }
};