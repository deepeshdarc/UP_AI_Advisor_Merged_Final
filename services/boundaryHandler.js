// services/boundaryHandler.js
const { extractAmount, extractAcres } = require('../utils/helpers');

/**
 * Checks if a query violates the defined boundaries of a scheme.
 * @param {object} nluResult - The result from the NLU parser.
 * @param {object} scheme - The scheme object to check against.
 * @param {string} lang - The language ('hi' or 'en').
 * @returns {object|null} A reply object if a boundary is violated, otherwise null.
 */
async function handleBoundaryCheck(nluResult, scheme, lang) {
    if (!scheme || !scheme.calculation || !scheme.calculation.rules) {
        return null; // Cannot check boundaries if no calculation rules are defined.
    }

    const { originalQuestion, entities } = nluResult;
    const calcConfig = scheme.calculation;

    // A map to connect input types to their extraction functions and units.
    const boundaryInputs = {
        'project_cost': { value: entities.amount, unit: 'लाख' },
        'investment': { value: entities.amount, unit: 'लाख' },
        'acres': { value: entities.land_area, unit: 'एकड़' },
        'loom_cost': { value: entities.amount, unit: 'लाख' },
        'project_cost_cr': { value: entities.amount ? entities.amount / 100 : null, unit: 'करोड़' }
    };

    for (const inputName in boundaryInputs) {
        if (calcConfig.inputs.includes(inputName)) {
            const inputValue = boundaryInputs[inputName].value;
            if (inputValue === null || inputValue === undefined) continue;

            let min = null;
            let max = null;

            // Extract min/max from calculation rules
            calcConfig.rules.forEach(rule => {
                const condition = rule.condition;
                const minMatch = condition.match(new RegExp(`${inputName}\\s*>=\\s*(\\d+)`));
                const maxMatch = condition.match(new RegExp(`${inputName}\\s*<=\\s*(\\d+)`));

                if (minMatch) {
                    const val = parseFloat(minMatch[1]);
                    min = min === null ? val : Math.min(min, val);
                }
                if (maxMatch) {
                    const val = parseFloat(maxMatch[1]);
                    max = max === null ? val : Math.max(max, val);
                }
            });

            if (max !== null && inputValue > max) {
                const reply = lang === 'hi'
                    ? `❌ **${scheme.name}** योजना में अधिकतम सीमा **${max} ${boundaryInputs[inputName].unit}** है। आपका अनुरोध इस सीमा से बाहर है।`
                    : `❌ The maximum limit for the **${scheme.name}** scheme is **${max} ${boundaryInputs[inputName].unit}**. Your request is outside this limit.`;
                return { reply, mode: 'boundary_violation' };
            }

            if (min !== null && inputValue < min) {
                const reply = lang === 'hi'
                    ? `❌ **${scheme.name}** योजना में न्यूनतम सीमा **${min} ${boundaryInputs[inputName].unit}** है। आपका अनुरोध इस सीमा से नीचे है।`
                    : `❌ The minimum limit for the **${scheme.name}** scheme is **${min} ${boundaryInputs[inputName].unit}**. Your request is below this limit.`;
                return { reply, mode: 'boundary_violation' };
            }
        }
    }

    return null; // No boundary violations found
}

module.exports = { handleBoundaryCheck };