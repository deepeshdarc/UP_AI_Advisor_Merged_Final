// Data-driven FAQ adapter.
// Business facts must not live in JavaScript. FAQ content, when supplied,
// belongs in public/faqs.json. The current project ships an empty FAQ file,
// so the canonical scheme/service/concept engines remain the source of truth.
const fs = require('fs');
const path = require('path');

const FAQ_PATH = path.join(__dirname, '..', 'public', 'faqs.json');
let cache = { mtimeMs: -1, entries: [] };

function loadFaqs() {
    try {
        const stat = fs.statSync(FAQ_PATH);
        if (cache.mtimeMs === stat.mtimeMs) return cache.entries;
        const raw = fs.readFileSync(FAQ_PATH, 'utf8').replace(/^\uFEFF/, '').trim();
        if (!raw) {
            cache = { mtimeMs: stat.mtimeMs, entries: [] };
            return cache.entries;
        }
        const parsed = JSON.parse(raw);
        const entries = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.faqs) ? parsed.faqs : []);
        cache = { mtimeMs: stat.mtimeMs, entries };
        return entries;
    } catch (_) {
        return [];
    }
}

function normalize(value) {
    return String(value ?? '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function handleFaq(question, lang) {
    const q = normalize(question);
    if (!q) return null;

    const entries = loadFaqs();
    let best = null;
    let bestScore = 0;

    for (const entry of entries) {
        const keywords = Array.isArray(entry.keywords) ? entry.keywords : [];
        let score = 0;
        for (const rawKeyword of keywords) {
            const keyword = normalize(rawKeyword);
            if (!keyword || !q.includes(keyword)) continue;
            score += keyword.split(' ').length >= 2 ? 3 : 1;
        }
        if (score > bestScore) {
            bestScore = score;
            best = entry;
        }
    }

    if (!best || bestScore < 2) return null;
    const reply = lang === 'hi' ? best.answer_hi : best.answer_en;
    if (!reply) return null;
    return { reply, mode: 'faq', score: Math.min(95, bestScore * 15) };
}

module.exports = { handleFaq, loadFaqs };
