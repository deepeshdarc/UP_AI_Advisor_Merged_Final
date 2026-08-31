'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const schemesPath = path.join(ROOT, 'public', 'schemes.json');
const outPath = path.join(ROOT, 'DATA_CONSISTENCY_AUDIT_2026-08-25.json');

const schemesData = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
const schemes = Array.isArray(schemesData) ? schemesData : (schemesData.schemes || []);

function asText(value) {
    if (Array.isArray(value)) return value.map(asText).join(' ');
    if (value && typeof value === 'object') return Object.values(value).map(asText).join(' ');
    return value == null ? '' : String(value);
}

function extractPercents(text) {
    const out = [];
    const re = /(\d+(?:\.\d+)?)\s*%/g;
    let m;
    while ((m = re.exec(text))) out.push(Number(m[1]));
    return [...new Set(out)].sort((a, b) => a - b);
}

function extractPercentRanges(text) {
    const out = [];
    const re = /(\d+(?:\.\d+)?)\s*%\s*(?:to|–|-|—)\s*(\d+(?:\.\d+)?)\s*%/gi;
    let m;
    while ((m = re.exec(text))) out.push([Number(m[1]), Number(m[2])]);
    return out;
}

function rateVariables(calculation) {
    const rows = [];
    for (const rule of calculation?.rules || []) {
        for (const [name, value] of Object.entries(rule?.variables || {})) {
            if (!Number.isFinite(Number(value))) continue;
            if (!/(rate|percent|percentage|share)/i.test(name)) continue;
            rows.push({ name, value: Number(value), condition: rule.condition || 'true', variables: rule.variables || {} });
        }
    }
    return rows;
}

function semanticLabel(variable) {
    const n = String(variable).toLowerCase();
    if (n.includes('spv')) return /spv|एसपीवी/i;
    if (n.includes('state')) return /state|राज्य/i;
    if (n.includes('goi') || n.includes('central')) return /goi|government of india|central|केंद्र/i;
    if (n.includes('subsid')) return /subsid|सब्सिड/i;
    if (n.includes('margin')) return /margin|मार्जिन/i;
    if (n.includes('own_contribution')) return /own|contribution|योगदान/i;
    if (n.includes('grant')) return /grant|अनुदान/i;
    if (n.includes('interest')) return /interest|ब्याज/i;
    if (n.includes('reimb')) return /reimb|प्रतिपूर्ति|reimbursement/i;
    if (n.includes('assistance')) return /assistance|सहायता/i;
    return null;
}

function templateRepresentsVariable(calc, variable) {
    const templates = asText(calc?.templates || '');
    return templates.includes(`{${variable}}`);
}

function valueCoveredByRange(text, value) {
    return extractPercentRanges(text).some(([lo, hi]) => value >= Math.min(lo, hi) && value <= Math.max(lo, hi));
}

function isStructuralZeroShare(row) {
    if (row.value !== 0) return false;
    const shareRows = Object.entries(row.variables || {})
        .filter(([name, value]) => /share|rate/i.test(name) && Number.isFinite(Number(value)))
        .map(([, value]) => Number(value));
    return shareRows.length >= 2 && Math.abs(shareRows.reduce((a, b) => a + b, 0) - 100) < 1e-9;
}

const findings = [];

for (const scheme of schemes) {
    const calc = scheme.calculation;
    if (!calc) continue;

    const text = asText([
        scheme.benefits,
        scheme.benefits_hi,
        scheme.description,
        scheme.description_hi,
        calc.templates,
        calc.notes_hi,
        calc.notes_en
    ]);

    const textPercents = extractPercents(text);
    const rates = rateVariables(calc);

    for (const row of rates) {
        const label = semanticLabel(row.name);
        if (!label) continue;
        const labelMatch = label.test(text);
        if (!labelMatch) continue;

        // A dynamic calculator template is itself a canonical representation of the
        // selected rule. Do not flag it merely because the concrete percentage is
        // injected at runtime.
        if (templateRepresentsVariable(calc, row.name)) continue;

        // A documented range (e.g. 60-80%) legitimately contains the selected rate.
        if (valueCoveredByRange(text, row.value)) continue;

        // Explicitly documented zero-rate policy semantics are not text contradictions.
        if (row.value === 0 && /no_separate_margin_subsidy|intentional_zero|no_separate_subsidy/i.test(String(row.variables?.policy_semantics || ''))) continue;

        // A zero SPV/state share can be an intentional residual structure when the
        // other declared shares sum to 100%; it is not a text contradiction.
        if (isStructuralZeroShare(row)) continue;

        const exactPercent = textPercents.includes(row.value);
        if (!exactPercent) {
            findings.push({
                severity: 'REVIEW',
                id: scheme.id,
                name: scheme.name,
                type: 'rate_not_represented_in_text',
                variable: row.name,
                calculationValue: row.value,
                condition: row.condition,
                note: 'A rate variable exists in the calculation rule, but the same percentage was not found in explanatory text after excluding dynamic templates, documented ranges, and structural zero-share rows. Review before changing data.'
            });
        }
    }
}

const report = {
    generated_at: '2026-08-25',
    schemes_total: schemes.length,
    calculation_enabled: schemes.filter(s => !!s.calculation).length,
    review_count: findings.length,
    findings,
    policy: 'This audit is advisory. It never rewrites scheme policy or calculator rules automatically.'
};

fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
console.log(`Data consistency audit: ${findings.length} review finding(s)`);
for (const f of findings) console.log(`${f.id} | ${f.variable}=${f.calculationValue} | ${f.condition}`);
console.log(`Report: ${outPath}`);
