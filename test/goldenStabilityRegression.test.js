const { mainHandler } = require('../services/mainHandler');

describe('Golden stability regression — deterministic current-turn routing', () => {
  jest.setTimeout(60000);
  const cases = [
    {
      id: 'G13',
      q: 'Mere paas 25 lakh hain. Main rural area me food processing unit lagana chahta hoon. General category hoon. PMEGP, MYSY aur ODOP Margin Money me difference batao aur calculation karo.',
      mode: 'calculated_comparison',
      tokens: ['PMEGP', 'MYSY', 'ODOP Margin Money', '6.25', '18.75']
    },
    {
      id: 'G14',
      q: 'MSE-CDP aur ODOP CFC me difference? 8 crore funding compare karo',
      mode: 'calculated_comparison',
      tokens: ['ODOP CFC', 'MSE-CDP', '6.4', '5.6', '1.6', '0.8']
    },
    {
      id: 'G16',
      q: 'Main already ek MSME chala raha hoon, ab expansion ke liye 40 lakh chahiye. Main urban general hoon. PMEGP use kar sakta hoon?',
      mode: 'eligibility_check',
      tokens: ['नई इकाई']
    },
    {
      id: 'G20',
      q: 'MUDRA loan kaun le sakta hai',
      mode: 'eligibility_info',
      scheme: 'CREDIT-005'
    },
    {
      id: 'G44',
      q: 'OBC category se hoon. Kya PMEGP me special category benefit milta hai?',
      mode: 'info_get',
      scheme: 'CREDIT-004',
      tokens: ['OBC', 'विशेष श्रेणी']
    },
    {
      id: 'G50',
      q: 'MUDRA me project cost 15 lakh ho to PMEGP wala formula mat lagana',
      mode: 'info_get',
      scheme: 'CREDIT-005',
      tokens: ['MUDRA', 'formula']
    },
    {
      id: 'MICE-100',
      q: 'MICE scheme me 100 participants',
      mode: 'calculation',
      scheme: 'MKT-007',
      tokens: ['₹7,000', '7 लाख', '6 लाख']
    }
  ];

  for (const tc of cases) {
    test(`${tc.id} remains stable`, async () => {
      for (let i = 0; i < 3; i++) {
        const result = await mainHandler(tc.q, 'hi', {});
        expect(result).toBeTruthy();
        expect(result.mode).toBe(tc.mode);
        if (tc.scheme) expect(result.scheme?.id).toBe(tc.scheme);
        for (const token of (tc.tokens || [])) expect(String(result.reply || '')).toMatch(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
      }
    });
  }
});
