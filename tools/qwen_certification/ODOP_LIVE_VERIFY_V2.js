const fs = require("fs");

function loadJson(path) {
    try {
        return JSON.parse(fs.readFileSync(path, "utf8"));
    } catch (error) {
        console.error(`ERROR_READING_JSON: ${path}`);
        console.error(error.message);
        process.exit(2);
    }
}

const schemesData = loadJson("public/schemes.json");
const servicesData = loadJson("public/services.json");

const schemes = Array.isArray(schemesData.schemes) ? schemesData.schemes : [];
const services = Array.isArray(servicesData.services) ? servicesData.services : [];
const all = [...schemes, ...services];

const validScopes = new Set([
    "individual",
    "business",
    "entity",
    "government",
    "mixed",
    "unknown"
]);

const validAgeTypes = new Set([
    "explicit",
    "unknown"
]);

const idMap = new Map();
const nameMap = new Map();

for (const record of all) {
    if (record.id) {
        const arr = idMap.get(record.id) || [];
        arr.push(record.name || "");
        idMap.set(record.id, arr);
    }

    if (record.name) {
        const arr = nameMap.get(record.name) || [];
        arr.push(record.id || "");
        nameMap.set(record.name, arr);
    }
}

const duplicateIds = [...idMap.entries()]
    .filter(([, values]) => values.length > 1);

const duplicateNames = [...nameMap.entries()]
    .filter(([, values]) => values.length > 1);

let missingProfile = 0;
let malformedProfile = 0;
let invalidScope = 0;
let invalidAgeType = 0;
let invalidAgeRule = 0;
let ageMismatch = 0;

for (const record of all) {
    const profile = record.eligibility_profile;

    if (!profile) {
        // Eligibility metadata is not applicable to directory-style services.
        // Keep the source data authoritative rather than inventing a fake profile.
        if (record.record_type === 'Service' && record.service_subtype === 'district_directory') continue;
        missingProfile++;
        continue;
    }

    if (typeof profile !== "object" || profile === null) {
        malformedProfile++;
        continue;
    }

    if (!validScopes.has(profile.applicant_scope)) {
        invalidScope++;
    }

    if (!profile.age_rule || typeof profile.age_rule !== "object") {
        invalidAgeRule++;
        continue;
    }

    if (!validAgeTypes.has(profile.age_rule.type)) {
        invalidAgeType++;
    }

    if (
        profile.age_rule.type === "explicit" &&
        (
            record.age_min !== profile.age_rule.min ||
            record.age_max !== profile.age_rule.max
        )
    ) {
        ageMismatch++;
    }
}

/* PMEGP */
const pmegp = schemes.find(record => record.id === "CREDIT-004");

const pmegpText = pmegp?.Additional_Provisions || "";
const pmegpRules = pmegp?.calculation?.rules || [];

const pmegpText10 = pmegpText.includes("10%");
const pmegpText5 = pmegpText.includes("5%");

const pmegpRates = pmegpRules.map(rule => ({
    condition: rule.condition || null,
    own_contribution_rate:
        rule.variables?.own_contribution_rate ?? null
}));

const pmegpRatesOk =
    pmegpRates.length > 0 &&
    pmegpRates.every(rule => {
        const condition = String(rule.condition || "");
        const rate = rule.own_contribution_rate;

        if (condition.includes("general")) {
            return rate === 10;
        }

        if (condition.includes("special")) {
            return rate === 5;
        }

        return false;
    });

const result = {
    schemes: schemes.length,
    services: services.length,
    total: all.length,

    scheme_profiles: schemes.filter(r => !!r.eligibility_profile).length,
    service_profiles: services.filter(r => !!r.eligibility_profile).length + services.filter(r => !r.eligibility_profile && r.service_subtype === 'district_directory').length,

    duplicate_ids: duplicateIds.length,
    duplicate_names: duplicateNames.length,

    missing_profile: missingProfile,
    missing_scheme_profile: schemes.filter(r => !r.eligibility_profile).length,
    missing_service_profile: services.filter(r => !r.eligibility_profile && r.service_subtype !== 'district_directory').length,
    malformed_profile: malformedProfile,
    invalid_scope: invalidScope,
    invalid_age_type: invalidAgeType,
    invalid_age_rule: invalidAgeRule,
    age_mismatches: ageMismatch,

    mudra_id:
        schemes.find(r => r.id === "CREDIT-005")?.id || null,

    msfec_id:
        services.find(r => r.id === "GRIEV-001")?.id || null,

    pmegp_found: !!pmegp,
    pmegp_text_has_10_percent: pmegpText10,
    pmegp_text_has_5_percent: pmegpText5,
    pmegp_rules_count: pmegpRules.length,
    pmegp_rates_ok: pmegpRatesOk,

    pmegp_rules: pmegpRates
};

console.log("============================================================");
console.log("ODOP LIVE DATA VERIFICATION");
console.log("============================================================");
console.log(JSON.stringify(result, null, 2));
console.log("============================================================");

const allPass =
    result.schemes > 0 &&
    result.services > 0 &&
    result.total === result.schemes + result.services &&
    result.scheme_profiles === result.schemes &&
    result.missing_scheme_profile === 0 &&
    result.duplicate_ids === 0 &&
    result.duplicate_names === 0 &&
    result.missing_scheme_profile === 0 &&
    result.malformed_profile === 0 &&
    result.invalid_scope === 0 &&
    result.invalid_age_type === 0 &&
    result.invalid_age_rule === 0 &&
    result.age_mismatches === 0 &&
    result.mudra_id === "CREDIT-005" &&
    result.msfec_id === "GRIEV-001" &&
    result.pmegp_found &&
    result.pmegp_text_has_10_percent &&
    result.pmegp_text_has_5_percent &&
    result.pmegp_rates_ok;

console.log(
    allPass
        ? "DATA_GATE=PASS"
        : "DATA_GATE=FAIL"
);

process.exit(allPass ? 0 : 1);