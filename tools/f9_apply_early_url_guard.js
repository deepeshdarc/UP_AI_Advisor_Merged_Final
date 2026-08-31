'use strict';

const fs = require('fs');

const file = 'services/mainHandler.js';
const backup = file + '.f9_early_url_backup';

const src = fs.readFileSync(file, 'utf8');

if (src.includes('F9 EARLY URL HARD STOP')) {
    console.log('F9 EARLY URL HARD STOP ALREADY PRESENT');
    process.exit(0);
}

const marker = `    nluResult.originalQuestion = question;
`;

if (!src.includes(marker)) {
    throw new Error('TARGET MARKER NOT FOUND: nluResult.originalQuestion = question;');
}

const patch = `
    // F9 EARLY URL HARD STOP
    // This executes immediately after parseQuery() and BEFORE any
    // ambiguity/fuzzy/search/legacy resolution can create candidates.
    const f9EarlyUrlProceduralOnly = (() => {
        const text = String(question || '').normalize('NFKC').trim();

        const urls = text.match(/https?:\\/\\/[^\\\\s<>()]+/gi) || [];
        if (!urls.length) return false;

        const withoutUrls = text
            .replace(/https?:\\/\\/[^\\\\s<>()]+/gi, ' ')
            .replace(/[()[\\\\]{}.,:;!?]/g, ' ')
            .replace(/\\\\s+/g, ' ')
            .trim()
            .toLowerCase();

        if (!withoutUrls) return true;

        const genericWords = new Set([
            'visit',
            'the',
            'official',
            'portal',
            'website',
            'url',
            'link',
            'please',
            'see',
            'this',
            'that',
            'is',
            'at',
            'on',
            'from',
            'to',
            'for',
            'me',
            'mein',
            'par',
            'pe',
            'site',
            'open',
            'go',
            'check'
        ]);

        const tokens = withoutUrls
            .split(/\\\\s+/)
            .map(x => x.trim())
            .filter(Boolean);

        return tokens.length > 0 && tokens.every(t => genericWords.has(t));
    })();

    const f9EarlyParserHasExplicitEntity = Boolean(
        nluResult.entities?.entity_id ||
        nluResult.entities?.scheme_name ||
        nluResult.entities?.service_name
    );

    if (f9EarlyUrlProceduralOnly && !f9EarlyParserHasExplicitEntity) {
        // Do NOT allow any candidate/entity to survive.
        nluResult.entities = {
            ...(nluResult.entities || {})
        };

        delete nluResult.entities.entity_id;
        delete nluResult.entities.scheme_id;
        delete nluResult.entities.scheme_name;
        delete nluResult.entities.service_name;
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
                ? 'इस URL से कोई विशिष्ट योजना या सेवा स्पष्ट रूप से निर्धारित नहीं होती। कृपया योजना/सेवा का नाम बताइए।'
                : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
            mode: 'clarification_needed',
            score: 90,
            grounded: false,
            sourceAuthority: 'non-factual/system response',
            updatedContext
        };
    }

`;

const updated = src.replace(marker, marker + patch);

fs.copyFileSync(file, backup);
fs.writeFileSync(file, updated, 'utf8');

console.log('BACKUP CREATED:', backup);
console.log('PATCHED: F9 EARLY URL HARD STOP');
console.log('F9 EARLY URL GUARD COMPLETED');