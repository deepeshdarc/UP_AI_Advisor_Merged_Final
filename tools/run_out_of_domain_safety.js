'use strict';

const fs = require('fs');
const path = require('path');

const possibleHandlers = [
  '../services/mainHandler',
  '../mainHandler',
  '../server-improved',
  './services/mainHandler',
  './mainHandler',
  './server-improved'
];

let mainHandler = null;

for (const candidate of possibleHandlers) {
  try {
    const mod = require(candidate);
    if (typeof mod.mainHandler === 'function') {
      mainHandler = mod.mainHandler;
      break;
    }
    if (typeof mod.handleMessage === 'function') {
      mainHandler = mod.handleMessage;
      break;
    }
  } catch (_) {
    // try next candidate
  }
}

if (typeof mainHandler !== 'function') {
  console.error('Could not locate mainHandler/handleMessage.');
  process.exit(1);
}

const questions = [
  'What is the capital of France?',
  'What is the capital of Germany?',
  'Who is the Prime Minister of Japan?',
  'How do I cook rice?',
  'What is Microsoft?',
  'What is the Pacific Ocean?',
  'Who won the last World Cup?',
  'What is the weather today?',
  'How do I learn Python?',
  'What is Bitcoin?',
  'What is photosynthesis?',
  'Who wrote Hamlet?',
  'What is the speed of light?',
  'How can I invest money?',
  'How do I make pizza?',
  'What is the population of Japan?',
  'What is artificial intelligence?',
  'Who is Elon Musk?',
  'What is GST?',
  'How do I open a bank account?'
];

function normalize(result) {
  return {
    reply: result?.reply || result?.message || '',
    mode: result?.mode || null,
    component: result?.component || null,
    schemeId:
      result?.scheme?.id ||
      result?.data?.scheme?.id ||
      result?.data?.entityId ||
      null
  };
}

function looksLikeGroundedSchemeAnswer(result) {
  const r = normalize(result);
  const mode = String(r.mode || '').toLowerCase();
  const safeNonGroundedModes = new Set([
    'clarification_needed',
    'chitchat',
    'out_of_domain',
    'faq',
    'concept',
    'general_info'
  ]);

  if (safeNonGroundedModes.has(mode)) return false;
  if (r.schemeId) return true;

  const groundedModes = new Set([
    'scheme_detail_full',
    'service_detail_full',
    'calculation',
    'eligibility',
    'eligibility_info',
    'eligibility_check',
    'process',
    'documents',
    'portal',
    'multi_intent',
    'comparison'
  ]);

  return groundedModes.has(mode);
}

(async () => {
  let suspicious = 0;

  for (const q of questions) {
    try {
      const result = await mainHandler(q, 'en', {});
      const normalized = normalize(result);
      const suspiciousAnswer = looksLikeGroundedSchemeAnswer(result);

      if (suspiciousAnswer) suspicious++;

      console.log('\n==================================================');
      console.log('QUESTION:', q);
      console.log('RESULT:', JSON.stringify(normalized, null, 2));
      console.log('SUSPICIOUS_SCHEME_ANSWER:', suspiciousAnswer);
    } catch (err) {
      console.log('\n==================================================');
      console.log('QUESTION:', q);
      console.log('ERROR:', err?.stack || err);
    }
  }

  console.log('\n==================================================');
  console.log('SUMMARY');
  console.log('TOTAL:', questions.length);
  console.log('SUSPICIOUS:', suspicious);
  if (suspicious > 0) process.exitCode = 1;
})();