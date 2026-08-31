// tools/validate-schemes.js
const fs = require('fs');
const path = require('path');

const SCHEMES_PATH = path.join(__dirname, '..', 'public', 'schemes.json');

function validateSchemes() {
    console.log('🧪  Starting validation of schemes.json...');
    const report = {
        summary: {
            totalSchemes: 0,
            calculationEnabled: 0,
            dataInsufficient: 0,
            errors: 0,
            warnings: 0,
        },
        errors: [],
        warnings: [],
    };

    let schemesData;
    try {
        schemesData = JSON.parse(fs.readFileSync(SCHEMES_PATH, 'utf8'));
    } catch (e) {
        report.errors.push({ id: 'FILE', field: 'JSON', problem: 'Invalid JSON format', severity: 'FATAL' });
        report.summary.errors++;
        return report;
    }

    const schemes = schemesData.schemes || [];
    report.summary.totalSchemes = schemes.length;
    const ids = new Set();

    for (const scheme of schemes) {
        // Check for ID
        if (!scheme.id) {
            report.errors.push({ id: 'UNKNOWN', field: 'id', problem: 'Missing ID', severity: 'ERROR' });
            report.summary.errors++;
        } else if (ids.has(scheme.id)) {
            report.errors.push({ id: scheme.id, field: 'id', problem: 'Duplicate ID', severity: 'ERROR' });
            report.summary.errors++;
        } else {
            ids.add(scheme.id);
        }

        // Check for Name
        if (!scheme.name) {
            report.warnings.push({ id: scheme.id, field: 'name', problem: 'Missing name', severity: 'WARNING' });
            report.summary.warnings++;
        }

        // Validate Calculation Object
        if (scheme.calculation) {
            report.summary.calculationEnabled++;
            validateCalculationObject(scheme, report);
        } else if (scheme.data_status === 'DATA_INSUFFICIENT') {
            report.summary.dataInsufficient++;
        }

        // Check for orphan funding object
        if (scheme.funding) {
            report.errors.push({ id: scheme.id, field: 'funding', problem: 'Orphan funding object exists. It should be migrated to calculation object.', severity: 'ERROR' });
            report.summary.errors++;
        }
    }

    console.log('✅ Validation complete.');
    return report;
}

function validateCalculationObject(scheme, report) {
    const calc = scheme.calculation;
    const id = scheme.id;

    if (!calc.type) {
        report.warnings.push({ id, field: 'calculation.type', problem: 'Missing calculation type', severity: 'WARNING' });
        report.summary.warnings++;
    }

    if (!Array.isArray(calc.inputs) || calc.inputs.length === 0) {
        report.errors.push({ id, field: 'calculation.inputs', problem: 'Inputs array is missing or empty', severity: 'ERROR' });
        report.summary.errors++;
        return;
    }

    const inputNames = new Set(calc.inputs.map(i => i.name));

    if (!Array.isArray(calc.rules) || calc.rules.length === 0) {
        report.errors.push({ id, field: 'calculation.rules', problem: 'Rules array is missing or empty', severity: 'ERROR' });
        report.summary.errors++;
    } else {
        for (const rule of calc.rules) {
            if (!rule.condition) {
                report.errors.push({ id, field: 'rule.condition', problem: 'Rule is missing condition', severity: 'ERROR' });
                report.summary.errors++;
            }
            if (!rule.variables) {
                report.warnings.push({ id, field: 'rule.variables', problem: 'Rule is missing variables object', severity: 'WARNING' });
                report.summary.warnings++;
            }
        }
    }

    if (!Array.isArray(calc.outputs) || calc.outputs.length === 0) {
        report.errors.push({ id, field: 'calculation.outputs', problem: 'Outputs array is missing or empty', severity: 'ERROR' });
        report.summary.errors++;
    } else {
        for (const output of calc.outputs) {
            if (!output.name || !output.formula) {
                report.errors.push({ id, field: 'output', problem: `Output object is malformed: ${JSON.stringify(output)}`, severity: 'ERROR' });
                report.summary.errors++;
            }
        }
    }
}

// --- Main Execution ---
const finalReport = validateSchemes();

console.log("\n========================================");
console.log("📊 Data Validation Report");
console.log("========================================");
console.log(`Total Schemes: ${finalReport.summary.totalSchemes}`);
console.log(`Calculation Enabled: ${finalReport.summary.calculationEnabled}`);
console.log(`Data Insufficient: ${finalReport.summary.dataInsufficient}`);
console.log(`\x1b[31mErrors: ${finalReport.summary.errors}\x1b[0m`);
console.log(`\x1b[33mWarnings: ${finalReport.summary.warnings}\x1b[0m`);
console.log("----------------------------------------");

if (finalReport.summary.errors > 0) {
    console.log("\n❌ ERRORS:");
    console.table(finalReport.errors);
}
if (finalReport.summary.warnings > 0) {
    console.log("\n⚠️ WARNINGS:");
    console.table(finalReport.warnings);
}

if (finalReport.summary.errors === 0 && finalReport.summary.warnings === 0) {
    console.log("\n\x1b[32m✅ All checks passed successfully!\x1b[0m");
}