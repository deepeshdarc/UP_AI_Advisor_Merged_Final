const assert = require('assert');
const schemes = require('../public/schemes.json');
const { enforceSourceAuthority } = require('../services/sourceAuthorityGate');

const list = Array.isArray(schemes) ? schemes : schemes.schemes;
const minimumReviewDate = '2026-08-25';
const reviewed = new Set([
  'INFRA-003','CREDIT-001','TECH-002','TECH-003','CAP-001','INFRA-002','TECH-007',
  'AWARD-001','INFRA-005','INFRA-006','MKT-001','MKT-002','MKT-003','TECH-001','CREDIT-002','CREDIT-003','CREDIT-004','INFRA-004','INFRA-001','CAP-002','MKT-004',
  'TECH-004','TECH-005','TECH-006','TECH-008','MKT-005','MKT-006','MKT-007','MKT-008','MKT-009','CAP-003','CAP-004','SOCIAL-001','SOCIAL-003','AWARD-002','CREDIT-005','SOCIAL-002','MKT-010','SOCIAL-004','AWARD-003','AWARD-004'
]);

for (const record of list) {
  if (reviewed.has(record.id)) {
    assert.ok(record.last_updated && record.last_updated >= minimumReviewDate, `${record.id}: verification date missing/stale`);
    assert.ok(record.source_url, `${record.id}: source URL missing`);
  } else {
    assert.ok(!record.last_updated, `${record.id}: unverified record received synthetic last_updated`);
  }
}

const scheme = list.find(r => r.id === 'INFRA-003');
const result = enforceSourceAuthority({
  reply: 'Test factual answer',
  mode: 'scheme_detail_full',
  scheme
}, 'ODOP CFC kya hai?', 'hi', { schemes: list, services: [] });
assert.ok(result.reply.includes(scheme.last_updated), 'User-facing source footer missing record verification date');
console.log(`✅ Source verification-date governance: ${reviewed.size} reviewed records dated, ${list.length - reviewed.size} untouched, footer date visible`);
