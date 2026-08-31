'use strict';

const fs = require('fs');

const target = 'services/mainHandler.js';
const backup = 'services/mainHandler.js.f9_url_main_backup';

const source = fs.readFileSync(target, 'utf8');

if (!source.includes('nluResult.originalQuestion = question;')) {
  throw new Error('Anchor not found: nluResult.originalQuestion = question;');
}

if (source.includes('// F9 MAINHANDLER URL FAIL-CLOSED GUARD')) {
  throw new Error('F9 mainHandler URL guard already exists; refusing duplicate patch');
}

fs.copyFileSync(target, backup);
console.log('BACKUP CREATED:', backup);

const anchor = '    nluResult.originalQuestion = question;\n';

const patch = `
    // F9 MAINHANDLER URL FAIL-CLOSED GUARD
    // queryParser already removes URL-only/procedural URL identity.
    // This second gate prevents questionUnderstanding or later fallback
    // resolution from re-introducing a scheme/service entity.
    const f9UrlFailClosed = (() => {
        const text = String(question || '').normalize('NFKC').trim();
        const urlMatches = text.match(new RegExp('https?://[^\\\\s<>()]+', 'gi')) || [];
        if (!urlMatches.length) return false;

        const withoutUrls = text
            .replace(new RegExp('https?://[^\\\\s<>()]+', 'gi'), ' ')
            .replace(/[()[\\\\]{}.,:;!?]/g, ' ')
            .replace(/\\\\s+/g, ' ')
            .trim()
            .toLowerCase();

        const parserHasExplicitEntity = Boolean(
            nluResult.entities?.entity_id ||
            nluResult.entities?.scheme_name ||
            nluResult.entities?.service_name
        );

        if (parserHasExplicitEntity) return false;

        const genericWords = new Set([
            'visit','the','official','portal','website','url','official portal',
            'official website','official url','link','please','see','this','that',
            'is','at','on','from','to','for','me','mein','par','pe','site',
            'open','go','check'
        ]);

        const tokens = withoutUrls
            .split(/\\s+/)
            .map(x => x.trim())
            .filter(Boolean);

        return withoutUrls === '' ||
            (tokens.length > 0 && tokens.every(t => genericWords.has(t)));
    })();

    if (f9UrlFailClosed) {
        // Prevent all downstream understanding/fuzzy/search fallback layers
        // from turning the URL into a business entity.
        if (questionUnderstanding?.entities) {
            questionUnderstanding.entities.specificScheme = null;
            questionUnderstanding.entities.specificSchemeId = null;
            questionUnderstanding.entities.specificService = null;
            questionUnderstanding.entities.specificServiceId = null;
        }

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

        nluResult.intent = nluResult.intent === 'ASK_PORTAL'
            ? 'ASK_PORTAL'
            : 'UNKNOWN';

        nluResult.plan = {
            ...(nluResult.plan || {}),
            slots: {
                ...(nluResult.plan?.slots || {}),
                entity: null,
                entity_name: null,
                requested_output: nluResult.intent === 'ASK_PORTAL'
                    ? 'portal'
                    : (nluResult.plan?.slots?.requested_output || null)
            }
        };

        return {
            reply: lang === 'hi'
                ? 'इस URL से संबंधित कोई योजना/सेवा स्पष्ट रूप से निर्दिष्ट नहीं है। कृपया योजना या सेवा का नाम बताइए।'
                : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
            mode: 'clarification_needed',
            score: 90,
            grounded: false,
            sourceAuthority: 'non-factual/system response',
            updatedContext
        };
    }
`;

const patched = source.replace(anchor, anchor + patch);

if (patched === source) {
  throw new Error('Patch failed: source unchanged');
}

fs.writeFileSync(target, patched, 'utf8');

console.log('PATCHED: mainHandler URL fail-closed guard');
console.log('F9 MAINHANDLER URL GUARD COMPLETED');
console.log('Target:', target);
console.log('Backup:', backup);