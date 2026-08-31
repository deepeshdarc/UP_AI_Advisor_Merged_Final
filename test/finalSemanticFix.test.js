const { mainHandler } = require('../services/mainHandler');

describe('Final semantic-answer fixes', () => {
    test('MICE participant threshold is calculated, not shown as a generic scheme card', async () => {
        const below = await mainHandler('MICE scheme me 99 participants', 'hi', {});
        expect(below.mode).toBe('calculation');
        expect(below.scheme?.id).toBe('MKT-007');
        expect(below.reply).toMatch(/99/);
        expect(below.reply).toMatch(/100/);
        expect(below.reply).toMatch(/₹0/);

        const exact = await mainHandler('MICE scheme me 100 participants', 'hi', {});
        expect(exact.mode).toBe('calculation');
        expect(exact.reply).toMatch(/7\s*(?:लाख|lakh)/i);
        expect(exact.reply).toMatch(/6\s*(?:लाख|lakh)/i);
        expect(exact.reply).toMatch(/₹7,000/);

        const above = await mainHandler('MICE scheme me 250 participants', 'hi', {});
        expect(above.mode).toBe('calculation');
        expect(above.reply).toMatch(/17\.5/);
        expect(above.reply).toMatch(/6\s*(?:लाख|lakh)/i);
    });

    test('three-scheme comparison calculates each explicitly named scheme', async () => {
        const r = await mainHandler(
            'Mere paas 25 lakh hain. Main rural area me food processing unit lagana chahta hoon. General category hoon. PMEGP, MYSY aur ODOP Margin Money me se kaun sa option zyada useful hai? Pehle difference samjhao, phir jisme subsidy/loan ka best combination ho uski calculation karo.',
            'hi',
            {}
        );
        expect(r.mode).toBe('calculated_comparison');
        expect(r.reply).toMatch(/PMEGP/);
        expect(r.reply).toMatch(/MYSY/);
        expect(r.reply).toMatch(/ODOP Margin Money/);
        expect(r.reply).toMatch(/6\.25/);
        expect(r.reply).toMatch(/16\.25/);
    });

    test('existing PMEGP unit is rejected before generic eligibility text and alternatives are financing-oriented', async () => {
        const r = await mainHandler(
            'Main already ek MSME chala raha hoon, ab 40 lakh ka expansion karna hai. Nayi unit nahi hai. PMEGP me eligible hoon ya nahi? Agar nahi to alternative government schemes batao.',
            'hi',
            {}
        );
        expect(r.mode).toBe('eligibility_check');
        expect(r.reply).toMatch(/पात्र.*नहीं|not eligible/i);
        expect(r.reply).toMatch(/नई इकाई|new unit|new micro enterprise/i);
        expect(r.reply).not.toMatch(/State Award Scheme|award/i);
        expect(r.alternativeSchemes?.length).toBeGreaterThan(0);
        expect(r.alternativeSchemes.map(x => x.name).join(' ')).toMatch(/MSME|Technology|CM-YUVA|MUDRA/i);
    });

    test('training + loan + marketing request returns all three tracks and loan-first action', async () => {
        const r = await mainHandler(
            'Main 29 saal ka hoon aur mujhe training + loan + marketing support chahiye. Mere business ke liye pehle kaunsi scheme dekhu?',
            'hi',
            {}
        );
        expect(r.mode).toBe('recommendation');
        expect(r.reply).toMatch(/Loan/);
        expect(r.reply).toMatch(/Training/);
        expect(r.reply).toMatch(/Marketing/);
        expect(r.reply).toMatch(/PMEGP/);
        expect(r.reply).toMatch(/पहला कदम/);
    });

    test('two-scheme CFC comparison includes both funding structures', async () => {
        const r = await mainHandler(
            'MSE-CDP aur ODOP CFC me difference kya hai? Dono me 8 crore CFC project ke liye funding structure compare karo.',
            'hi',
            {}
        );
        expect(r.mode).toBe('calculated_comparison');
        expect(r.reply).toMatch(/ODOP CFC/);
        expect(r.reply).toMatch(/MSE-CDP/);
        expect(r.reply).toMatch(/6\.4/);
        expect(r.reply).toMatch(/5\.6/);
        expect(r.reply).toMatch(/1\.6/);
        expect(r.reply).toMatch(/0\.8/);
    });
});
