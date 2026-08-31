// Generic, registry-driven semantic input extraction helpers.
// This module does not know any scheme IDs, scheme names, or scheme-specific rules.

function normalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[“”‘’]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseAmountToken(numberText, unitText) {
  const n = Number(String(numberText).replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = normalize(unitText);
  if (/^(crore|करोड़|करोड़)$/.test(unit)) return n * 100; // canonical internal unit: lakh
  return n; // canonical internal unit: lakh
}

function convertCanonicalLakhToDeclaredUnit(lakhValue, sourceUnit, declaredUnit) {
  const src = normalize(sourceUnit);
  const dst = normalize(declaredUnit);
  const value = Number(lakhValue);
  if (!Number.isFinite(value)) return null;
  if (/^(crore|करोड़|करोड़)$/.test(dst)) return value / 100;
  if (/^(lakh|lac|लाख)$/.test(dst)) return value;
  // Unknown/custom numeric units: preserve the canonical value rather than
  // inventing a conversion that the registry did not define.
  return value;
}

function extractAmountsWithSpans(question) {
  const q = String(question || '').normalize('NFKC');
  const re = /\b(\d+(?:[.,]\d+)?)\s*(lakh|lac|crore)\b|\b(\d+(?:[.,]\d+)?)\s*(लाख|करोड़|करोड़)\b/gi;
  const out = [];
  let m;
  while ((m = re.exec(q))) {
    const numberText = m[1] || m[3];
    const unitText = m[2] || m[4];
    const amount = parseAmountToken(numberText, unitText);
    if (amount == null) continue;
    out.push({
      amount,
      amount_unit: /crore|करोड़|करोड़/i.test(unitText) ? 'crore' : 'lakh',
      raw: m[0],
      start: m.index,
      end: re.lastIndex
    });
  }
  return out;
}

function getDeclaredNumericInputs(record) {
  const inputs = Array.isArray(record?.calculation?.inputs) ? record.calculation.inputs : [];
  return inputs
    .map(input => typeof input === 'string' ? { name: input } : input)
    .filter(input => input && input.name)
    .filter(input => String(input.type || 'number').toLowerCase() === 'number')
    .map(input => ({
      name: String(input.name),
      unit: input.unit || null,
      label_hi: input.label_hi || null,
      label_en: input.label_en || null
    }));
}

const GENERIC_INPUT_WORDS = new Set([
  'amount','cost','project','project cost','investment','loan','loan amount',
  'funding','finance','financing','money','paisa','paise','rashi','राशि',
  'लागत','निवेश','ऋण','लोन','फंडिंग','पैसा','परियोजना','project amount',
  'value','number','input','the','a','an','of','for','is','are','was','were',
  'hai','he','h','ka','ki','ke','mein','me','में','का','की','के','है','हैं'
]);

function semanticPhrasesForInput(input) {
  const values = [input.name, input.label_hi, input.label_en]
    .filter(Boolean)
    .flatMap(v => {
      const n = normalize(v);
      const stripped = n
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b(?:in|per|unit|units)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return [n, stripped];
    });

  const phrases = new Set();
  for (const value of values) {
    if (!value) continue;
    if (!GENERIC_INPUT_WORDS.has(value)) phrases.add(value);
    const tokens = value.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      // Also permit the meaningful right-most noun phrase, e.g. "loan amount".
      for (let i = 0; i < tokens.length; i++) {
        const tail = tokens.slice(i).join(' ');
        if (tail.length >= 4 && !GENERIC_INPUT_WORDS.has(tail)) phrases.add(tail);
      }
    }
  }
  return [...phrases].sort((a, b) => b.length - a.length);
}

function findLabeledAmount(question, input) {
  const q = normalize(question);
  const amounts = extractAmountsWithSpans(question);
  if (!amounts.length) return null;
  const phrases = semanticPhrasesForInput(input);
  for (const phrase of phrases) {
    const p = escapeRegExp(phrase);
    const patterns = [
      new RegExp(`(?:^|\\s)${p}(?:\\s*(?:is|=|:|of|का|की|के|है|हैं|में|mein|me))?\\s*(\\d+(?:[.,]\\d+)?)\\s*(lakh|lac|crore|लाख|करोड़|करोड़)\\b`, 'i'),
      new RegExp(`\\b(\\d+(?:[.,]\\d+)?)\\s*(lakh|lac|crore|लाख|करोड़|करोड़)\\s+(?:is\\s+)?${p}(?:\\s*(?:is|=|:|का|की|के|है|हैं|में|mein|me))?\\b`, 'i')
    ];
    for (const pattern of patterns) {
      const match = q.match(pattern);
      if (match) {
        const canonicalLakh = parseAmountToken(match[1], match[2]);
        const declaredValue = convertCanonicalLakhToDeclaredUnit(canonicalLakh, match[2], input.unit);
        if (declaredValue != null) {
          return {
            amount: declaredValue,
            amount_unit: normalize(input.unit || match[2]) || match[2],
            source: 'labeled_input'
          };
        }
      }
    }
  }
  return null;
}
/**
 * Extracts declared calculation inputs from natural language using only the
 * active record's calculation.inputs metadata. No scheme-specific knowledge is
 * encoded here.
 */
function extractDeclaredCalculationInputs(question, record) {
  const declared = getDeclaredNumericInputs(record);
  if (!declared.length) return {};

  const amounts = extractAmountsWithSpans(question);
  if (!amounts.length) return {};

  const result = {};
  const labeledSpans = new Set();

  for (const input of declared) {
    const labeled = findLabeledAmount(question, input);
    if (!labeled) continue;
    result[input.name] = labeled.amount;
    result[`${input.name}_unit`] = labeled.amount_unit;
  }

  // Avoid assigning a generic amount twice. Scan each extracted amount against
  // the normalized text immediately around it; if it sits in the vicinity of an
  // input's declared phrase, treat it as labeled and leave it out of fallback.
  for (const amount of amounts) {
    const left = normalize(String(question || '').slice(Math.max(0, amount.start - 60), amount.start));
    const right = normalize(String(question || '').slice(amount.end, Math.min(String(question || '').length, amount.end + 30)));
    const nearby = `${left} ${right}`;
    const matchedInput = declared.find(input => semanticPhrasesForInput(input).some(phrase => nearby.includes(phrase)));
    if (matchedInput && result[matchedInput.name] != null) labeledSpans.add(`${amount.start}:${amount.end}`);
  }

  const unassignedAmounts = amounts.filter(a => !labeledSpans.has(`${a.start}:${a.end}`));
  const unassignedInputs = declared.filter(input => result[input.name] == null);
  // Never assign a currency amount to a count-valued input such as employment
  // or participants. Those inputs are resolved by their explicit count cues in
  // the dynamic calculator. This prevents `250 employment ... 10 lakh interest`
  // from being cross-assigned as employment=10.
  const amountInputs = unassignedInputs.filter(input => {
    const unit = normalize(input.unit || '');
    const name = normalize(input.name);
    // Generic pairing is only for ordinary amount fields. Specialized fields
    // such as plant & machinery and actual annual interest require explicit
    // wording so nearby values like `loan 6 lakh` cannot be misclassified.
    return unit !== 'count'
      && !/employment|employees|participants|jobs|beneficiaries|staff|workers|रोजगार|कर्मचारी|प्रतिभाग/i.test(name)
      && !/plant machinery|plant and machinery|plant & machinery|plant_machinery|annual interest|interest paid|actual interest|वार्षिक ब्याज|भुगतान किया.*ब्याज/i.test(name);
  });

  // If only one declared amount-valued input exists, the generic amount is that input.
  if (amountInputs.length === 1 && unassignedAmounts.length >= 1) {
    const input = amountInputs[0];
    const amount = unassignedAmounts[0];
    result[input.name] = convertCanonicalLakhToDeclaredUnit(amount.amount, amount.amount_unit, input.unit);
    result[`${input.name}_unit`] = normalize(input.unit || amount.amount_unit) || amount.amount_unit;
  } else if (unassignedAmounts.length === amountInputs.length && unassignedAmounts.length > 1) {
    // Deterministic left-to-right pairing is safe only when cardinality matches.
    amountInputs.forEach((input, i) => {
      const amount = unassignedAmounts[i];
      result[input.name] = convertCanonicalLakhToDeclaredUnit(amount.amount, amount.amount_unit, input.unit);
      result[`${input.name}_unit`] = normalize(input.unit || amount.amount_unit) || amount.amount_unit;
    });
  }

  return result;
}

module.exports = {
  normalize,
  extractAmountsWithSpans,
  getDeclaredNumericInputs,
  extractDeclaredCalculationInputs,
  convertCanonicalLakhToDeclaredUnit
};
