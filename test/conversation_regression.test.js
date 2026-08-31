const { mainHandler } = require('../services/mainHandler');

describe('Conversational context and presentation regression', () => {
    function makeSession() { return {}; }
    function merge(session, result) {
        session.context = { ...(session.context || {}), ...(result.updatedContext || {}) };
        if (result.scheme) session.activeScheme = result.scheme;
    }

    test('PMEGP calculation asks for missing dimensions instead of assuming defaults', async () => {
        const session = makeSession();
        let result = await mainHandler('मेरी project cost 10 लाख है, PMEGP में मेरी subsidy कितनी होगी?', 'hi', session);
        expect(result.mode).toBe('clarification_needed');
        expect(result.scheme?.id).toBe('CREDIT-004');
        expect(result.reply).toMatch(/स्थान/);
        expect(result.reply).toMatch(/श्रेणी/);
        expect(result.reply).not.toMatch(/क्षेत्र/);
    });


    test('PMEGP clarification answers resume the same calculation and ask only remaining inputs', async () => {
        const session = makeSession();
        let result = await mainHandler('मेरी project cost 10 लाख है, PMEGP में मेरी subsidy कितनी होगी?', 'hi', session);
        merge(session, result);
        expect(result.mode).toBe('clarification_needed');
        expect(session.context.activeEntity?.id).toBe('CREDIT-004');

        result = await mainHandler('मैं सामान्य श्रेणी में हूँ और मेरा प्रोजेक्ट शहरी क्षेत्र में है।', 'hi', session);
        expect(result.scheme?.id).toBe('CREDIT-004');
        expect(result.mode).toBe('calculation');
        expect(result.reply).toMatch(/सब्सिडी/);
        expect(result.reply).toMatch(/1\.5/);
        expect(result.updatedContext?.calculationInputs?.sector == null).toBe(true);
        expect(result.reply).not.toMatch(/योजनाएँ|options|ODOP CFC|MUDRA/);
    });

    test('MUDRA subsidy follow-up stays on MUDRA and does not switch to PMEGP', async () => {
        const session = makeSession();
        let result = await mainHandler('MUDRA में maximum loan कितना है?', 'hi', session);
        merge(session, result);
        result = await mainHandler('और subsidy कितनी मिलेगी?', 'hi', session);
        expect(result.scheme?.id).toBe('CREDIT-005');
        expect(result.reply).toMatch(/सब्सिडी/);
        expect(result.reply).toMatch(/अलग.*घटक|subsidy\/grant/i);
        expect(result.reply).not.toMatch(/PMEGP/);
    });

    test('MUDRA project-cost continuation does not borrow another scheme formula', async () => {
        const session = makeSession();
        let result = await mainHandler('MUDRA में maximum loan कितना है?', 'hi', session);
        merge(session, result);
        result = await mainHandler('अगर project cost 15 लाख हो तो?', 'hi', session);
        expect(result.scheme?.id).toBe('CREDIT-005');
        expect(result.reply).toMatch(/गणना उपलब्ध नहीं है/);
        expect(result.reply).not.toMatch(/PMEGP/);
    });

    test('explicit scheme switch starts a fresh calculation branch', async () => {
        const session = makeSession();
        let result = await mainHandler('MUDRA में maximum loan कितना है?', 'hi', session);
        merge(session, result);
        result = await mainHandler('PMEGP में 10 लाख की subsidy बताइए', 'hi', session);
        expect(result.scheme?.id).toBe('CREDIT-004');
        expect(result.mode).toBe('clarification_needed');
    });

    test('portal-only request stays scoped to the requested field', async () => {
        const result = await mainHandler('PMEGP official portal kya hai', 'hi', makeSession());
        expect(result.mode).toBe('info_get');
        expect(result.scheme?.id).toBe('CREDIT-004');
        expect(result.reply).toMatch(/https?:\/\/www\.kviconline\.gov\.in/i);
        expect(result.reply).not.toMatch(/### 📌 एक नज़र में/);
        expect(result.reply).not.toMatch(/### 👤 पात्रता/);
        expect(result.reply).not.toMatch(/### 🎯 प्रमुख लाभ/);
        expect(result.reply).not.toMatch(/### 📄 आवश्यक दस्तावेज़/);
        expect(result.reply).not.toMatch(/### 🧭 आवेदन प्रक्रिया/);
    });

    test('scheme detail is Markdown-first and contains a structured overview table', async () => {
        const result = await mainHandler('PMEGP क्या है?', 'hi', makeSession());
        expect(result.reply).toMatch(/^## ✅/);
        expect(result.reply).toContain('| जानकारी | विवरण |');
        expect(result.reply).toContain('### 📌 एक नज़र में');
        // The backend contract is Markdown-first; the frontend renderer converts it to HTML.
        // The official portal is intentionally part of the structured overview table.
        expect(result.reply).toContain('आधिकारिक पोर्टल / Official Portal');
        expect(result.reply).toMatch(/\[https?:\/\/[^\]]+\]\(https?:\/\/[^)]+\)/);
    });
});

// Eligibility must win over generic loan-information routing when the user asks
// who can take a scheme's loan. This is intentionally scheme-agnostic.
describe('Eligibility routing regression', () => {
    test('MUDRA eligibility question remains CHECK_ELIGIBILITY', async () => {
        const result = await mainHandler('MUDRA loan kaun le sakta hai', 'hi', {});
        expect(result.scheme?.id).toBe('CREDIT-005');
        expect(result.mode).toBe('eligibility_info');
        expect(result.reply).toMatch(/पात्र|eligib/i);
    });
});
