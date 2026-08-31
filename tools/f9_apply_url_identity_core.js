'use strict';

const fs = require('fs');
const path = require('path');

const target = path.join('services', 'queryParser.js');
const source = fs.readFileSync(target, 'utf8');

function fail(message) {
  console.error('ERROR:', message);
  process.exit(1);
}

if (!source.includes('function parseQuery(question, records = [], aliases = {}, context = {}) {')) {
  fail('parseQuery() signature not found; refusing to modify');
}

const backup = `${target}.f9_url_identity_core_backup`;
if (!fs.existsSync(backup)) {
  fs.copyFileSync(target, backup);
  console.log('BACKUP CREATED:', backup);
}

const helperMarker = 'function buildUrlIdentityResolutionQuestion(';

if (!source.includes(helperMarker)) {
  const helper = String.raw`
function buildUrlIdentityResolutionQuestion(question, records = []) {
  const original = String(question || '').normalize('NFKC');

  const urlRe = /https?:\/\/[^\s<>()]+/gi;
  if (!urlRe.test(original)) return original;

  const stripped = original
    .replace(urlRe, ' ')
    .replace(/[()[\]{}.,:;!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return '';

  const canonicalMentioned = records.some(r => {
    const values = [
      r?.id,
      r?.name,
      r?.name_hi,
      r?.short_name
    ]
      .filter(Boolean)
      .map(v => String(v).normalize('NFKC').toLowerCase().trim());

    return values.some(v => v.length >= 3 && stripped.toLowerCase().includes(v));
  });

  return canonicalMentioned ? original : stripped;
}

`;

  const insertAt = source.indexOf('function parseQuery(question, records = [], aliases = {}, context = {}) {');
  const newSource = source.slice(0, insertAt) + helper + source.slice(insertAt);
  fs.writeFileSync(target, newSource, 'utf8');
  console.log('PATCHED: URL identity helper inserted');
}

let current = fs.readFileSync(target, 'utf8');

const oldResolve = `  let { best, candidates, ambiguous } = resolveEntity(question, resolutionRecords);`;

const newResolve = `  const identityResolutionQuestion = buildUrlIdentityResolutionQuestion(question, resolutionRecords);
  let { best, candidates, ambiguous } = resolveEntity(identityResolutionQuestion, resolutionRecords);`;

if (current.includes(oldResolve)) {
  current = current.replace(oldResolve, newResolve);
  console.log('PATCHED: primary entity resolution now uses URL-neutral identity query');
} else if (!current.includes(newResolve)) {
  fail('primary resolveEntity() call not found');
}

const oldFuzzy = `    const refined = resolveSpecificFuzzyCandidate(question, resolutionRecords, { best, candidates, ambiguous });`;

const newFuzzy = `    const refined = resolveSpecificFuzzyCandidate(identityResolutionQuestion, resolutionRecords, { best, candidates, ambiguous });`;

if (current.includes(oldFuzzy)) {
  current = current.replace(oldFuzzy, newFuzzy);
  console.log('PATCHED: fuzzy entity resolution now uses URL-neutral identity query');
}

const oldEvidence = `    const evidence = salientTokenEvidence(question, resolutionRecords);`;

const newEvidence = `    const evidence = salientTokenEvidence(identityResolutionQuestion, resolutionRecords);`;

if (current.includes(oldEvidence)) {
  current = current.replace(oldEvidence, newEvidence);
  console.log('PATCHED: salient-token entity resolution now uses URL-neutral identity query');
}

fs.writeFileSync(target, current, 'utf8');

console.log('F9 URL IDENTITY CORE FIX COMPLETED');
console.log('Target:', target);
console.log('Backup:', backup);


