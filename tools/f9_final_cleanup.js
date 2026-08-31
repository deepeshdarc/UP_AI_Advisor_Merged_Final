'use strict';

const fs = require('fs');

const target = 'services\\mainHandler.js';
const backup = 'services\\mainHandler.js.f9_final_cleanup_backup';

let s = fs.readFileSync(target, 'utf8');

if (!fs.existsSync(backup)) {
    fs.copyFileSync(target, backup);
    console.log('BACKUP CREATED:', backup);
}

/*
 * Remove temporary debug instrumentation inserted during diagnosis.
 */
s = s.replace(
    /\s*console\.log\("### F9 EARLY GUARD ENTERED ###".*?\);\r?\n/g,
    '\n'
);

s = s.replace(
    /\s*console\.log\("### F9 VALUES ###".*?\);\r?\n/g,
    '\n'
);

/*
 * Replace the entire early F9 URL section with one deterministic,
 * fail-closed guard.
 */
const startMarker = '// F9 EARLY URL HARD STOP';
const endMarker = '    const validatedMultiIntentResult = await executeValidatedMultiIntentPlan';

const start = s.indexOf(startMarker);
const end = s.indexOf(endMarker, start);

if (start < 0 || end < 0) {
    console.error('F9 EARLY BLOCK NOT FOUND');
    process.exit(1);
}

const replacement = `// F9 EARLY URL HARD STOP
// URLs must never create or inherit a scheme/service identity unless the
// user explicitly names a canonical JSON identity in the same turn.
const f9UrlProceduralOnly = (() => {
    const text = String(question || '').normalize('NFKC').trim();

    if (!/https?:\\/\\//i.test(text)) return false;

    const withoutUrls = text
        .replace(/https?:\\/\\/\\S+/gi, ' ')
        .replace(/[()[\\\\]{}.,:;!?]/g, ' ')
        .replace(/\\s+/g, ' ')
        .trim()
        .toLowerCase();

    const genericWords = new Set([
        'visit','the','official','portal','website','url','link','please',
        'see','this','that','is','at','on','from','to','for','me',
        'mein','par','pe','site','open','go','check'
    ]);

    if (!withoutUrls) return true;

    const tokens = withoutUrls.split(/\\s+/).filter(Boolean);

    return tokens.length > 0 &&
        tokens.every(token => genericWords.has(token));
})();

if (
    f9UrlProceduralOnly &&
    !nluResult.entities?.entity_id &&
    !nluResult.entities?.scheme_name &&
    !nluResult.entities?.service_name
) {
    nluResult.entities = {
        ...(nluResult.entities || {})
    };

    delete nluResult.entities.entity_id;
    delete nluResult.entities.scheme_id;
    delete nluResult.entities.scheme_name;
    delete nluResult.entities.service_name;
    delete nluResult.entities.record_type;
    delete nluResult.entities.scheme_candidates;
    delete nluResult.entities.candidates;
    delete nluResult.entities.ambiguous_candidates;
    delete nluResult.entities.ambiguous_candidate_records;

    nluResult.intent = 'ASK_PORTAL';

    nluResult.plan = {
        ...(nluResult.plan || {}),
        slots: {
            ...(nluResult.plan?.slots || {}),
            entity: null,
            entity_name: null,
            requested_output: 'portal'
        },
        intents: ['ASK_PORTAL'],
        multiIntent: false
    };

    return {
        reply: lang === 'hi'
            ? 'इस URL से कोई विशिष्ट योजना या सेवा स्पष्ट रूप से निर्धारित नहीं होती। कृपया योजना या सेवा का नाम बताइए।'
            : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
        mode: 'clarification_needed',
        score: 90,
        grounded: false,
        sourceAuthority: 'non-factual/system response',
        updatedContext
    };
}

`;

s = s.slice(0, start) + replacement + s.slice(end);

fs.writeFileSync(target, s, 'utf8');

console.log('PATCHED: F9 early URL hard-stop');
console.log('REMOVED: temporary debug instrumentation');
console.log('F9 FINAL CLEANUP COMPLETED');
console.log('Target:', target);
console.log('Backup:', backup);