const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'public', 'processTemplates.json');
let cache = null;

const normalizeStep = (value) => String(value || '')
  .replace(/^\s*\d+[.)]\s*/, '')
  .replace(/\s+/g, ' ')
  .trim();

function loadTemplates() {
  if (!cache) {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    cache = parsed && parsed.templates && typeof parsed.templates === 'object' ? parsed.templates : {};
  }
  return cache;
}

function asSteps(value) {
  if (Array.isArray(value)) return value.map(normalizeStep).filter(Boolean);
  if (value == null || value === '') return [];
  return String(value).split(/\r?\n|(?=\d+[.)]\s)/).map(normalizeStep).filter(Boolean);
}

function normalizeText(value) {
  return String(value || '').toLowerCase().normalize('NFKC').replace(/[_–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function recordCorpus(raw = {}) {
  return [
    raw.id, raw.scheme_id, raw.name, raw.name_hi, raw.short_name, raw.department,
    raw.category, raw.category_hi, raw.sector, raw.scheme_type, raw.implementing_agency,
    raw.official_portal, raw.application_portal, raw.go_link,
    ...(Array.isArray(raw.keywords) ? raw.keywords : []),
    ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : []),
    ...(Array.isArray(raw.hinglish_queries) ? raw.hinglish_queries : []),
  ].filter(Boolean).map(normalizeText).join(' ');
}

function selectorMatches(raw, selector = null) {
  if (!selector || typeof selector !== 'object') return false;
  const corpus = recordCorpus(raw);
  const any = Array.isArray(selector.any) ? selector.any : [];
  const all = Array.isArray(selector.all) ? selector.all : [];
  const domains = Array.isArray(selector.domains) ? selector.domains : [];
  if (!any.length && !all.length && !domains.length) return false;
  const anyHit = !any.length || any.some(v => corpus.includes(normalizeText(v)));
  const allHit = !all.length || all.every(v => corpus.includes(normalizeText(v)));
  const domainHit = !domains.length || domains.some(v => corpus.includes(normalizeText(v)));
  return anyHit && allHit && domainHit;
}

function inferTemplateId(raw = {}, templates = {}) {
  const explicit = String(raw.process_template_id || '').trim();
  if (explicit && templates[explicit]) return explicit;
  for (const [id, template] of Object.entries(templates)) {
    if (selectorMatches(raw, template?.selector)) return id;
  }
  const portal = normalizeText(raw.official_portal || raw.application_portal || raw.go_link);
  if (portal) {
    for (const [id, template] of Object.entries(templates)) {
      const domains = Array.isArray(template?.portal_selector?.domains) ? template.portal_selector.domains : [];
      if (domains.some(d => portal.includes(normalizeText(d)))) return id;
    }
  }
  return templates.portal_guided ? 'portal_guided' : 'dic_guided';
}

function getProcessDefinition(raw, lang = 'hi') {
  const record = raw || {};
  const exact = record.application_process || record.process || record.process_steps || record.application_steps || [record.process_tier_1, record.process_tier_2, record.process_tier_3].filter(Boolean);
  const exactHi = record.application_process_hi_status === 'generated_guidance_not_official_process' ? null : record.application_process_hi;
  const exactValue = lang === 'hi' && exactHi ? exactHi : exact;
  const exactSteps = asSteps(exactValue);

  if (exactSteps.length) {
    return {
      steps: exactSteps,
      type: 'scheme_specific',
      verified: record.process_verification || 'canonical_data',
      source: record.process_source || record.official_portal || record.application_portal || record.go_link || null,
      templateId: null,
      isExact: true,
    };
  }

  const templates = loadTemplates();
  const templateId = inferTemplateId(record, templates);
  const template = templates[templateId] || templates.dic_guided || templates.portal_guided || {};
  return {
    steps: asSteps(lang === 'hi' ? template.steps_hi : template.steps_en),
    type: template.type || 'general_guidance',
    verified: record.process_verification || template.verification || template.type || 'general_guidance',
    source: record.process_source || template.source || record.official_portal || record.application_portal || record.go_link || null,
    templateId,
    isExact: false,
  };
}

function clearCache() { cache = null; }

module.exports = { getProcessDefinition, loadTemplates, clearCache };
