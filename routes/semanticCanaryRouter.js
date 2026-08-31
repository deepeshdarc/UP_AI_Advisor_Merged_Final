'use strict';
const express = require('express');
const { getSchemeData } = require('../services/schemeData');
const { mainHandler } = require('../services/mainHandler');
const { interpret } = require('../services/universalSemanticInterpreterV2');
const helpers = require('../utils/helpers');

function isService(r) { return !!r && (r.record_type === 'Service' || r._isService || String(r.type || '').toLowerCase() === 'concept'); }
function collectRuntimeIds(result, records) {
  const ids = new Set(); const add = x => { if (x && typeof x === 'string') ids.add(x); };
  add(result?.scheme?.id); add(result?.activeEntity?.id);
  for (const x of Array.isArray(result?.schemes) ? result.schemes : []) { add(x?.id); }
  for (const x of Array.isArray(result?.candidates) ? result.candidates : []) { add(x?.id); }
  const text = String(result?.reply || '').toLowerCase();
  for (const r of records) if (!isService(r) && r?.id) {
    for (const n of [r.name,r.name_hi,r.short_name].filter(Boolean)) if (String(n).length > 3 && text.includes(String(n).toLowerCase())) add(r.id);
  }
  return [...ids];
}
function parity(plan, runtime, records) {
  const expected = plan.entities.filter(e => e.type === 'scheme').map(e => e.id);
  const actual = collectRuntimeIds(runtime, records);
  const missing = expected.filter(id => !actual.includes(id));
  const hardGap = (plan.action === 'multi_target' || expected.length > 1) ? missing.length > 0 : false;
  const comparisonGap = plan.action === 'comparison' && expected.length >= 2 ? missing.length > 0 : false;
  return { ok: !(hardGap || comparisonGap), expected, actual, missing, hardGap, comparisonGap };
}
function createRouter() {
  const router = express.Router();
  router.post('/api/ask-canary', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) return res.status(400).json({ success:false, error:'Question is required.' });
      const sessionId = String(req.body?.sessionId || 'canary-default');
      const records = await getSchemeData();
      const lang = helpers.detectLanguage(question);
      const context = {
        sessionId,
        allSchemes: records,
        schemes: records.filter(r => !isService(r)),
        services: records.filter(isService),
        context: {}
      };
      const semanticPlan = interpret(question, records);
      const golden = await mainHandler(question, lang, context);
      const check = parity(semanticPlan, golden, records);
      return res.json({
        success:true,
        canaryVersion:'18.2-canary-1',
        golden,
        semanticPlan,
        parity:check,
        fallbackUsed:false,
        note:'Read-only canary. /api/ask remains unchanged.'
      });
    } catch (err) {
      console.error('❌ SEMANTIC CANARY ERROR:', err);
      return res.status(500).json({ success:false, error:'Semantic canary failed.' });
    }
  });
  return router;
}
module.exports = { createRouter };
