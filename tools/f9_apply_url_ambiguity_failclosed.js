'use strict';

const fs = require('fs');

const file = 'services/mainHandler.js';
const backup = file + '.f9_url_ambiguity_backup';

const src = fs.readFileSync(file, 'utf8');

if (src.includes('F9 URL AMBIGUITY FAIL-CLOSED GUARD')) {
    console.log('F9 URL AMBIGUITY GUARD ALREADY PRESENT');
    process.exit(0);
}

const marker =
`    // Resolve true ambiguity before later intent/fallback layers can hijack a
    // generic fragment. The resolver has already produced the JSON-backed
    // candidates, so asking the user is safer than silently selecting one.
`;

if (!src.includes(marker)) {
    throw new Error('TARGET MARKER NOT FOUND');
}

const guard = `
    // F9 URL AMBIGUITY FAIL-CLOSED GUARD
    // A URL-only/procedural sentence must never enter entity ambiguity.
    // Example:
    // "Visit the official portal: https://www.kviconline.gov.in."
    // This guard is intentionally registry-neutral and does not identify
    // any scheme/service from the URL itself.

    const f9UrlProceduralOnly = (() => {
        const text = String(question || '').normalize('NFKC').trim();
        const urls = text.match(new RegExp('https?://[^\\\\s<>()]+', 'gi')) || [];
        if (!urls.length) return false;

        const withoutUrls = text
            .replace(new RegExp('https?://[^\\\\s<>()]+', 'gi'), ' ')
            .replace(/[()[\\\\]{}.,:;!?]/g, ' ')
            .trim()
            .toLowerCase();

        if (!withoutUrls) return true;

        const genericWords = new Set([
            'visit', 'the', 'official', 'portal', 'website', 'url',
            'official portal', 'official website', 'official url',
            'link', 'please', 'see', 'this', 'that', 'is', 'at', 'on',
            'from', 'to', 'for', 'me', 'mein', 'par', 'pe', 'site',
            'open', 'go', 'check'
        ]);

        const tokens = withoutUrls
            .split(/\\s+/)
            .map(x => x.trim())
            .filter(Boolean);

        return tokens.length > 0 && tokens.every(t => genericWords.has(t));
    })();

    if (
        f9UrlProceduralOnly &&
        nluResult.intent === 'AMBIGUOUS_SCHEME_MATCH' &&
        !nluResult.entities?.entity_id
    ) {
        nluResult.intent = 'ASK_PORTAL';
        nluResult.entities = {
            ...(nluResult.entities || {})
        };

        delete nluResult.entities.scheme_candidates;
        delete nluResult.entities.candidates;
        delete nluResult.entities.ambiguous_candidates;
        delete nluResult.entities.ambiguous_candidate_records;

        nluResult.plan = {
            ...(nluResult.plan || {}),
            slots: {
                ...(nluResult.plan?.slots || {}),
                entity: null,
                entity_name: null,
                requested_output: 'portal'
            }
        };

        return {
            reply: lang === 'hi'
                ? 'इस URL से कोई विशिष्ट योजना/सेवा स्पष्ट रूप से निर्धारित नहीं होती। कृपया योजना या सेवा का नाम बताइए।'
                : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
            mode: 'clarification_needed',
            score: 90,
            grounded: false,
            sourceAuthority: 'non-factual/system response',
            updatedContext
        };
    }

`;

const updated = src.replace(marker, guard + marker);

fs.copyFileSync(file, backup);
fs.writeFileSync(file, updated, 'utf8');

console.log('BACKUP CREATED:', backup);
console.log('PATCHED: F9 URL ambiguity fail-closed guard');
console.log('F9 URL AMBIGUITY FIX COMPLETED');