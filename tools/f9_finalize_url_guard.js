'use strict';

const fs = require('fs');

const target = 'services/mainHandler.js';
const backup = 'services/mainHandler.js.f9_FINAL_CLEAN_BACKUP';

const source = fs.readFileSync(target, 'utf8');

// ------------------------------------------------------------
// 1. Backup
// ------------------------------------------------------------
fs.copyFileSync(target, backup);
console.log(`BACKUP CREATED: ${backup}`);

// ------------------------------------------------------------
// 2. Remove temporary/debug console lines created during F9 work
// ------------------------------------------------------------
let s = source;

s = s
    .split(/\r?\n/)
    .filter(line =>
        !line.includes('### F9 EARLY GUARD ENTERED ###') &&
        !line.includes('### F9 VALUES ###')
    )
    .join('\n');

console.log('REMOVED: temporary F9 debug console lines');

// ------------------------------------------------------------
// 3. Ensure there is exactly ONE early F9 guard.
//    Insert BEFORE questionUnderstanding is created.
// ------------------------------------------------------------
const marker = '    const questionUnderstanding = context.context?.questionUnderstanding || await understandQuestion(';

const guardStart = '    // F9 FINAL URL IDENTITY GATE';

if (!s.includes(marker)) {
    throw new Error('MARKER NOT FOUND: questionUnderstanding initialization');
}

// Remove previously inserted FINAL CLEAN gate if script is accidentally rerun.
const start = s.indexOf(guardStart);
if (start !== -1) {
    const endMarker = marker;
    const end = s.indexOf(endMarker, start);

    if (end === -1) {
        throw new Error('Existing F9 FINAL gate found, but insertion marker could not be located.');
    }

    s = s.slice(0, start) + s.slice(end);
    console.log('REMOVED: previous F9 FINAL URL IDENTITY GATE');
}

// Re-check insertion marker after cleanup.
const insertAt = s.indexOf(marker);
if (insertAt === -1) {
    throw new Error('QUESTION UNDERSTANDING INSERTION MARKER NOT FOUND');
}

const finalGuard = `
    // F9 FINAL URL IDENTITY GATE
    // ------------------------------------------------------------
    // A URL may contain words that accidentally resemble searchable
    // records. URL text itself is NEVER treated as scheme/service
    // identity.
    //
    // Only an identity explicitly present in the non-URL portion of
    // the current user question can authorize entity resolution.
    //
    // Examples:
    //   "Visit the official portal: https://www.kviconline.gov.in"
    //       => NO entity
    //
    //   "https://www.kviconline.gov.in"
    //       => NO entity
    //
    //   "PMEGP official portal: https://www.kviconline.gov.in"
    //       => PMEGP remains resolvable
    // ------------------------------------------------------------
    const f9FinalUrlPresent = /https?:\\\\/\\\\/[^\\\\s<>()]+/i.test(String(question || ''));

    if (f9FinalUrlPresent) {
        const f9FinalQuestionText = String(question || '')
            .normalize('NFKC');

        const f9FinalWithoutUrls = f9FinalQuestionText
            .replace(/https?:\\\\/\\\\/[^\\\\s<>()]+/gi, ' ')
            .replace(/[()[\\\\]{}.,:;!?]/g, ' ')
            .replace(/\\\\s+/g, ' ')
            .trim()
            .toLowerCase();

        const f9FinalNormalizeIdentity = value => String(value || '')
            .normalize('NFKC')
            .toLowerCase()
            .replace(/[_-]+/g, ' ')
            .replace(/\\\\s+/g, ' ')
            .trim();

        const f9FinalGeneric = new Set([
            'visit','the','official','portal','website','url','link',
            'please','see','this','that','is','at','on','from','to',
            'for','me','mein','par','pe','site','open','go','check',
            'official portal','official website','official url'
        ]);

        const f9FinalIdentityValues = (context.allSchemes || [])
            .flatMap(r => [
                r?.id,
                r?.short_name,
                r?.name,
                r?.name_hi,
                ...(Array.isArray(r?.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r?.typo_variants) ? r.typo_variants : [])
            ])
            .filter(Boolean)
            .map(f9FinalNormalizeIdentity)
            .filter(v => v && v.length >= 3);

        const f9FinalExplicitIdentity = f9FinalIdentityValues.some(identity => {
            if (f9FinalGeneric.has(identity)) return false;

            // Exact multi-word identity.
            if (f9FinalWithoutUrls.includes(identity)) return true;

            // Explicit short/acronym/ID identity.
            const tokens = identity.split(/\\\\s+/).filter(Boolean);
            if (tokens.length === 1 && identity.length >= 4) {
                return f9FinalWithoutUrls
                    .split(/\\\\s+/)
                    .filter(Boolean)
                    .includes(identity);
            }

            return false;
        });

        if (!f9FinalExplicitIdentity) {
            return {
                reply: lang === 'hi'
                    ? 'इस URL से किसी विशिष्ट योजना या सेवा की पहचान नहीं हो रही है। कृपया योजना/सेवा का नाम बताइए।'
                    : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
                mode: 'clarification_needed',
                score: 100,
                grounded: false,
                sourceAuthority: 'non-factual/system response',
                updatedContext: {}
            };
        }
    }

`;

s = s.slice(0, insertAt) + finalGuard + s.slice(insertAt);

console.log('PATCHED: F9 FINAL URL IDENTITY GATE');
console.log('POSITION: before questionUnderstanding');
console.log('POLICY: URL alone can never create scheme/service identity');

// ------------------------------------------------------------
// 4. Sanity count for remaining F9 declarations.
//    This is informational only.
// ------------------------------------------------------------
const declarationCount =
    (s.match(/const\\s+f9UrlProceduralOnly\\s*=|const\\s+f9FinalUrlPresent\\s*=/g) || []).length;

console.log(`F9 URL DECLARATION CHECK: ${declarationCount} matching declaration(s)`);

// ------------------------------------------------------------
// 5. Write
// ------------------------------------------------------------
fs.writeFileSync(target, s, 'utf8');

console.log('F9 FINAL URL GUARD COMPLETED');
console.log(`Target: ${target}`);
console.log(`Backup: ${backup}`);