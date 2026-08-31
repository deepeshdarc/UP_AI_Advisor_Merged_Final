const fs = require('fs');
const path = require('path');
const { handleCalculation } = require('../services/calculator');
const { getSchemeData } = require('../services/schemeData'); // Using the real data loader

// Helper to extract numbers from a string for comparison
function extractNumbers(str) {
    if (!str) return [];
    // This regex handles numbers with commas, decimals, and hindi numerals.
    return (str.match(/[\d,]+(?:\.\d+)?/g) || []).map(n => parseFloat(n.replace(/,/g, '')));
}

const testQueries = [
    // 1. PLEDGE Scheme (INFRA-001)
    { query: "PLEDGE me 10 acre ke liye kitna loan milega?", expected: [500] },
    { query: "PLEDGE scheme me 15 acre par kitna loan?", expected: [750] },
    { query: "PLEDGE me 20 acre industrial park ke liye loan?", expected: [1000] },
    { query: "PLEDGE me 25 acre ke liye kitna paisa milega?", expected: [1250] },
    { query: "PLEDGE me 30 acre ke liye loan kitna hoga?", expected: [1500] },
    { query: "PLEDGE me 40 acre ke liye kitna loan?", expected: [2000] },
    { query: "PLEDGE me 50 acre ke liye maximum loan?", expected: [2500] },
    { query: "PLEDGE me 12 acre ke liye kitni funding?", expected: [600] },
    { query: "PLEDGE scheme me 18 acre par kitna loan?", expected: [900] },
    { query: "PLEDGE me 35 acre ke liye kitna dena hoga?", expected: [1750] },
    // 2. ODOP CFC Scheme (INFRA-003)
    { query: "ODOP CFC me 10 crore project me SPV ka kitna dena hoga?", expected: [3, 30] },
    { query: "ODOP CFC me 5 crore project me SPV ka kitna share?", expected: [1, 20] },
    { query: "ODOP CFC me 3 crore project me SPV contribution?", expected: [0.3, 10] },
    { query: "ODOP CFC me 8 crore project me SPV ka kitna dena hoga?", expected: [1.6, 20] },
    { query: "ODOP CFC me 4 crore project me SPV ka hissa?", expected: [0.4, 10] },
    { query: "ODOP CFC me 6 crore project me SPV ka kitna?", expected: [1.2, 20] },
    { query: "ODOP CFC me 2 crore project me SPV contribution?", expected: [0.2, 10] },
    { query: "ODOP CFC me 9 crore project me SPV ka kitna dena hoga?", expected: [2.7, 30] },
    { query: "ODOP CFC me 7 crore project me SPV ka share?", expected: [1.4, 20] },
    { query: "ODOP CFC me 1 crore project me SPV ka kitna?", expected: [10, 10] },
    // 3. MSE-CDP Scheme (INFRA-004)
    { query: "MSE-CDP me 10 crore project me SPV ka kitna dena hoga?", expected: [1, 10] },
    { query: "MSE-CDP me 5 crore project me SPV ka kitna share?", expected: [50, 10] },
    { query: "MSE-CDP me 15 crore project me SPV contribution?", expected: [3, 20] },
    { query: "MSE-CDP me 8 crore project me SPV ka kitna?", expected: [0.8, 10] },
    { query: "MSE-CDP me 20 crore project me SPV ka hissa?", expected: [4, 20] },
    { query: "MSE-CDP me 6 crore project me SPV ka kitna dena hoga?", expected: [0.6, 10] },
    { query: "MSE-CDP me 25 crore project me SPV contribution?", expected: [5, 20] },
    { query: "MSE-CDP me 12 crore project me SPV ka share?", expected: [2.4, 20] },
    { query: "MSE-CDP me 30 crore project me SPV ka kitna?", expected: [6, 20] },
    { query: "MSE-CDP me 7 crore project me SPV ka kitna dena hoga?", expected: [70, 10] },
    // 4. PMEGP (CREDIT-004)
    { query: "PMEGP me 10 lakh project me kitni subsidy milegi, urban general manufacturing?", expected: [1.5] },
    { query: "PMEGP me 20 lakh project me kitni subsidy, urban general manufacturing?", expected: [3] },
    { query: "PMEGP me 5 lakh project me subsidy kitni, urban general manufacturing?", expected: [0.75] },
    { query: "PMEGP me 50 lakh project me kitni subsidy milegi, urban general manufacturing?", expected: [7.5] },
    { query: "PMEGP me 30 lakh project me kitni assistance, urban general manufacturing?", expected: [4.5, 3] },
    { query: "PMEGP me 15 lakh project me subsidy kitni hogi, urban general manufacturing?", expected: [2.25] },
    // 5. CM-YUVA (CREDIT-001)
    { query: "CM-YUVA me 15 lakh project me kitna loan milega?", expected: [15] }, // Phase 2
    { query: "CM-YUVA me 10 lakh project me kitna loan?", expected: [5] }, // Phase 1 loan ceiling is ₹5L under current rule
    { query: "CM-YUVA me 20 lakh project me kitna loan milega?", expected: [20] }, // Phase 2
    { query: "CM-YUVA me 8 lakh project me margin money kitni?", expected: [0.8] }, // current banking implementation caps phase-1 margin-money subsidy at ₹50k
    { query: "CM-YUVA me 12 lakh project me bank loan kitna?", expected: [12] },
    { query: "CM-YUVA Phase 1 me 10 lakh par kitna interest exemption?", expected: [100, 4] },
    // 6. MYSY (CREDIT-002)
    { query: "MYSY me 10 lakh manufacturing project me kitna loan?", expected: [7.5] },
    { query: "MYSY me 5 lakh service project me kitna loan?", expected: [3.75] },
    { query: "MYSY me 20 lakh manufacturing me margin money?", expected: [5] },
    { query: "MYSY me 25 lakh manufacturing project me loan?", expected: [18.75] },
    { query: "MYSY me 8 lakh service project me kitna loan?", expected: [6] },
    // 7. ODOP Margin Money (CREDIT-003)
    { query: "ODOP Margin Money me 20 lakh project me subsidy kitni?", expected: [5] },
    { query: "ODOP Margin Money me 30 lakh project me subsidy?", expected: [6.25] },
    { query: "ODOP Margin Money me 60 lakh project me margin money?", expected: [10, 10] },
    { query: "ODOP Margin Money me 100 lakh project me subsidy?", expected: [10] },
    { query: "ODOP Margin Money me 200 lakh project me subsidy?", expected: [20] },
    // 8. MSME Policy 2022 (TECH-001)
    { query: "MSME Policy me 2 crore investment me kitni subsidy milegi?", expected: [40] }, // Default general, madhyanchal_paschimanchal (20% of 200L = 40L)
    { query: "MSME Policy me 5 crore investment me kitni subsidy?", expected: [100] }, // Default general, madhyanchal_paschimanchal (20% of 500L = 100L)
    { query: "MSME Policy me 1 crore investment me subsidy?", expected: [20] }, // Default general, madhyanchal_paschimanchal (20% of 100L = 20L)
    { query: "MSME Policy Bundelkhand me 3 crore par subsidy?", expected: [75.00] }, // Bundelkhand, general (25% of 300L = 75L)
    { query: "MSME Policy Purvanchal me 4 crore par SC category me subsidy?", expected: [108.00] }, // Purvanchal, special (27% of 400L = 108L)
    { query: "MSME Policy Ghaziabad me 2 crore par women category me subsidy?", expected: [34.00] }, // GB Nagar, special (17% of 200L = 34L)
    // 9. Textile Policy 2022 (TECH-003)
    // Current verified contract: capital subsidy requires plant & machinery investment,
    // employment, and region; interest subsidy requires actual annual interest paid.
    { query: "Textile Policy me 5 crore plant machinery, 40 employment, Madhyanchal me kitni capital subsidy?", expected: [75.00] },
    { query: "Textile Policy me 10 crore plant machinery, 40 employment, Madhyanchal me subsidy?", expected: [100.00] },
    { query: "Textile Policy Poorvanchal me 2 crore plant machinery, 60 employment par subsidy?", expected: [70.00] },
    { query: "Textile Policy Bundelkhand me 3 crore plant machinery, 250 employment, annual interest paid 10 lakh par interest subsidy?", expected: [6.00, 42.00] },
    // Safety: investment alone must not invent employment/region.
    { query: "Textile Policy me 5 crore investment me kitni subsidy?", expected: [] },
    // 10. Technology Upgradation (TECH-002)
    { query: "Technology Upgradation me 5 lakh machine par subsidy?", expected: [2.50] },
    { query: "Technology Upgradation me 10 lakh machine par subsidy?", expected: [5.00] },
    { query: "Technology Upgradation me 20 lakh generator par subsidy?", expected: [4.00] },
    // 11. Saur Urja Yojana (TECH-008)
    { query: "Saur Urja me 2 lakh project par SC category me subsidy?", expected: [1.50] },
    { query: "Saur Urja me 3 lakh project par general category me subsidy?", expected: [1.50] },
    // 12. MDA Scheme (MKT-003)
    { query: "MDA international fair me 4 lakh stall par subsidy?", expected: [3.00] },
    { query: "MDA international fair me 2 lakh airfare par subsidy?", expected: [1] },
    // 13. Gateway Port (MKT-001)
    { query: "Gateway Port me 20ft container transport 1 lakh par incentive?", expected: [0.06] }, // 20,000 Rs = 0.20 Lakh
    // 14. Air Freight (MKT-002)
    { query: "Air Freight me 100kg cargo freight 50,000 par subsidy?", expected: [0.15] }, // 15,000 Rs = 0.15 Lakh
    // 15. Export Performance (MKT-008)
    { query: "Export Performance me 10 lakh incremental turnover par incentive?", expected: [0.10] }, // 10,000 Rs = 0.10 Lakh
];


describe('Calculator Logic Validation', () => {
    let allSchemes = [];

    beforeAll(async () => {
        // Mock clearCache if it's not available in test env
        const schemeDataManager = require('../services/schemeData');
        schemeDataManager.clearCache = () => {};
        allSchemes = await getSchemeData();
        if (!allSchemes || allSchemes.length === 0) {
            throw new Error("Failed to load schemes for testing.");
        }
    });

    test.each(testQueries)('Query: "$query"', ({ query, expected }) => {
        const nluResult = {
            originalQuestion: query,
            intent: 'calculation',
            entities: {},
            keywords: query.split(' ')
        };
        const context = {
            activeScheme: null,
            allSchemes: allSchemes,
            sessionId: `test-${Date.now()}`
        };

        const result = handleCalculation(nluResult, 'hi', context);

        if (!result || !result.reply) {
            console.log(`FAIL: "${query}" -> No result!`);
            expect(result).not.toBeNull();
            expect(result.reply).toBeDefined();
            return;
        }

        const resultNumbers = extractNumbers(result.reply);

        // Empty expected set is an intentional safety case: do not infer missing
        // employment/region and do not invent a subsidy amount.
        if (expected.length === 0) {
            expect(result.mode).toBe('clarification_needed');
            expect(String(result.reply || '')).toMatch(/रोजगार|स्थान क्षेत्र|employment|location/i);
            return;
        }

        // Check if all expected numbers are found in the result string
        const allFound = expected.every(num =>
            resultNumbers.some(resNum => Math.abs(resNum - num) < 0.01)
        );

        if (!allFound) {
            console.log(`FAIL: "${query}"`);
            console.log(`  -> Expected: ${JSON.stringify(expected)}`);
            console.log(`  -> Got: ${JSON.stringify(resultNumbers)}`);
            console.log(`  -> Reply: ${result.reply}`);
        }

        expect(allFound).toBe(true);
    });
});
