// services/dynamicCalculator.js
//console.log('DYNAMIC_INPUTS', inputs);
//console.log('MATCHED_RULE', matchedRule);
// 🔥 FULLY DYNAMIC - Sirf JSON se kaam karega
const helpers = require('../utils/helpers');

/**
 * Safely evaluate mathematical expression
 * Supports: +, -, *, /, Math.min, Math.max, condition ? true : false
 * 🔥 FIX: Uses a safer Function constructor to prevent code injection from variable values.
 */
function safeEvaluate(expression, scope) {
    try {
        const keys = Object.keys(scope);
        const values = Object.values(scope);

        // Add Math object to the scope
        keys.push('Math');
        values.push(Math);

        const expr = `return (${expression});`;

        // Check for dangerous patterns
        if (/[;`]|require|process|global|window|function|=>/.test(expression)) {
            console.error('Safe evaluate error: Dangerous pattern detected in expression:', expression);
            return null;
        }

        // Evaluate safely
        const evaluator = new Function(...keys, expr);
        const result = evaluator(...values);
        return result;
    } catch (e) {
        console.error(`Safe evaluate error: "${e.message}" in expression: "${expression}" with scope:`, scope);
        return null;
    }
}

/**
 * Find which rule matches the inputs
 */
function findMatchingRule(rules, inputsScope) {
    if (!rules || !Array.isArray(rules)) return null;

    for (const rule of rules) {
        const condition = rule.condition || 'true';
        try {
            const result = safeEvaluate(condition, inputsScope);
            if (result === true) {
                return rule; // Return the entire matching rule object
            }
        } catch (e) {
            // If condition evaluation fails, skip this rule
            console.error(`Error evaluating condition: "${condition}"`, e.message);
            continue;
        }
    }
    return null; // 🔥 FIX: Return null if no rule matches
}

/**
 * Calculate outputs with proper dependency resolution
 * 🔥 FIX: Rewritten to support the new `outputs` array schema and handle dependencies.
 */
function normaliseOutputDefinitions(outputDefs) {
    if (Array.isArray(outputDefs)) return outputDefs.filter(x => x && x.name && x.formula);
    if (outputDefs && typeof outputDefs === 'object') {
        return Object.entries(outputDefs)
            .map(([name, formula]) => ({ name, formula }))
            .filter(x => x.name && typeof x.formula === 'string');
    }
    return [];
}

/**
 * Calculate outputs with proper dependency resolution.
 * Supports both the current array schema and the older object map schema so
 * data migration never forces scheme-specific code changes.
 */
function calculateOutputs(outputDefs, initialScope) {
    const defs = normaliseOutputDefinitions(outputDefs);
    const variables = { ...initialScope };
    const results = {};
    let calculatedCount = 0;
    let maxIterations = defs.length + 1;

    while (calculatedCount < defs.length && maxIterations > 0) {
        let madeProgress = false;
        for (const outputDef of defs) {
            if (Object.prototype.hasOwnProperty.call(results, outputDef.name)) continue;

            const value = safeEvaluate(outputDef.formula, variables);
            if (value !== null && value !== undefined && !(typeof value === 'number' && Number.isNaN(value))) {
                const finalValue = typeof value === 'number' ? parseFloat(value.toFixed(4)) : value;
                results[outputDef.name] = finalValue;
                variables[outputDef.name] = finalValue;
                calculatedCount++;
                madeProgress = true;
            }
        }
        if (!madeProgress) break;
        maxIterations--;
    }

    return results;
}


/**
 * Extract inputs from question
 * Inputs are resolved from the current question + persisted session calculation inputs.
 * Schema defaults are treated as metadata only unless explicitly marked `default_authoritative: true`.
 */
function normaliseValue(v) {
    return String(v ?? '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function getRuleEnumValues(calcConfig, inputName) {
    const values = new Set();
    const escapedName = String(inputName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expressions = [];

    // Explicit enum values declared by the canonical input schema are authoritative
    // candidates even when a rule expresses a complementary condition using !=.
    if (Array.isArray(calcConfig?._inputEnumValues?.[inputName])) {
        for (const value of calcConfig._inputEnumValues[inputName]) values.add(String(value));
    }

    // Conditions are the primary source of enum values.
    for (const rule of (calcConfig.rules || [])) {
        expressions.push(String(rule?.condition || ''));
    }
    const declaredEnumValues = calcConfig?.input_enums?.[inputName];
    if (Array.isArray(declaredEnumValues)) {
        for (const value of declaredEnumValues) values.add(String(value));
    }

    // Some calculation schemas use an enum only inside an output formula
    // (for example, a ternary that changes a project-cost ceiling). Those
    // values are part of the canonical schema too, so infer them from there.
    for (const output of (calcConfig.outputs || [])) {
        expressions.push(String(output?.formula || ''));
    }

    const re = new RegExp(`${escapedName}\\s*(?:===|==|!=|!==)\\s*['\"]([^'\"]+)['\"]`, 'gi');
    for (const expression of expressions) {
        let m;
        while ((m = re.exec(expression))) values.add(String(m[1]));
    }
    return [...values];
}

function getInputKeywords(inputDef) {
    const name = String(inputDef?.name || inputDef || '').replace(/_/g, ' ').trim();
    const label = String(inputDef?.label_hi || '').trim();
    const aliases = new Set();
    if (name) {
        aliases.add(name);
        const words = name.split(' ').filter(Boolean);
        if (words.length > 1) aliases.add(words.slice(0, -1).join(' '));
        words.forEach(w => { if (w.length >= 4) aliases.add(w); });
    }
    if (label) {
        aliases.add(label);
        const labelWords = label.split(/\s+/).filter(Boolean);
        labelWords.forEach(w => { if (w.length >= 3) aliases.add(w.replace(/[()०-९0-9]/g,'')); });
    }
    return [...aliases].filter(Boolean);
}

function enumMentionedInQuestion(q, variant) {
    const target = normaliseValue(variant).replace(/_/g, ' ').trim();
    if (!target) return false;
    if (q.includes(target)) return true;
    const qTokens = q.split(/\s+/).filter(Boolean);
    const vTokens = target.split(/\s+/).filter(Boolean);
    const similarity = (a, b) => {
        if (a === b) return 1;
        if (a.length < 5 || b.length < 5) return 0;
        const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i++) {
            let diag = prev[0]; prev[0] = i;
            for (let j = 1; j <= b.length; j++) {
                const above = prev[j];
                prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
                diag = above;
            }
        }
        return 1 - prev[b.length] / Math.max(a.length, b.length);
    };
    if (vTokens.length === 1) return qTokens.some(token => similarity(token, vTokens[0]) >= 0.78);
    return vTokens.every(v => qTokens.some(token => similarity(token, v) >= 0.78));
}

function bilingualEnumVariants(raw) {
    const value = normaliseValue(raw);
    const map = {
        urban: ['शहरी'],
        rural: ['ग्रामीण'],
        general: ['सामान्य'],
        special: ['विशेष'],
        manufacturing: ['विनिर्माण', 'निर्माण'],
        service: ['सेवा']
    };
    return [String(raw), ...(map[value] || [])];
}

function inferEnumValue(question, inputDef, calcConfig, options = {}) {
    const q = normaliseValue(question);
    const inputName = String(inputDef?.name || '');
    const values = getRuleEnumValues(calcConfig, inputName);
    if (!values.length) return null;
    const scored = values.map(raw => {
        const n = normaliseValue(raw);
        const variants = new Set();
        for (const variant of bilingualEnumVariants(raw)) {
            const normalizedVariant = normaliseValue(variant);
            variants.add(normalizedVariant);
            variants.add(normalizedVariant.replace(/_/g,' '));
        }
        // Data-driven aliases for structured enum values. Canonical records may
        // optionally declare `enum_aliases` on the input definition; otherwise
        // underscore-delimited pieces of the canonical value are usable aliases.
        n.split(/\s+/).filter(Boolean).forEach(part => {
            part.split(/_/g).filter(Boolean).forEach(piece => {
                if (piece.length >= 4) variants.add(piece);
            });
        });
        const declaredAliases = inputDef?.enum_aliases || inputDef?.aliases || [];
        if (declaredAliases && typeof declaredAliases === 'object' && !Array.isArray(declaredAliases)) {
            const rawAliasList = declaredAliases[raw] || declaredAliases[n] || [];
            for (const alias of (Array.isArray(rawAliasList) ? rawAliasList : [rawAliasList]).filter(Boolean)) variants.add(normaliseValue(alias));
        } else if (Array.isArray(declaredAliases)) {
            const rawAliasList = declaredAliases.map(v => {
                if (v && typeof v === 'object') return v[value] || v[raw] || v.alias || v.value;
                return v;
            }).flatMap(v => Array.isArray(v) ? v : [v]).filter(Boolean);
            for (const alias of rawAliasList) variants.add(normaliseValue(alias));
        }
        //if (n === 'special') ['sc','st','sc st','obc','women','mahila','minority','pwd','विशेष','महिला','अनुसूचित जाति','अनुसूचित जनजाति'].forEach(v=>variants.add(v));
        if (n === 'special') {
    [
        'sc',
        'st',
        'sc st',
        'obc',
        'women',
        'mahila',
        'minority',
        'pwd',
        'विशेष',
        'महिला',
        'अनुसूचित जाति',
        'अनुसूचित जनजाति'
    ].forEach(v => variants.add(v));
}
        if (n === 'general') ['general','सामान्य'].forEach(v=>variants.add(v));
        const hitVariants = [...variants].filter(v => {
            const nv = normaliseValue(v);
            if (!nv) return false;
            if (nv.length <= 2) {
                const escaped = nv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return new RegExp(`(?:^|\\s|[^a-z0-9])${escaped}(?:$|\\s|[^a-z0-9])`, 'i').test(q);
            }
            return enumMentionedInQuestion(q, nv);
        });
        const hit = hitVariants.length > 0;
        return { raw, hit, score: hit ? Math.max(...hitVariants.map(v=>normaliseValue(v).length)) : 0 };
    }).filter(x=>x.hit).sort((a,b)=>b.score-a.score);
    return scored[0]?.raw || null;
}

function amountInRuleUnit(inputDef, rawAmount) {
    if (rawAmount == null || !Number.isFinite(Number(rawAmount))) return null;
    const unit = String(inputDef?.unit || 'lakh').toLowerCase();
    // helpers.extractAmount() and extractAmountWithKeywords() return amounts
    // normalized to lakh. Convert only at the final schema boundary.
    if (unit === 'crore') return Number(rawAmount) / 100;
    return Number(rawAmount);
}

function extractGenericAmount(question, inputDef, context) {
    const directFallback = context?.entities?.amount ?? context?.amount ?? null;
    const keywords = getInputKeywords(inputDef);
    const byKeyword = helpers.extractAmountWithKeywords?.(question, keywords, null);
    if (byKeyword != null) {
        const q = String(question).toLowerCase();
        const unitHint = /crore|करोड़|\bcr\b/i.test(q) ? 'crore' : 'lakh';
        return amountInRuleUnit(inputDef, byKeyword);
    }
    if (directFallback != null) return amountInRuleUnit(inputDef, directFallback);
    const generic = helpers.extractAmount?.(question);
    if (generic != null) {
        const q = String(question).toLowerCase();
        const unitHint = /crore|करोड़|\bcr\b/i.test(q) ? 'crore' : 'lakh';
        return amountInRuleUnit(inputDef, typeof generic === 'object' ? generic.amount : generic);
    }
    return null;
}

function extractInputs(calcConfig, question, context = {}, options = {}) {
    const inputs = {};
    for (const inputDef0 of (calcConfig.inputs || [])) {
        const inputDef = typeof inputDef0 === 'string' ? { name: inputDef0, type: 'number' } : inputDef0;
        if (!inputDef?.name) continue;
        
        
        const inputName = inputDef.name;

let value = null;

// Prefer a value explicitly inferable from the CURRENT question. This prevents
// stale session enum state from overriding what the user just asked.
if (inputDef.type === 'string') {
    value = inferEnumValue(question, inputDef, calcConfig, options);
}

// Otherwise preserve the existing context-first behavior.
if (value == null) {
    value =
        context?.entities?.[inputName] ??
        context?.[inputName] ??
        null;
}

if (value == null) {



            if (inputDef.type === 'number') {
                const qText = String(question || '');
                // Count-valued inputs are extracted from explicit count cues only.
                // Never use generic money extraction for employment/participants.
                if (String(inputDef.unit || '').toLowerCase() === 'count' || /employment|employees|participants|jobs|beneficiaries/i.test(inputName)) {
                    const isParticipant = /participants|प्रतिभाग/i.test(inputName);
                    const isEmployment = /employment|employees|jobs|staff|workers|रोजगार|कर्मचारी|कामगार/i.test(inputName);
                    let m = null;
                    if (isParticipant) {
                        // Count inputs must use explicit participant/count language;
                        // never borrow unrelated money amounts from the sentence.
                        m = qText.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:participants?|प्रतिभाग(?:ी|ियों)?)/i)
                            || qText.match(/(?:participants?|प्रतिभाग(?:ी|ियों)?)[^0-9]{0,20}([0-9]+(?:[.,][0-9]+)?)/i);
                    } else if (isEmployment) {
                        m = qText.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:employment|employees?|jobs?|staff|workers?|रोजगार|कर्मचारी|कामगार)\b/i)
                            || qText.match(/(?:employment|employees?|jobs?|staff|workers?|रोजगार|कर्मचारी|कामगार)[^0-9]{0,20}([0-9]+(?:[.,][0-9]+)?)/i);
                    }
                    if (m) value = Number(m[1].replace(/,/g, ''));
                } else if (/annual_interest_paid/i.test(inputName)) {
                    // Interest subsidy uses actual annual interest paid, not loan principal.
                    const m = qText.match(/(?:annual\s+interest(?:\s+paid)?|interest\s+paid|actual\s+interest|वार्षिक\s*ब्याज|भुगतान\s*किया(?:\s+गया)?\s*ब्याज)[^0-9₹\n]{0,30}(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakh|lac|करोड़|crore|cr|लाख)?/i);
                    if (m) {
                        const amount = Number(m[1].replace(/,/g, ''));
                        const unit = String(m[2] || '').toLowerCase();
                        value = /crore|करोड़|\bcr\b/i.test(unit) ? amount * 100 : amount;
                    }
                } else if (/plant_machinery_investment/i.test(inputName)) {
                    // Support both `5 crore plant machinery` and `plant machinery 5 crore`.
                    const before = qText.match(/(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakh|lac|करोड़|crore|cr|लाख)?\s*(?:plant\s*(?:&|and)?\s*machinery|plant\s+machinery\s+investment|p\s*&\s*m|प्लांट\s*(?:एवं|और)\s*मशीनरी|मशीनरी)/i);
                    const after = qText.match(/(?:plant\s*(?:&|and)?\s*machinery|plant\s+machinery\s+investment|p\s*&\s*m|प्लांट\s*(?:एवं|और)\s*मशीनरी|मशीनरी)[^0-9₹]{0,30}(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakh|lac|करोड़|crore|cr|लाख)?/i);
                    const m = before || after;
                    if (m) {
                        const amount = Number(m[1].replace(/,/g, ''));
                        const unit = String(m[2] || '').toLowerCase();
                        value = /crore|करोड़|\bcr\b/i.test(unit) ? amount * 100 : amount;
                    }
                } else if (/weight|_kg|kg/i.test(inputName)) {
                    const m = qText.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:kg|किलो)/i);
                    if (m) value = Number(m[1].replace(/,/g, ''));
                } else if (/acres?/i.test(inputName)) {
                    const m = qText.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:acres?|एकड़)/i);
                    if (m) value = Number(m[1].replace(/,/g, ''));
                } else if (/hp/i.test(inputName)) {
                    const m = qText.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:hp|एचपी)/i);
                    if (m) value = Number(m[1].replace(/,/g, ''));
                } else if (/freight_cost/i.test(inputName)) {
                    const m = qText.match(/.*(?:freight|फ्रेट)(?:\s+(?:cost|charges?|लागत))?[^0-9₹]*?(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakh|lac|करोड़|crore|cr)?/i);
                    if (m) {
                        const amount = Number(m[1].replace(/,/g, ''));
                        const unit = String(m[2] || '').toLowerCase();
                        if (Number.isFinite(amount)) value = /crore|करोड़|\bcr\b/.test(unit) ? amount * 100 : /lakh|lac/.test(unit) ? amount : (amount >= 1000 ? amount / 100000 : amount);
                    }
                }

                const specializedInput = (String(inputDef.unit || '').toLowerCase() === 'count'
                    || /employment|employees|participants|jobs|beneficiaries/i.test(inputName)
                    || /annual_interest_paid|plant_machinery_investment/i.test(inputName));
                if (value == null && !specializedInput) value = extractGenericAmount(question, inputDef, context);

                if (value == null && !specializedInput && /age|months|participants|days|training|fairs/i.test(inputName)) {
                    const m = String(question).match(/(?:^|\s)([0-9]+(?:[.,][0-9]+)?)(?:\s|$)/i);
                    if (m) value = Number(m[1].replace(/,/g, ''));
                }
            } else if (inputDef.type === 'string') {
                value = inferEnumValue(
    question,
    inputDef,
    calcConfig,
    options
);
            }
        }

        // Use only a default explicitly declared by the active JSON calculation schema.
        // No scheme-specific or code-level fallback is introduced here.
        // Explicit/current inputs win over persisted context and schema defaults.
        if (value == null && inputDef.default !== undefined) value = inputDef.default;
        inputs[inputName] = value;
    }

    return inputs;
}

function inferRuleDrivenMissingEnums(calcConfig, inputs) {
    const completed = { ...inputs };
    const inputsDefs = (calcConfig.inputs || []).map(x => typeof x === 'string' ? { name: x, type: 'string' } : x);
    const enumDefs = inputsDefs.filter(x => x?.name && x.type === 'string');
    if (!enumDefs.length || !Array.isArray(calcConfig.rules)) return completed;

    // First keep explicit/default values when they already produce a rule.
    for (const inputDef of enumDefs) {
        const name = inputDef.name;
        const current = completed[name];
        if (current !== null && current !== undefined && current !== '') {
            const probe = { ...completed };
            let hasMatch = false;
            for (const rule of calcConfig.rules) {
                if (safeEvaluate(rule.condition || 'true', probe) === true) {
                    hasMatch = true;
                    break;
                }
            }
            if (hasMatch) continue;
        }

        // Only infer enum values from rule conditions. Values that appear only
        // inside output formulas are not sufficient evidence for an input choice:
        // an output may have a fallback branch (e.g. service => 20) and silently
        // choosing the other branch would be an unsafe guess.
        const ruleConditionText = (calcConfig.rules || [])
            .map(rule => String(rule?.condition || ''))
            .join(' || ');
        const conditionValues = [];
        const escapedName = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const conditionRe = new RegExp(
            `${escapedName}\\s*(?:===|==|!=|!==)\\s*['\"]([^'\"]+)['\"]`,
            'gi'
        );
        let conditionMatch;
        while ((conditionMatch = conditionRe.exec(ruleConditionText))) {
            conditionValues.push(String(conditionMatch[1]));
        }
        const candidates = [...new Set(conditionValues)];
        if (!candidates.length) continue;

        const matches = candidates.filter(candidate => {
            const probe = { ...completed, [name]: candidate };
            return calcConfig.rules.some(rule => safeEvaluate(rule.condition || 'true', probe) === true);
        });

        // Only infer when exactly one candidate makes the RULE SET satisfiable.
        // This keeps ambiguity safe and prevents output-formula fallbacks from
        // becoming implicit user choices.
        if (matches.length === 1) completed[name] = matches[0];
    }

    return completed;
}

/**
 * Generate reply from template
 */
function generateReply(templates, lang, variables) {
    const template = templates ? (templates[lang] || templates.en || '') : '';
    let reply = template;
    for (const [key, value] of Object.entries(variables)) {
        if (value !== null && value !== undefined) {
            reply = reply.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
        }
    }
    return reply;
}

function extractExpressionIdentifiers(expression) {
    const text = String(expression || '');
    const stripped = text.replace(/'(?:\\.|[^'])*'|"(?:\\.|[^"])*"/g, ' ').replace(/\b(?:true|false|null|undefined|NaN|Infinity|Math)\b/g, ' ').replace(/\.\s*[A-Za-z_$][A-Za-z0-9_$]*/g, ' ');
    return [...new Set(stripped.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || [])];
}

function normaliseRequestedOutput(value) {
    const v = String(value || '').trim().toLowerCase().replace(/[_-]+/g, ' ');
    if (!v) return null;
    if (/\b(?:subsidy|grant|assistance)\b/.test(v)) return 'subsidy';
    if (/\b(?:loan|bank loan|credit)\b/.test(v)) return 'bank_loan';
    if (/\b(?:own contribution|self contribution|contribution|margin money|beneficiary contribution)\b/.test(v)) return 'own_contribution';
    if (/\b(?:eligible project cost|eligible cost)\b/.test(v)) return 'eligible_project_cost';
    if (/\b(?:maximum|maximum project cost|max project cost|ceiling)\b/.test(v)) return 'max_project_cost';
    return v.replace(/\s+/g, '_');
}

function buildCalculationDependencyGraph(calcConfig) {
    const outputs = (calcConfig?.outputs || []).map(x => typeof x === 'string' ? { name: x, formula: x } : x).filter(x => x?.name);
    const outputMap = new Map(outputs.map(x => [String(x.name), x]));
    const inputDefs = (calcConfig?.inputs || []).map(x => typeof x === 'string' ? { name: x, type: 'string' } : x).filter(x => x?.name);
    const inputNames = new Set(inputDefs.map(x => String(x.name)));
    const ruleVariableNames = new Set();
    const variableToRuleInputs = new Map();
    for (const rule of (calcConfig?.rules || [])) {
        const conditionInputs = extractExpressionIdentifiers(rule?.condition || 'true').filter(id => inputNames.has(id));
        for (const key of Object.keys(rule?.variables || {})) {
            ruleVariableNames.add(key);
            const set = variableToRuleInputs.get(key) || new Set();
            for (const id of conditionInputs) set.add(id);
            variableToRuleInputs.set(key, set);
        }
    }
    function collectOutputDeps(name, seen = new Set()) {
        if (seen.has(name)) return new Set();
        seen.add(name);
        const def = outputMap.get(name);
        if (!def) return new Set();
        const deps = new Set(extractExpressionIdentifiers(def.formula || ''));
        for (const dep of [...deps]) if (outputMap.has(dep)) { deps.delete(dep); for (const nested of collectOutputDeps(dep, seen)) deps.add(nested); }
        return deps;
    }
    function requiredInputsForOutputs(targetNames) {
        const required = new Set(); const formulaDeps = new Set();
        for (const name of targetNames) for (const dep of collectOutputDeps(name)) formulaDeps.add(dep);
        for (const dep of formulaDeps) if (inputNames.has(dep)) required.add(dep);
        for (const dep of formulaDeps) if (ruleVariableNames.has(dep)) for (const id of (variableToRuleInputs.get(dep) || new Set())) required.add(id);
        return { required, formulaDeps };
    }
    return { outputs, outputMap, inputDefs, inputNames, requiredInputsForOutputs };
}


function getInputCandidateValues(inputDef, calcConfig) {
    const values = new Set(getRuleEnumValues(calcConfig, inputDef.name).map(String));
    const labelText = [inputDef.label_en, inputDef.label_hi].filter(Boolean).join(' ');
    for (const match of labelText.matchAll(/\(([^()]+)\)/g)) {
        for (const value of String(match[1]).split(/[|/]/g).map(x => x.trim()).filter(Boolean)) values.add(value);
    }
    return [...values];
}

function calculateTargetSignature(calcConfig, baseInputs, targetNames, assignment) {
    const scope = { ...baseInputs, ...assignment };
    const rule = findMatchingRule(calcConfig.rules, scope);
    if (!rule) return null;
    const outputs = calculateOutputs(calcConfig.outputs, { ...scope, ...(rule.variables || {}) });
    return targetNames.map(name => outputs[name] === undefined ? '__MISSING__' : String(outputs[name])).join('|');
}

function pruneNonInfluentialEnumInputs(calcConfig, inputs, targetNames, missingInputs) {
    const enumDefs = missingInputs.filter(x => x.type === 'string').map(x => ({
        name: x.name,
        values: getInputCandidateValues(x, calcConfig)
    }));
    if (!enumDefs.length) return new Set();
    if (enumDefs.some(x => x.values.length < 1 || x.values.length > 8)) return new Set();
    const combinations = enumDefs.reduce((n, x) => n * x.values.length, 1);
    if (combinations > 256) return new Set();

    const rows = [];
    function walk(i, assignment) {
        if (i >= enumDefs.length) {
            const signature = calculateTargetSignature(calcConfig, inputs, targetNames, assignment);
            if (signature !== null) rows.push({ assignment: { ...assignment }, signature });
            return;
        }
        const def = enumDefs[i];
        for (const value of def.values) walk(i + 1, { ...assignment, [def.name]: value });
    }
    walk(0, {});
    if (!rows.length) return new Set();

    const removable = new Set();
    for (const def of enumDefs) {
        let influential = false;
        const groups = new Map();
        for (const row of rows) {
            const fixedOthers = enumDefs.filter(x => x.name !== def.name)
                .map(x => `${x.name}=${row.assignment[x.name]}`).join('|');
            const group = groups.get(fixedOthers) || [];
            group.push(row.signature);
            groups.set(fixedOthers, group);
        }
        for (const signatures of groups.values()) {
            if (new Set(signatures).size > 1) { influential = true; break; }
        }
        if (!influential) removable.add(def.name);
    }
    return removable;
}

function inferRequestedOutputs(calcConfig, question, requestedOutput) {
    const graph = buildCalculationDependencyGraph(calcConfig);
    const defs = graph.outputs;
    if (!defs.length) return [];
    const q = normaliseValue(question);
    const explicit = normaliseRequestedOutput(requestedOutput);
    const hasExplicitOutputCue = /\b(?:subsidy|grant|loan|contribution|own contribution|bank loan|assistance|benefit|eligible cost|max(?:imum)? project cost|kitna|kitni|how much|paisa|राशि|कितना|कितनी|सब्सिडी|अनुदान|ऋण|योगदान|सहायता|लाभ)\b/i.test(q);
    const asksInterestSpecifically = /\b(?:interest|interest subsidy|annual interest|interest paid|ब्याज|ब्याज सब्सिडी|वार्षिक ब्याज|भुगतान किया गया ब्याज)\b/i.test(q);
    const mentionsLoanPrincipal = /\b(?:loan|loan amount|ऋण|लोन)\b/i.test(q);
    // A requested output may come from persisted conversational context. In
    // that case the current follow-up text may only supply missing inputs
    // (for example, `general urban`) and may not repeat the word `subsidy`.
    // The semantic slot itself is authoritative and must be carried forward.
    const trustedExplicit = explicit || null;

    // A query can explicitly request multiple outputs (`subsidy, contribution
    // and bank loan`). Never collapse that into the single parser slot.
    const directMatches = defs.map(d => {
        const name = normaliseValue(d.name).replace(/_/g, ' ');
        const labels = [d.name, d.label_en, d.label_hi].filter(Boolean).map(normaliseValue);
        let score = 0;
        if (q.includes(name) || labels.some(x => x && q.includes(x))) score = 100 + name.length;
        const nameText = `${d.name} ${labels.join(' ')}`;
        if (/subsid|grant|अनुदान|सब्सिडी/i.test(q) && /subsid|grant|अनुदान|सब्सिडी/i.test(nameText)) score += 60;
        if (/\bloan\b|ऋण|लोन/i.test(q) && /loan|ऋण|लोन/i.test(nameText)) score += 60;
        if (/contribution|yogdan|योगदान/i.test(q) && /contribution|yogdan|योगदान/i.test(nameText)) score += 60;
        if (/margin\s+money|मार्जिन\s+मनी/i.test(q) && /margin[_ ]?money|मार्जिन/i.test(nameText)) score += 60;
        return { name: String(d.name), score };
    }).filter(x => x.score > 0).sort((a,b)=>b.score-a.score);

    let matchedNames = [...new Set(directMatches.map(x => x.name))];
    // In a generic textile `subsidy` question, capital subsidy can be resolved
    // from plant/machinery + employment inputs without forcing an unrelated
    // interest-paid input. When the user mentions a loan or interest, include the
    // interest subsidy output too; its dependency then correctly requires actual
    // annual interest paid rather than treating the loan principal as interest.
    if (!asksInterestSpecifically && !mentionsLoanPrincipal && /\bsubsidy\b|सब्सिडी/i.test(q)) {
        const capitalOnly = matchedNames.filter(name => /capital_subsidy/i.test(name));
        if (capitalOnly.length) matchedNames = capitalOnly;
    }
    if (matchedNames.length >= 2) return matchedNames;
    if (trustedExplicit) {
        const exact = defs.find(d => String(d.name).toLowerCase() === trustedExplicit);
        if (exact) return [String(exact.name)];
        const fuzzy = defs.find(d => [d.name,d.label_en,d.label_hi].filter(Boolean).some(v => normaliseValue(v).replace(/_/g,' ').includes(trustedExplicit.replace(/_/g,' '))));
        if (fuzzy) return [String(fuzzy.name)];
    }
    if (matchedNames.length === 1) return matchedNames;
    return defs.map(d=>String(d.name));
}

/**
 * Main dynamic calculation engine
 * 🔥 FIX: Rewritten to use new functions and handle failures gracefully.
 */
function calculateDynamically(scheme, question, lang, context = {}) {
    if (!scheme || !scheme.calculation) {
        return null;
    }
    
    // const calcConfig = scheme.calculation;

    // // 1️⃣ Extract inputs
    // const inputs = extractInputs(calcConfig, question, context);

const calcConfig = scheme.calculation;

// 1️⃣ Extract inputs. No scheme ID/name knowledge is required here.
let inputs = extractInputs(calcConfig, question, context, {});
inputs = inferRuleDrivenMissingEnums(calcConfig, inputs);

// 2️⃣ Require only inputs that can affect the requested output.
const requestedOutput = context?.requestedOutput || context?.requested_output || null;
const dependencyGraph = buildCalculationDependencyGraph(calcConfig);
const requestedOutputs = context?.forceAllOutputs
    ? dependencyGraph.outputs.map(d => String(d.name))
    : inferRequestedOutputs(calcConfig, question, requestedOutput);
const dependencyAnalysis = dependencyGraph.requiredInputsForOutputs(requestedOutputs);
// A previous incomplete calculation may have explicitly asked the user for a
// declared input that a narrower output slice could otherwise prune as
// non-influential for one numeric value (for example PMEGP sector when asking
// only for subsidy at the project-cost cap). Preserve that requirement across
// the conversational follow-up. The field names still come only from the
// canonical calculation.inputs schema; nothing scheme-specific is hardcoded.
const preservedMissingInputs = new Set(
    Array.isArray(context?.preserveMissingCalculationInputs)
        ? context.preserveMissingCalculationInputs.map(String)
        : []
);
const requiredInputNames = new Set([
    ...dependencyAnalysis.required,
    ...preservedMissingInputs
]);

const missingInputs = [];
const extractLabelOptions = (label) => {
    const text = String(label || '');
    const matches = [...text.matchAll(/\(([^()]+)\)/g)].flatMap(m => String(m[1]).split(/[|/]/g).map(x => x.trim()).filter(Boolean));
    return matches.length > 1 ? matches : [];
};
for (const inputDef0 of (calcConfig.inputs || [])) {
    const inputDef = typeof inputDef0 === 'string' ? { name: inputDef0, type: 'string' } : inputDef0;
    if (!inputDef?.name || !requiredInputNames.has(String(inputDef.name))) continue;
    const value = inputs[inputDef.name];
    if (value === null || value === undefined || value === '') {
        const ruleOptions = getRuleEnumValues(calcConfig, inputDef.name);
        const labelHi = inputDef.label_hi || inputDef.name.replace(/_/g, ' ');
        const labelEn = inputDef.label_en || inputDef.name.replace(/_/g, ' ');
        const labelOptions = [...extractLabelOptions(labelEn), ...extractLabelOptions(labelHi)];
        missingInputs.push({ name: inputDef.name, type: inputDef.type, label_hi: labelHi, label_en: labelEn, options: [...new Set([...ruleOptions, ...labelOptions])] });
    }
}
    const removableEnumInputs = pruneNonInfluentialEnumInputs(calcConfig, inputs, requestedOutputs, missingInputs);
    if (removableEnumInputs.size) {
        for (let i = missingInputs.length - 1; i >= 0; i--) {
            const name = String(missingInputs[i]?.name || '');
            if (removableEnumInputs.has(name) && !preservedMissingInputs.has(name)) missingInputs.splice(i, 1);
        }
    }

    if (missingInputs.length) {
        const formatInput = (item, langCode) => {
            const label = langCode === 'hi' ? item.label_hi : item.label_en;
            const options = Array.isArray(item.options) ? item.options.map(v => String(v)).filter(Boolean) : [];
            const opts = options.length ? ` (${options.join(' / ')})` : '';
            return `• ${label}${opts}`;
        };
        const labelsHi = missingInputs.map(x => formatInput(x, 'hi')).join('\n');
        const labelsEn = missingInputs.map(x => formatInput(x, 'en')).join('\n');
        return {
            reply: lang === 'hi'
                ? `सटीक गणना के लिए कृपया यह जानकारी दें:\n${labelsHi}`
                : `I need these details to calculate this accurately:\n${labelsEn}`,
            mode: 'clarification_needed',
            missingInputs: missingInputs.map(x => x.name),
            missingInputDetails: missingInputs
        };
    }

    // 3️⃣ Find matching rule
    const matchedRule = findMatchingRule(calcConfig.rules, inputs);

    if (!matchedRule) {
        // Generic lower-bound rule handling. When the canonical schema has a
        // single numeric threshold rule such as `participants >= 100`, falling
        // below that threshold means the benefit is not triggered; do not turn
        // this into an unhelpful generic calculation error.
        if (Array.isArray(calcConfig.rules) && calcConfig.rules.length === 1) {
            const condition = String(calcConfig.rules[0]?.condition || '');
            const thresholdMatch = condition.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*>=\s*(\d+(?:\.\d+)?)\s*$/);
            if (thresholdMatch) {
                const inputName = thresholdMatch[1];
                const threshold = Number(thresholdMatch[2]);
                const actual = Number(inputs[inputName]);
                if (Number.isFinite(actual) && Number.isFinite(threshold) && actual < threshold) {
                    const outputDefs = (calcConfig.outputs || []).map(x => typeof x === 'string' ? { name: x } : x).filter(x => x?.name);
                    const zeroResults = Object.fromEntries(outputDefs.map(x => [x.name, 0]));
                    const label = (calcConfig.inputs || []).map(x => typeof x === 'string' ? { name:x } : x).find(x => x?.name === inputName)?.label_hi || inputName.replace(/_/g, ' ');
                    return {
                        reply: lang === 'hi'
                            ? `❌ न्यूनतम आवश्यकता पूरी नहीं हुई। **${label}: ${actual}** है, जबकि कम-से-कम **${threshold}** आवश्यक है। इसलिए इस गणना के तहत प्रोत्साहन/लाभ **₹0** है।`
                            : `❌ The minimum requirement is not met. **${label}: ${actual}**, while at least **${threshold}** is required. Therefore the benefit under this calculation is **₹0**.`,
                        mode: 'calculation',
                        result: zeroResults,
                        inputs,
                        rule: calcConfig.rules[0],
                        ineligibleByThreshold: true
                    };
                }
            }
        }
        return {
            reply: lang === 'hi'
                ? 'आपके दिए गए विवरण के लिए कोई उपयुक्त गणना नियम नहीं मिला।'
                : 'No suitable calculation rule was found for the details you provided.',
            mode: 'info_get'
        };
    }

    // 4️⃣ Calculate outputs (with proper dependency resolution)
    const initialScope = { ...inputs, ...(matchedRule.variables || {}) };
    const calculatedOutputs = calculateOutputs(calcConfig.outputs, initialScope);

    // Check if any outputs were calculated
    if (Object.keys(calculatedOutputs).length === 0) {
        return {
            reply: lang === 'hi'
                ? 'गणना संभव नहीं हो सकी। कृपया अपने इनपुट की जांच करें।'
                : 'The calculation could not be completed. Please check your inputs.',
            mode: 'info_get'
        };
    }

    // 5️⃣ Prepare variables for template
    const templateVars = { ...inputs, ...calculatedOutputs, ...(matchedRule.variables || {}) };
    const outputDefs = dependencyGraph.outputs;
    const scopedOutputNames = requestedOutputs.length ? requestedOutputs : outputDefs.map(d => String(d.name));
    const isNarrowOutputRequest = scopedOutputNames.length < outputDefs.length && scopedOutputNames.length > 0;

    // 6️⃣ Generate only the output(s) requested by the user.
    let reply;
    if (isNarrowOutputRequest) {
        const rows = outputDefs.filter(d => scopedOutputNames.includes(String(d.name)))
            .filter(d => calculatedOutputs[d.name] !== undefined && calculatedOutputs[d.name] !== null)
            .map(d => `• **${lang === 'hi' ? (d.label_hi || d.name) : (d.label_en || d.name)}:** ${calculatedOutputs[d.name]}`);
        reply = rows.join('\n') || generateReply(calcConfig.templates, lang, templateVars);
    } else {
        reply = generateReply(calcConfig.templates, lang, templateVars);
    }

    // Human-readable rate rendering for rules expressed in lakh-per-unit.
    // Example: 0.07 lakh/unit is ₹7,000/unit. Keep the canonical numeric
    // variable untouched for calculations; only normalize its presentation.
    const lakhRateEntries = Object.entries(matchedRule.variables || {}).filter(([k, v]) => /(?:per_participant|per_unit|per_item).*_lakh$/i.test(k) && Number.isFinite(Number(v)));
    for (const [, rawRate] of lakhRateEntries) {
        const lakhRate = Number(rawRate);
        const rupeeRate = lakhRate * 100000;
        const rupeeText = Number.isInteger(rupeeRate) ? `₹${rupeeRate.toLocaleString('en-IN')}` : `₹${rupeeRate.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
        const lakhText = String(lakhRate);
        reply = reply.replace(new RegExp(`₹\\s*${lakhText.replace('.', '\\.') }\\s*लाख`, 'g'), `${rupeeText} (${lakhText} लाख)`);
        reply = reply.replace(new RegExp(`₹\\s*${lakhText.replace('.', '\\.') }\\s*Lakh`, 'gi'), `${rupeeText} (${lakhText} Lakh)`);
    }

    // 7️⃣ Add a compact, schema-driven summary table for the UI. Values and
    // labels come from the canonical calculation definition; no scheme-specific
    // output names are hardcoded here.
    const inputDefs = (calcConfig.inputs || []).map(x => typeof x === 'string' ? { name: x } : x);
    const labelFor = (d) => lang === 'hi' ? (d.label_hi || d.name) : (d.label_en || d.name);
    const formatValue = (v) => v === null || v === undefined || v === '' ? '—' : String(v);
    const inputRows = inputDefs.filter(d => inputs[d.name] !== undefined && inputs[d.name] !== null && inputs[d.name] !== '').map(d => `| ${labelFor(d)} | ${formatValue(inputs[d.name])} |`);
    const outputRows = outputDefs.filter(d => scopedOutputNames.includes(String(d.name)) && calculatedOutputs[d.name] !== undefined && calculatedOutputs[d.name] !== null).map(d => `| ${labelFor(d)} | ${formatValue(calculatedOutputs[d.name])} |`);
    const summary = [];
    if (!isNarrowOutputRequest) {
        summary.push(lang === 'hi' ? '### 📊 गणना का सारांश' : '### 📊 Calculation Summary');
        if (inputRows.length) summary.push(lang === 'hi' ? '\n**इनपुट**\n\n| इनपुट | मान |\n|---|---|\n' + inputRows.join('\n') : '\n**Inputs**\n\n| Input | Value |\n|---|---|\n' + inputRows.join('\n'));
        if (outputRows.length) summary.push(lang === 'hi' ? '\n**परिणाम**\n\n| परिणाम | राशि/मान |\n|---|---|\n' + outputRows.join('\n') : '\n**Results**\n\n| Result | Value |\n|---|---|\n' + outputRows.join('\n'));
        reply = `${summary.join('\n')}\n\n${reply}`;
    }

    // 8️⃣ Add note if available and not already in reply
    const notes = lang === 'hi' ? calcConfig.notes_hi : calcConfig.notes_en;
    if (!isNarrowOutputRequest && notes && Array.isArray(notes)) {
        reply += '\n\n### 📌 महत्वपूर्ण नोट्स\n' + notes.map(n => `- ${n}`).join('\n');
    }

    return {
        reply: reply,
        mode: 'calculation',
        result: calculatedOutputs,
        inputs: inputs,
        rule: matchedRule
    };
}


function analyzeCalculationRequirements(scheme, question, context = {}) {
    if (!scheme || !scheme.calculation) return null;
    const calcConfig = scheme.calculation;
    const requestedOutput = context?.requestedOutput || context?.requested_output || null;
    const requestedOutputs = inferRequestedOutputs(calcConfig, question, requestedOutput);
    const dependencyGraph = buildCalculationDependencyGraph(calcConfig);
    const dependencyAnalysis = dependencyGraph.requiredInputsForOutputs(requestedOutputs);
    const inputs = extractInputs(calcConfig, question, context);
    const missing = [];
    for (const inputDef0 of (calcConfig.inputs || [])) {
        const inputDef = typeof inputDef0 === 'string' ? { name: inputDef0, type: 'string' } : inputDef0;
        if (!inputDef?.name || !dependencyAnalysis.required.has(String(inputDef.name))) continue;
        const value = inputs[inputDef.name];
        if (value === null || value === undefined || value === '') {
            const ruleOptions = getRuleEnumValues(calcConfig, inputDef.name);
            missing.push({ name: inputDef.name, type: inputDef.type, label_en: inputDef.label_en, label_hi: inputDef.label_hi, options: [...new Set(ruleOptions)] });
        }
    }
    const removable = pruneNonInfluentialEnumInputs(calcConfig, inputs, requestedOutputs, missing);
    const effectiveMissing = missing.filter(x => !removable.has(x.name));
    return {
        requestedOutputs,
        inputs,
        structurallyRequiredInputs: [...dependencyAnalysis.required],
        missingInputs: effectiveMissing.map(x => x.name),
        removableInputs: [...removable],
        formulaDependencies: [...dependencyAnalysis.formulaDeps]
    };
}

module.exports = { calculateDynamically, analyzeCalculationRequirements };
