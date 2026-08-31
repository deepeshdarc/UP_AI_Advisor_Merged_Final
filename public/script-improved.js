// ================================================================
// UP AI Advisor - Enhanced Frontend Script (Final Integrated)
// ================================================================

/* ================================================================
   SESSION MANAGEMENT
================================================================ */

function getSessionId() {
    let id = localStorage.getItem("up_ai_session");
    if (!id) {
        id = `session-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
        localStorage.setItem("up_ai_session", id);
    }
    return id;
}



function createFundingTable(data) {
    const title = data.title || 'Funding Pattern';
    const subtitle = data.subtitle || '';
    const headers = data.headers || [];
    const rows = data.rows || [];
    const notes = data.notes || [];

    let html = `<div class="funding-table-wrapper">`;
    html += `<h4>${escapeHtml(title)}</h4>`;
    if (subtitle) html += `<p class="funding-subtitle">${escapeHtml(subtitle)}</p>`;
    html += `<table class="funding-table"><thead><tr>`;
    for (const h of headers) {
        html += `<th>${escapeHtml(h)}</th>`;
    }
    html += `</tr></thead><tbody>`;
    for (const row of rows) {
        html += `<tr>`;
        for (const key of Object.keys(row)) {
            html += `<td>${escapeHtml(row[key])}</td>`;
        }
        html += `</tr>`;
    }
    html += `</tbody></table>`;
    for (const note of notes) {
        html += `<p class="funding-note">${escapeHtml(note)}</p>`;
    }
    html += `</div>`;
    return html;
}

function startNewSession() {
    console.log("🔄 New Session Started");
    const chatBox = document.getElementById('chat-box');
    if (chatBox) chatBox.innerHTML = '';
    
    const welcome = document.getElementById('welcome');
    if (welcome) welcome.style.display = 'block';
    
    const loading = document.getElementById('loading');
    if (loading) loading.style.display = 'none';
    
    const filePreview = document.getElementById('file-preview');
    if (filePreview) filePreview.style.display = 'none';
    
    const fileInput = document.getElementById('fileInput');
    if (fileInput) fileInput.value = '';
    
    const question = document.getElementById('question');
    if (question) question.value = '';
    
    sessionStorage.removeItem('odop_chat_history');
    localStorage.removeItem('up_ai_messages');
    conversationHistory = [];
    
    const newSessionId = 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    localStorage.setItem('up_ai_session', newSessionId);
    sessionStorage.removeItem('odop_session_id');
    
    const stopBtn = document.getElementById('stopBtn');
    if (stopBtn) stopBtn.style.display = 'none';
    
    const askBtn = document.getElementById('askBtn');
    if (askBtn) askBtn.style.display = 'inline-block';
    
    // Hide sidebar
    const sidebar = document.getElementById('historySidebar');
    if (sidebar) sidebar.style.display = 'none';
    
    if (question) question.focus();
}

/* ================================================================
   DOM ELEMENTS
================================================================ */

const chatBox = document.getElementById("chat-box");
const questionInput = document.getElementById("question");
const askBtn = document.getElementById("askBtn");
const stopBtn = document.getElementById("stopBtn");
const voiceBtn = document.getElementById("voiceBtn");
const fileInput = document.getElementById("fileInput");
const fileBtn = document.getElementById("fileBtn");
const filePreview = document.getElementById("file-preview");
const fileNameDisplay = document.getElementById("file-name-display");
const welcomeSection = document.getElementById("welcome");

if (!document.getElementById('odop-clarification-styles')) {
    const style = document.createElement('style');
    style.id = 'odop-clarification-styles';
    style.textContent = `
      .clarification-candidates{display:grid;gap:8px;margin-top:12px}
      .clarification-candidate{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:1px solid #d1d5db;border-radius:10px;background:#fff;cursor:pointer;text-align:left}
      .clarification-candidate:hover{border-color:#2563eb;box-shadow:0 2px 8px rgba(37,99,235,.12)}
      .clarification-candidate.candidate-recommended{border-color:#16a34a;background:#f0fdf4}
      .clarification-candidate.candidate-recommended .candidate-name{font-weight:700}
      .candidate-index{font-weight:700;min-width:24px}
      .candidate-name{flex:1;font-weight:600}
      .candidate-type,.candidate-id{font-size:12px;color:#6b7280}
      .comparison-selector-wrap{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px;padding:12px;border:1px solid #dbe5f0;border-radius:12px;background:#f8fbff}
      .comparison-selector-label{font-size:13px;font-weight:700;color:#334155;width:100%}
      .comparison-selector{flex:1;min-width:260px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font:inherit}
      .comparison-selector-go{padding:10px 14px;border:0;border-radius:9px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer}
      .comparison-selector-go:disabled{opacity:.45;cursor:not-allowed}
    `;
    document.head.appendChild(style);
}

/* ================================================================
   PREMIUM ANSWER UI — presentation-only helpers
   Existing application/business logic remains unchanged.
================================================================ */

if (!document.getElementById('odop-premium-answer-styles')) {
    const premiumStyle = document.createElement('style');
    premiumStyle.id = 'odop-premium-answer-styles';
    premiumStyle.textContent = `
      .premium-answer-summary{
        margin:0 0 12px;
        padding:14px 16px;
        border:1px solid #dbe5f0;
        border-left:4px solid #2563eb;
        border-radius:14px;
        background:linear-gradient(135deg,#f8fbff,#ffffff);
        box-shadow:0 7px 22px rgba(15,23,42,.05);
      }

      .premium-answer-kicker{
        font-size:11px;
        font-weight:800;
        letter-spacing:.06em;
        text-transform:uppercase;
        color:#667085;
        margin-bottom:4px;
      }

      .premium-answer-title{
        font-size:18px;
        font-weight:800;
        line-height:1.3;
        color:#172033;
      }

      .premium-answer-result{
        margin-top:5px;
        font-size:24px;
        font-weight:850;
        line-height:1.2;
        color:#1d4ed8;
      }

      .premium-funding-grid{
        display:grid;
        grid-template-columns:repeat(3,minmax(0,1fr));
        gap:8px;
        margin:0 0 12px;
      }

      .premium-funding-card{
        padding:11px 12px;
        border:1px solid #e1e7ef;
        border-radius:12px;
        background:#fff;
        box-shadow:0 5px 16px rgba(15,23,42,.04);
      }

      .premium-funding-label{
        font-size:11px;
        color:#667085;
        font-weight:700;
      }

      .premium-funding-percent{
        font-size:18px;
        font-weight:850;
        color:#172033;
        margin-top:2px;
      }

      .premium-funding-amount{
        font-size:13px;
        font-weight:750;
        color:#344054;
        margin-top:2px;
      }

      .premium-funding-card.goi{
        border-top:3px solid #2563eb;
      }

      .premium-funding-card.state{
        border-top:3px solid #7c3aed;
      }

      .premium-funding-card.spv{
        border-top:3px solid #16a34a;
      }

      .premium-calc-card{
        margin:0 0 12px;
        padding:13px 15px;
        border:1px solid #e4e8ef;
        border-radius:13px;
        background:#fbfcfe;
      }

      .premium-calc-label{
        font-size:11px;
        font-weight:800;
        color:#667085;
        text-transform:uppercase;
        letter-spacing:.05em;
        margin-bottom:5px;
      }

      .premium-calc-formula{
        font-size:14px;
        font-weight:650;
        color:#344054;
        line-height:1.55;
      }

      @media(max-width:700px){
        .premium-funding-grid{
          grid-template-columns:1fr;
        }

        .premium-answer-result{
          font-size:21px;
        }
      }
    `;
    document.head.appendChild(premiumStyle);
}

function getComparisonSchemeName(value, fallback = 'Scheme') {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object') {
        return String(value || fallback);
    }

    return value.name
        || value.name_hi
        || value.scheme_name
        || value.schemeName
        || value.title
        || value.label
        || value.displayName
        || value.id
        || fallback;
}

function premiumEscape(text) {
    return escapeHtml(text == null ? '' : String(text));
}

function extractPremiumFundingData(text) {
    const source = String(text || '');

    const find = (labels) => {
        const label = labels.join('|');

        const re = new RegExp(
            `(?:${label})[^\\n:]*[:\\-]\\s*[^\\n]*?(₹\\s*[0-9,.]+(?:\\s*(?:lakh|crore|cr))?)`,
            'i'
        );

        const m = source.match(re);

        return m
            ? m[1].replace(/\\s+/g, ' ').trim()
            : '';
    };

    const goiPct =
        (source.match(
            /(?:GoI|Government of India|भारत सरकार)[^\\n%]{0,80}(\\d+(?:\\.\\d+)?)\\s*%/i
        ) || [])[1] || '';

    const statePct =
        (source.match(
            /(?:State(?: Government)?|राज्य सरकार)[^\\n%]{0,80}(\\d+(?:\\.\\d+)?)\\s*%/i
        ) || [])[1] || '';

    const spvPct =
        (source.match(
            /(?:SPV|beneficiary contribution|साझा योगदान)[^\\n%]{0,80}(\\d+(?:\\.\\d+)?)\\s*%/i
        ) || [])[1] || '';

    return {
        goiAmount: find([
            'GoI Share',
            'Government of India Share',
            'GoI',
            'भारत सरकार'
        ]),

        stateAmount: find([
            'State Share',
            'State Government Share',
            'State',
            'राज्य सरकार'
        ]),

        spvAmount: find([
            'SPV Contribution',
            'SPV Share',
            'SPV',
            'लाभार्थी योगदान'
        ]),

        goiPct,
        statePct,
        spvPct
    };
}

function createPremiumCalculationSummary(text) {
    const source = String(text || '');

    const amounts =
        source.match(/₹\\s*[0-9,.]+(?:\\s*(?:lakh|crore|cr))?/gi) || [];

    const percentages =
        source.match(/\\d+(?:\\.\\d+)?\\s*%/g) || [];

    if (amounts.length < 1 && percentages.length < 1) {
        return '';
    }

    const titleMatch = source.match(
        /(?:Direct Answer|उत्तर|Result|नतीजा|SPV Contribution|कुल परियोजना लागत)\\s*[:\\-]?\\s*([^\\n]+)/i
    );

    const result =
        titleMatch
            ? titleMatch[1].trim()
            : (
                amounts[amounts.length - 1]
                || percentages[percentages.length - 1]
            );

    const formulaLine = source
        .split(/\\r?\\n/)
        .find(line =>
            /[₹]|%/.test(line) &&
            /[x×=*]|=/i.test(line)
        );

    return `
        <div class="premium-answer-summary">
            <div class="premium-answer-kicker">
                Calculation Result
            </div>

            <div class="premium-answer-title">
                आपके प्रश्न का मुख्य परिणाम
            </div>

            <div class="premium-answer-result">
                ${premiumEscape(result)}
            </div>
        </div>

        ${
            formulaLine
                ? `
                    <div class="premium-calc-card">
                        <div class="premium-calc-label">
                            Calculation
                        </div>

                        <div class="premium-calc-formula">
                            ${premiumEscape(formulaLine.trim())}
                        </div>
                    </div>
                `
                : ''
        }
    `;
}

function createPremiumFundingTable(data) {
    const base = createFundingTable(data);

    const title =
        data && data.title
            ? premiumEscape(data.title)
            : 'Funding Pattern';

    const subtitle =
        data && data.subtitle
            ? premiumEscape(data.subtitle)
            : '';

    const rows =
        Array.isArray(data && data.rows)
            ? data.rows
            : [];

    const cards = rows
        .map((row) => {

            const label =
                row.contributor
                || row.label
                || row.name
                || '';

            const percentage =
                row.percentage
                || row.percent
                || '';

            const amount =
                row.amount
                || row.value
                || '';

            if (!label && !percentage && !amount) {
                return '';
            }

            let cardClass = 'spv';

            if (
                /government of india|goi|भारत सरकार/i.test(
                    String(label)
                )
            ) {
                cardClass = 'goi';
            }
            else if (
                /state government|state|राज्य सरकार/i.test(
                    String(label)
                )
            ) {
                cardClass = 'state';
            }

            return `
                <div class="premium-funding-card ${cardClass}">

                    <div class="premium-funding-label">
                        ${premiumEscape(label)}
                    </div>

                    ${
                        percentage
                            ? `
                                <div class="premium-funding-percent">
                                    ${premiumEscape(percentage)}
                                </div>
                            `
                            : ''
                    }

                    ${
                        amount
                            ? `
                                <div class="premium-funding-amount">
                                    ${premiumEscape(amount)}
                                </div>
                            `
                            : ''
                    }

                </div>
            `;
        })
        .filter(Boolean)
        .join('');

    return `
        <div class="premium-answer-summary">

            <div class="premium-answer-kicker">
                Funding Pattern
            </div>

            <div class="premium-answer-title">
                ${title}
            </div>

            ${
                subtitle
                    ? `
                        <div style="
                            margin-top:4px;
                            color:#667085;
                            font-size:11.5px
                        ">
                            ${subtitle}
                        </div>
                    `
                    : ''
            }

        </div>

        ${cards ? `<div class="premium-funding-grid">${cards}</div>` : ''}

        ${base}
    `;
}
/* ================================================================
   STATE
================================================================ */

let isProcessing = false;
let abortController = null;
let uploadedFileContent = null;
let uploadedFileName = null;
let messageCount = 0;
let conversationHistory = [];

/* ================================================================
   CHAT PERSISTENCE
================================================================ */

function saveMessageToStorage(content, role) {
    const message = { content, role, timestamp: Date.now() };
    const messages = JSON.parse(localStorage.getItem("up_ai_messages") || "[]");
    messages.push(message);
    const trimmedMessages = messages.slice(-50);
    localStorage.setItem("up_ai_messages", JSON.stringify(trimmedMessages));
    conversationHistory = trimmedMessages;
    return message;
}

function loadMessagesFromStorage() {
    const messages = JSON.parse(localStorage.getItem("up_ai_messages") || "[]");
    conversationHistory = messages;
    return messages;
}

function clearChatHistory() {
    localStorage.removeItem("up_ai_messages");
    conversationHistory = [];
    messageCount = 0;
    if (chatBox) chatBox.innerHTML = "";
    if (welcomeSection) welcomeSection.style.display = "flex";
    const sidebar = document.getElementById('historySidebar');
    if (sidebar) sidebar.style.display = 'none';
}

/* ================================================================
   BASIC HELPERS
================================================================ */

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text || "";
    return div.innerHTML;
}

function renderMarkdown(text) {
    if (typeof text !== 'string') return '';
    const source = text.replace(/\r\n/g, '\n');

    // `marked` renders raw HTML by default. Backend/API security checks are not
    // enough for browser safety because trusted-looking data or a future provider
    // response could still contain HTML. Escape HTML syntax before Markdown
    // parsing; normal Markdown links/emphasis/tables remain supported because
    // they do not rely on raw HTML tags.
    if (typeof marked !== 'undefined' && typeof marked.parse === 'function') {
        try {
            const safeSource = source
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            return marked.parse(safeSource, { gfm: true, breaks: true });
        } catch (e) {
            console.warn('marked.parse error; using local renderer:', e);
        }
    }

    // Deterministic local fallback: headings, emphasis, links, lists and tables.
    const escape = escapeHtml;
    const inline = (value) => {
        let out = escape(String(value || ''));
        out = out.replace(/\[\*\*(.+?)\*\*\]\((https?:\/\/[^)\s]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer"><strong>$1</strong></a>');
        out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
        out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
        return out;
    };
    const splitTableRow = (line) => {
        const raw = String(line || '').trim();
        const withoutOuter = raw.startsWith('|') ? raw.slice(1) : raw;
        const trimmed = withoutOuter.endsWith('|') ? withoutOuter.slice(0, -1) : withoutOuter;
        return trimmed.split(/(?<!\\)\|/).map(x => x.replace(/\\\|/g, '|').trim());
    };

    const lines = source.split('\n');
    const html = [];
    let i = 0;
    let listType = null;
    const closeList = () => {
        if (listType) {
            html.push(listType === 'ol' ? '</ol>' : '</ul>');
            listType = null;
        }
    };

    while (i < lines.length) {
        const rawLine = lines[i];
        const line = rawLine.trim();

        if (!line) { closeList(); i++; continue; }

        // GFM-style table: header, separator, then rows.
        if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
            closeList();
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
                rows.push(splitTableRow(lines[i]));
                i++;
            }
            html.push('<div class="answer-table-wrap"><table class="answer-table"><thead><tr>' +
                headers.map(h => `<th>${inline(h)}</th>`).join('') +
                '</tr></thead><tbody>' +
                rows.map(row => '<tr>' + headers.map((_, idx) => `<td>${inline(row[idx] || '')}</td>`).join('') + '</tr>').join('') +
                '</tbody></table></div>');
            continue;
        }

        const heading = line.match(/^(#{1,6})\s+(.+)$/);
        if (heading) {
            closeList();
            const level = heading[1].length;
            html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
            i++; continue;
        }

        const ol = line.match(/^\d+[.)]\s+(.+)$/);
        if (ol) {
            if (listType !== 'ol') { closeList(); html.push('<ol>'); listType = 'ol'; }
            html.push(`<li>${inline(ol[1])}</li>`);
            i++; continue;
        }

        const ul = line.match(/^(?:[-*•])\s+(.+)$/);
        if (ul) {
            if (listType !== 'ul') { closeList(); html.push('<ul>'); listType = 'ul'; }
            html.push(`<li>${inline(ul[1])}</li>`);
            i++; continue;
        }

        closeList();
        html.push(`<p>${inline(line)}</p>`);
        i++;
    }
    closeList();
    return html.join('');
}

function scrollToBottom(isStreaming = false) {
    if (!chatBox) return;
    setTimeout(() => {
        const lastMessage = chatBox.lastElementChild;
        if (lastMessage) {
            const behavior = isStreaming ? 'auto' : 'smooth';
            lastMessage.scrollIntoView({ behavior, block: 'end' });
        }
    }, 50);
}

function hideWelcomeIfNeeded() {
    if (welcomeSection && messageCount === 0) {
        welcomeSection.style.display = "none";
    }
}

function detectLanguage(text) {
    const cleanedText = (text || '').replace(/[.,?]/g, '');
    const hindiChars = cleanedText.match(/[ऀ-ॿ]/g) || [];
    const latinChars = cleanedText.match(/[a-zA-Z]/g) || [];
    if (hindiChars.length > latinChars.length / 2) {
        return "hi";
    }
    return "en";
}

/* ================================================================
   STRUCTURED COMPONENT RENDERERS
================================================================ */

function createSchemeCard(data) {
    const actionsHtml = (data.actions || []).map(action => 
        `<button onclick="askQuestion('${escapeHtml(action.query)}')">${escapeHtml(action.label)}</button>`
    ).join('');

    let greetingHtml = data.greeting ? `<p style="font-weight: bold; color: #28a745;">${escapeHtml(data.greeting)}</p>` : '';

    let imageHtml = '';
    if (data.imageUrl) {
        imageHtml = `<div class="scheme-image"><img src="${escapeHtml(data.imageUrl)}" alt="${escapeHtml(data.name)}" style="max-width: 100%; max-height: 250px; border-radius: 8px; margin: 10px 0; border: 1px solid #dee2e6;" /></div>`;
    } else if (data.images && data.images.length > 0) {
        const firstImage = data.images[0];
        if (firstImage && firstImage.url) {
            imageHtml = `<div class="scheme-image"><img src="${escapeHtml(firstImage.url)}" alt="${escapeHtml(firstImage.title || data.name)}" style="max-width: 100%; max-height: 250px; border-radius: 8px; margin: 10px 0; border: 1px solid #dee2e6;" /></div>`;
        }
    }

    return `
        <div class="scheme-card">
            <div class="scheme-header">
                <h3>${escapeHtml(data.name)}</h3>
                <p>${escapeHtml(data.category)}</p>
            </div>
            <div class="scheme-body">
                ${greetingHtml}
                ${imageHtml}
                <p>${escapeHtml(data.description)}</p>
                ${data.eligibility && data.eligibility.length ? `<p><strong>Eligibility:</strong> ${escapeHtml(data.eligibility.join(', '))}</p>` : ''}
                ${data.benefits && data.benefits.length ? `<p><strong>Benefits:</strong> ${escapeHtml(data.benefits.join(', '))}</p>` : ''}
                ${data.maxLimit && data.maxLimit !== 'N/A' ? `<p><strong>Max Limit:</strong> ${escapeHtml(data.maxLimit)}</p>` : ''}
                ${data.launchDate && data.launchDate !== 'N/A' ? `<p><strong>Launch Date:</strong> ${escapeHtml(data.launchDate)}</p>` : ''}
                ${data.department && data.department !== 'N/A' ? `<p><strong>Department:</strong> ${escapeHtml(data.department)}</p>` : ''}
                ${data.portal && data.portal !== 'N/A' ? `<p><strong>Portal:</strong> <a href="${escapeHtml(data.portal)}" target="_blank">${escapeHtml(data.portal)}</a></p>` : ''}
                ${data.exclusions && data.exclusions !== 'N/A' ? `<p><strong>Exclusions:</strong> ${escapeHtml(data.exclusions)}</p>` : ''}
                ${data.additional ? `<p><strong>Additional Provisions:</strong> ${escapeHtml(data.additional)}</p>` : ''}
                ${data.ageMin && data.ageMin !== 'N/A' ? `<p><strong>Min Age:</strong> ${escapeHtml(data.ageMin)}</p>` : ''}
                ${data.ageMax && data.ageMax !== 'N/A' ? `<p><strong>Max Age:</strong> ${escapeHtml(data.ageMax)}</p>` : ''}
                ${data.applicationPortal && data.applicationPortal !== 'N/A' ? `<p><strong>Apply at:</strong> <a href="${escapeHtml(data.applicationPortal)}" target="_blank">${escapeHtml(data.applicationPortal)}</a></p>` : ''}
            </div>
            ${actionsHtml ? `<div class="scheme-actions">${actionsHtml}</div>` : ''}
        </div>
    `;
}

function createSchemeList(data) {
    const title = data.title || 'Schemes';
    const items = data.schemes || data.items || [];
    if (items.length === 0) {
        return `<p class="no-schemes">No schemes found.</p>`;
    }
    let listHtml = `<div class="scheme-list"><h4>${escapeHtml(title)}</h4><ul>`;
    for (const item of items) {
        const name = item.name || 'N/A';
        const id = item.id || '';
        const category = item.category || '';
        listHtml += `
            <li class="scheme-list-item" onclick="askQuestion('${escapeHtml(name)}')">
                <span class="name">${escapeHtml(name)}</span>
                ${category ? `<span class="category">(${escapeHtml(category)})</span>` : ''}
                ${id ? `<span class="id">[${escapeHtml(id)}]</span>` : ''}
            </li>
        `;
    }
    listHtml += `</ul></div>`;
    return listHtml;
}

function createComparisonTable(data) {
    const schemeA = typeof data.schemeA === 'object' && data.schemeA !== null ? (data.schemeA.name || data.schemeA.scheme_name || data.schemeA.schemeName || data.schemeA.title || 'Scheme A') : (data.schemeA || 'Scheme A');
    const schemeB = typeof data.schemeB === 'object' && data.schemeB !== null ? (data.schemeB.name || data.schemeB.scheme_name || data.schemeB.schemeName || data.schemeB.title || 'Scheme B') : (data.schemeB || 'Scheme B');
    const rows = data.rows || [];
    if (rows.length === 0) {
        return `<p class="no-comparison">No comparison data available.</p>`;
    }
    
    let titleHtml = `<h4>Comparison: ${escapeHtml(schemeA)} vs ${escapeHtml(schemeB)}</h4>`;
    if (data.title) {
        titleHtml = `<h4>${escapeHtml(data.title)}</h4>`;
    }
    
    const headerNames = Array.isArray(data.items) && data.items.length
        ? data.items.map(item => item?.name || item?.scheme_name || 'Scheme')
        : [schemeA, schemeB];
    let tableHtml = `<div class="comparison-table-wrapper">${titleHtml}<table class="comparison-table">
        <thead><tr><th>Feature</th>${headerNames.map(name => `<th>${escapeHtml(name)}</th>`).join('')}</tr></thead><tbody>`;
    for (const row of rows) {
        const values = Array.isArray(row.values) ? row.values : [row.schemeA, row.schemeB];
        const cells = values.map(value => `<td>${escapeHtml(value)}</td>`).join('');
        tableHtml += `<tr>
            <td>${escapeHtml(row.feature)}</td>
            ${cells}
        </tr>`;
    }
    tableHtml += `</tbody></table></div>`;
    return tableHtml;
}

/* ================================================================
   SIDEBAR UPDATE FUNCTION (Most Recent First)
================================================================ */

function updateSchemeHistorySidebar() {
    const sidebar = document.getElementById('historySidebar');
    const listContainer = document.getElementById('schemeHistoryList');
    if (!sidebar || !listContainer) {
        console.warn("⚠️ Sidebar elements not found in DOM");
        return;
    }

    const messages = JSON.parse(localStorage.getItem("up_ai_messages") || "[]");
    const schemeMap = new Map();

    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (msg.role === 'assistant' && typeof msg.content === 'string') {
            const content = msg.content;
            const boldMatches = content.match(/\*\*([A-Za-z0-9\s\-]+?)\*\*/g);
            if (boldMatches) {
                boldMatches.forEach(match => {
                    let name = match.replace(/\*\*/g, '').trim();
                    if (name.length > 2 && name.length < 50) {
                        if (!schemeMap.has(name)) {
                            schemeMap.set(name, { count: 0, lastSeen: Date.now() - i });
                        }
                        schemeMap.get(name).count++;
                        schemeMap.get(name).lastSeen = Date.now() - i;
                    }
                });
            }
            const idMatches = content.match(/ ([A-Z]{2,6}-\d{3}) /g);
            if (idMatches) {
                idMatches.forEach(id => {
                    if (!schemeMap.has(id)) {
                        schemeMap.set(id, { count: 0, lastSeen: Date.now() - i });
                    }
                    schemeMap.get(id).count++;
                    schemeMap.get(id).lastSeen = Date.now() - i;
                });
            }
        }
    }

    if (schemeMap.size === 0) {
        listContainer.innerHTML = `<p style="color: #6c757d; font-size: 13px;">अभी कोई स्कीम नहीं पूछी गई।</p>`;
        sidebar.style.display = 'none';
        return;
    }

    sidebar.style.display = 'block';
    const sorted = Array.from(schemeMap.entries()).sort((a, b) => b[1].lastSeen - a[1].lastSeen);

    let html = '';
    sorted.forEach(([name, data]) => {
        let displayName = name.length > 30 ? name.substring(0, 28) + '...' : name;
        html += `
            <div class="history-chip" 
                 onclick="askQuestion('${name.replace(/'/g, "\'")}')" 
                 style="background: white; padding: 8px 12px; margin-bottom: 6px; border-radius: 20px; border: 1px solid #dee2e6; cursor: pointer; font-size: 13px; transition: 0.2s; box-shadow: 0 1px 3px rgba(0,0,0,0.05);"
                 onmouseover="this.style.borderColor='#28a745'; this.style.boxShadow='0 2px 8px rgba(40,167,69,0.15)'"
                 onmouseout="this.style.borderColor='#dee2e6'; this.style.boxShadow='none'">
                <span>📌 ${displayName}</span>
                <span style="background: #28a745; color: white; border-radius: 50%; padding: 0px 6px; font-size: 11px; margin-left: 8px;">${data.count}</span>
            </div>
        `;
    });

    listContainer.innerHTML = html;
}


if (!document.getElementById('odop-process-flow-styles')) {
    const processStyle = document.createElement('style');
    processStyle.id = 'odop-process-flow-styles';
    processStyle.textContent = `
      .odop-process-flow{display:block;width:100%;max-width:100%;min-width:0;margin:4px 0 2px;border:1px solid #dbe5f0;border-radius:18px;background:linear-gradient(180deg,#fbfdff,#fff);overflow:hidden;box-shadow:0 8px 28px rgba(15,23,42,.06)}
      .odop-process-head{padding:16px 17px 13px;border-bottom:1px solid #edf1f6;min-width:0}
      .odop-process-title{font-size:18px;font-weight:800;line-height:1.3;color:#172033;margin:0 0 8px;overflow-wrap:anywhere;word-break:normal;white-space:normal}
      .odop-process-meta{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
      .odop-process-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:999px;font-size:11px;font-weight:800;background:#eef4ff;color:#2457a6;border:1px solid #d8e4ff}
      .odop-process-pill.muted{background:#f5f6f8;color:#667085;border-color:#e7e9ee}
      .odop-process-track{padding:22px 18px 20px;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin}
      .odop-process-row{display:flex;align-items:stretch;min-width:max-content;gap:0;padding:4px 4px 8px}
      .odop-process-item{display:flex;align-items:center;min-width:210px;max-width:250px}
      .odop-process-card{width:100%;min-height:116px;padding:15px 14px;border:1px solid var(--odop-process-border,#dbe5f0);border-top:4px solid var(--odop-process-accent,#2563eb);border-radius:16px;background:#fff;box-shadow:0 6px 18px rgba(15,23,42,.06);position:relative;overflow:hidden}
      .odop-process-card::after{content:"";position:absolute;inset:auto -25px -32px auto;width:90px;height:90px;border-radius:28px;background:var(--odop-process-tint,#eef4ff);opacity:.75;transform:rotate(18deg)}
      .odop-process-number{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;background:var(--odop-process-accent,#2563eb);color:#fff;font-weight:900;font-size:12px;margin-bottom:10px;position:relative;z-index:1}
      .odop-process-card h4{margin:0 0 7px;font-size:14px;line-height:1.45;color:#1f2937;position:relative;z-index:1;overflow-wrap:anywhere;white-space:normal}
      .odop-process-card p{margin:0;color:#667085;font-size:11px;line-height:1.5;position:relative;z-index:1}
      .odop-process-arrow{width:54px;min-width:54px;display:flex;align-items:center;justify-content:center}
      .odop-process-arrow::before{content:"";width:33px;height:3px;border-radius:999px;background:var(--odop-process-accent,#94a3b8);box-shadow:0 1px 3px rgba(15,23,42,.08)}
      .odop-process-arrow::after{content:"";width:10px;height:10px;border-top:3px solid var(--odop-process-accent,#94a3b8);border-right:3px solid var(--odop-process-accent,#94a3b8);transform:rotate(45deg);margin-left:-10px}
      .odop-process-foot{padding:12px 17px 16px;border-top:1px solid #edf1f6;background:#fbfcfe}
      .odop-process-note{font-size:11px;line-height:1.55;color:#667085;margin:0 0 10px;overflow-wrap:anywhere;white-space:normal}
      .odop-process-portal{display:inline-flex;align-items:center;gap:6px;padding:8px 11px;border-radius:10px;background:#111827;color:#fff!important;text-decoration:none!important;font-size:12px;font-weight:800}
      @media (max-width:720px){.odop-process-track{padding:18px 12px 16px}.odop-process-item{min-width:195px;max-width:220px}.odop-process-arrow{width:42px;min-width:42px}.odop-process-arrow::before{width:24px}.odop-process-title{font-size:16px}}
    `;
    document.head.appendChild(processStyle);
}

function createProcessFlow(data = {}) {
    const title = data.title || 'Application Process';
    const steps = Array.isArray(data.steps) ? data.steps.filter(Boolean) : [];
    const typeLabel = data.processTypeLabel || data.processType || 'Process';
    const verifiedLabel = data.exact ? 'Verified scheme data' : 'Guidance — check current portal';
    const portal = data.portal || null;
    const note = data.disclaimer || '';
    const palette = [
        ['#2563eb','#eef4ff'], ['#0f766e','#e7f7f4'], ['#7c3aed','#f1eaff'],
        ['#ea580c','#fff0e6'], ['#be185d','#fdeaf3'], ['#0f766e','#e8faf5'],
        ['#4f46e5','#ecebff']
    ];
    const stepHtml = steps.map((step,index) => {
        const [accent,tint] = palette[index % palette.length];
        const style = `--odop-process-accent:${accent};--odop-process-tint:${tint};--odop-process-border:${tint};`;
        const arrow = index < steps.length - 1
            ? `<div class="odop-process-arrow" style="--odop-process-accent:${accent}" aria-hidden="true"></div>` : '';
        return `<div class="odop-process-item"><article class="odop-process-card" style="${style}">
            <div class="odop-process-number">${index + 1}</div>
            <h4>${escapeHtml(String(step))}</h4>
            <p>Step ${index + 1} of ${steps.length}</p>
        </article>${arrow}</div>`;
    }).join('');
    const portalHtml = portal && /^https?:\/\//i.test(String(portal))
        ? `<a class="odop-process-portal" href="${escapeHtml(portal)}" target="_blank" rel="noopener noreferrer">🔗 Official / reference portal</a>` : '';
    return `<section class="odop-process-flow" aria-label="${escapeHtml(title)} process">
        <div class="odop-process-head"><h3 class="odop-process-title">${escapeHtml(title)}</h3>
          <div class="odop-process-meta"><span class="odop-process-pill">🧭 ${escapeHtml(typeLabel)}</span><span class="odop-process-pill muted">${escapeHtml(verifiedLabel)}</span></div>
        </div>
        <div class="odop-process-track" role="list" aria-label="Process steps"><div class="odop-process-row">${stepHtml || '<p class="odop-process-note">No process steps are available in the current data.</p>'}</div></div>
        ${(note || portalHtml) ? `<div class="odop-process-foot">${note ? `<p class="odop-process-note">ℹ️ ${escapeHtml(note)}</p>` : ''}${portalHtml}</div>` : ''}
    </section>`;
}

/* ================================================================
   MESSAGE RENDERING
================================================================ */

function addMessage(content, role = "assistant", save = true, mode = null, options = {}) {
    if (!chatBox) return;
    messageCount++;
    const messageDiv = document.createElement("div");
    messageDiv.className = `message ${role === "user" ? "user" : "assistant"}`;
    const contentDiv = document.createElement("div");
    contentDiv.className = "message-content";

    let textContent = '';
    let finalHtml = '';

    if (typeof content === 'object' && content !== null) {
        if (content.mode === 'clarification_needed' && Array.isArray(content.candidates) && content.candidates.length) {
            let replyText = content.reply || 'Please choose one option:';
            // Canonical clarification replies can already contain a numbered
            // candidate list. The UI renders the interactive candidate cards
            // separately, so strip that duplicated list from the prose only.
            const candidateNames = content.candidates.map(c => String(c.name || c.label || '').trim()).filter(Boolean);
            if (candidateNames.length > 1) {
                const lines = String(replyText).split(/\r?\n/);
                const filtered = lines.filter(line => {
                    const m = line.match(/^\s*\d+[.)]\s*(.+?)\s*$/);
                    if (!m) return true;
                    return !candidateNames.some(name => m[1].trim().toLowerCase() === name.toLowerCase());
                });
                replyText = filtered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
            }
            if (content.comparisonAmbiguity === true) {
                const groups = Array.isArray(content.comparisonGroups) ? content.comparisonGroups : null;
                if (content.comparisonMultiAmbiguity === true && groups?.length) {
                    const selectors = groups.map((g, gi) => {
                        const optionsHtml = (g.candidates || []).map((c, i) => {
                            const id = escapeHtml(c.id || '');
                            const name = escapeHtml(c.name || c.label || 'Option ' + (i + 1));
                            return `<option value="${i + 1}" data-candidate-id="${id}">${i + 1}. ${name}${id ? ` — ${id}` : ''}</option>`;
                        }).join('');
                        return `<div class="comparison-side-picker"><label class="comparison-selector-label" for="comparison-select-${messageCount}-${gi}">${escapeHtml(g.label || g.key || `Comparison ${gi + 1}`)}</label><select id="comparison-select-${messageCount}-${gi}" class="comparison-selector comparison-multi-selector" data-comparison-index="${gi}"><option value="">-- योजना चुनें --</option>${optionsHtml}</select></div>`;
                    }).join('');
                    finalHtml = `${renderMarkdown(replyText)}<div class="comparison-selector-wrap comparison-multi-wrap">${selectors}<button type="button" class="comparison-selector-go comparison-multi-go" disabled>तुलना करें</button></div>`;
                    textContent = replyText + '\n' + groups.flatMap(g => (g.candidates || []).map((c,i)=>`${i+1}. ${c.name || c.label || ''}`)).join('\n');
                } else {
                    const optionsHtml = content.candidates.map((c, i) => {
                        const id = escapeHtml(c.id || '');
                        const name = escapeHtml(c.name || c.label || 'Option ' + (i + 1));
                        return `<option value="${i + 1}">${i + 1}. ${name}${id ? ` — ${id}` : ''}</option>`;
                    }).join('');
                    finalHtml = `${renderMarkdown(replyText)}<div class="comparison-selector-wrap"><label class="comparison-selector-label" for="comparison-select-${messageCount}">तुलना के लिए योजना चुनें</label><select id="comparison-select-${messageCount}" class="comparison-selector"><option value="">-- योजना चुनें --</option>${optionsHtml}</select><button type="button" class="comparison-selector-go" disabled>तुलना करें</button></div>`;
                    textContent = replyText + '\n' + content.candidates.map((c, i) => `${i + 1}. ${c.name || c.label || ''}`).join('\n');
                }
            } else {
                const candidateHtml = content.candidates.map((c, i) => {
                const id = escapeHtml(c.id || '');
                const name = escapeHtml(c.name || c.label || 'Option ' + (i + 1));
                const type = escapeHtml(c.type || '');
                const recommended = c.recommended === true;
                return `<button type="button" class="clarification-candidate${recommended ? ' candidate-recommended' : ''}" data-selection="${i + 1}" title="${id}">
                    <span class="candidate-index">${i + 1}</span>
                    <span class="candidate-name">${name}${recommended ? ' ⭐ Recommended' : ''}</span>
                    ${type ? `<span class="candidate-type">${type}</span>` : ''}
                    ${id ? `<span class="candidate-id">${id}</span>` : ''}
                </button>`;
            }).join('');
                finalHtml = `${renderMarkdown(replyText)}<div class="clarification-candidates">${candidateHtml}</div>`;
                textContent = replyText + '\n' + content.candidates.map((c, i) => `${i + 1}. ${c.name || c.label || ''}`).join('\n');
            }
        } else if (content.component === 'ProcessFlow') {
            finalHtml = createProcessFlow(content.data || content);
            textContent = content.reply || content.data?.title || 'Application process';
        } else if (content.component === 'SchemeDetailCard') {
            finalHtml = createSchemeCard(content.data);
            let name = content.data?.name || 'Scheme';
            name = name.replace(/^.+?, /, ''); // This line seems specific to some naming convention, keeping it as is.
            textContent = `**${name}**`;
        } else if (content.component === 'SchemeList' || content.component === 'SchemeCardList') {
            finalHtml = createSchemeList(content);
            let names = (content.schemes || content.items || []).map(item => `**${item.name}**`).join(' ');
            textContent = names || content.title || 'Scheme list';
        // } else if (content.component === 'ComparisonTable') {
        //     finalHtml = createComparisonTable(content);
        //     textContent = `**${content.schemeA}** vs **${content.schemeB}**`;
        // }
        } else if (content.component === 'ComparisonTable') 
        {
            finalHtml = createComparisonTable(content);
            textContent =
        `**${getComparisonSchemeName(content.schemeA, 'Scheme A')}** vs **${getComparisonSchemeName(content.schemeB, 'Scheme B')}**`;
        // } else if (content.component === 'FundingTable') {
        //     finalHtml = createFundingTable(content);
        //     textContent = content.title || 'Funding calculation';
        // }
        } else if (content.component === 'FundingTable') {
        finalHtml = createPremiumFundingTable(content);
        textContent = content.title || 'Funding calculation';
        }
        else {
            textContent = content.reply || content.message || String(content); // Fallback to text, never raw JSON
            finalHtml = renderMarkdown(textContent);
        }
    } else {
        textContent = typeof content === 'string' ? content : (content?.reply || String(content));
        finalHtml = renderMarkdown(textContent);
    }

    if (
    role === 'assistant' &&
    typeof textContent === 'string' &&
    (mode || '').toLowerCase() === 'calculation' &&
    !content?.component
) {
    const premiumSummary = createPremiumCalculationSummary(textContent);

    if (premiumSummary) {
        finalHtml = premiumSummary + finalHtml;
    }
}
    const shouldTypewrite = Boolean(options?.typewriter) && role === 'assistant' && typeof textContent === 'string' && !content?.component;
    if (shouldTypewrite) {
        // Start with readable plain text so the user immediately sees progress;
        // render the final Markdown only after the typewriter completes.
        contentDiv.innerHTML = escapeHtml(textContent).replace(/\n/g, '<br>');
        const chars = Array.from(textContent);
        let i = 0;
        contentDiv.setAttribute('aria-live', 'polite');
        const tick = () => {
            i = Math.min(chars.length, i + 2);
            const partial = chars.slice(0, i).join('');
            contentDiv.innerHTML = escapeHtml(partial).replace(/\n/g, '<br>');
            scrollToBottom(true);
            if (i < chars.length) {
                window.setTimeout(tick, 18);
            } else {
                contentDiv.innerHTML = finalHtml;
            }
        };
        window.setTimeout(tick, 18);
    } else {
        contentDiv.innerHTML = finalHtml;
    }

    if (role === 'assistant' && content && typeof content === 'object' && content.mode === 'clarification_needed' && Array.isArray(content.candidates)) {
        contentDiv.querySelectorAll('.clarification-candidate').forEach(btn => {
            btn.addEventListener('click', () => askQuestion(btn.dataset.selection));
        });
        if (content.comparisonAmbiguity === true) {
            const go = contentDiv.querySelector('.comparison-selector-go');
            const selectors = [...contentDiv.querySelectorAll('.comparison-multi-selector')];
            if (go && selectors.length) {
                const sync = () => {
                    selectors.forEach((sel, index) => {
                        const otherSelectedIds = new Set(
                            selectors
                                .filter((other, otherIndex) => otherIndex !== index)
                                .map(other => other.value ? other.selectedOptions[0]?.dataset?.candidateId : '')
                                .filter(Boolean)
                        );
                        [...sel.options].forEach(opt => {
                            if (!opt.value) { opt.disabled = false; return; }
                            const candidateId = opt.dataset.candidateId || '';
                            opt.disabled = Boolean(candidateId && otherSelectedIds.has(candidateId));
                        });
                    });
                    const values = selectors.map(s => s.value ? s.selectedOptions[0]?.dataset?.candidateId || '' : '');
                    go.disabled = values.some(v => !v) || new Set(values).size !== values.length;
                };
                selectors.forEach(s => s.addEventListener('change', sync));
                sync();
                go.addEventListener('click', () => { if (!go.disabled) askQuestion(selectors.map(s => s.value).join(',')); });
            } else {
                const selector = contentDiv.querySelector('.comparison-selector');
                if (selector && go) {
                    selector.addEventListener('change', () => { go.disabled = !selector.value; });
                    go.addEventListener('click', () => { if (selector.value) askQuestion(selector.value); });
                }
            }
        }
    }

    if (save) {
        saveMessageToStorage(textContent, role);
        if (role === "assistant") {
            setTimeout(updateSchemeHistorySidebar, 100);
        }
    }

    if (role === "assistant" && mode) {
        const badge = document.createElement("div");
        badge.className = "ai-badge";
        const modeMap = {
            'gemini': { emoji: '🤖', label: 'AI सहायता', color: '#10a558' },
            'deepseek': { emoji: '🧠', label: 'AI सहायता', color: '#1e3a8a' },
            'ollama': { emoji: '🦙', label: 'AI सहायता', color: '#c2410c' },
            'local': { emoji: '🔎', label: 'सत्यापित डेटा', color: '#4b5563' },
            'fallback': { emoji: 'ℹ️', label: 'सत्यापित डेटा', color: '#92400e' },
            'calculation': { emoji: '🧮', label: 'गणना', color: '#7c3aed' },
            'list_all': { emoji: '📋', label: 'सूची', color: '#0ea5e9' },
            'comparison': { emoji: '⚖️', label: 'तुलना', color: '#f59e0b' },
            'clarification_needed': { emoji: '💬', label: 'अधिक जानकारी आवश्यक', color: '#2563eb' }
        };
        const match = modeMap[mode.toLowerCase()];
        if (match) {
            badge.innerHTML = `${match.emoji} ${match.label}`;
            badge.style.borderLeftColor = match.color;
            contentDiv.appendChild(badge);
        }
    }

    if (role === "assistant" && save) {
        const feedbackContainer = document.createElement("div");
        feedbackContainer.className = "feedback-container";
        const questionText = conversationHistory[conversationHistory.length - 2]?.content || '';

        const speakBtn = document.createElement("button");
        speakBtn.className = "feedback-btn speak-btn";
        speakBtn.title = "Speak";
        speakBtn.textContent = "🔊";
        speakBtn.addEventListener("click", function() { speakMessage(this, textContent, questionText); });

        const copyBtn = document.createElement("button");
        copyBtn.className = "feedback-btn copy-btn";
        copyBtn.title = "Copy";
        copyBtn.textContent = "📋";
        copyBtn.addEventListener("click", function() { copyMessage(this, textContent); });

        const goodBtn = document.createElement("button");
        goodBtn.className = "feedback-btn";
        goodBtn.title = "Good response";
        goodBtn.textContent = "👍";
        goodBtn.addEventListener("click", function() { sendFeedback(this, 'good', textContent, questionText, mode || ''); });

        const badBtn = document.createElement("button");
        badBtn.className = "feedback-btn";
        badBtn.title = "Bad response";
        badBtn.textContent = "👎";
        badBtn.addEventListener("click", function() { sendFeedback(this, 'bad', textContent, questionText, mode || ''); });

        feedbackContainer.appendChild(speakBtn);
        feedbackContainer.appendChild(copyBtn);
        feedbackContainer.appendChild(goodBtn);
        feedbackContainer.appendChild(badBtn);
        contentDiv.appendChild(feedbackContainer);
    }

    messageDiv.appendChild(contentDiv);
    chatBox.appendChild(messageDiv);
    scrollToBottom(false);
}

function createStreamingAssistantMessage() {
    if (!chatBox) return null;
    messageCount++;
    const assistantDiv = document.createElement("div");
    assistantDiv.className = "message assistant";
    const contentDiv = document.createElement("div");
    contentDiv.className = "message-content";
    assistantDiv.appendChild(contentDiv);
    chatBox.appendChild(assistantDiv);
    scrollToBottom(true);
    return contentDiv;
}

function copyMessage(button, textToCopy) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(textToCopy).then(() => {
            const originalContent = button.innerHTML;
            button.innerHTML = '✅';
            button.title = 'Copied!';
            button.classList.add('copied');
            setTimeout(() => {
                button.innerHTML = originalContent;
                button.title = 'Copy';
                button.classList.remove('copied');
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            alert('Failed to copy text.');
        });
    } else {
        alert('Clipboard API is not supported in your browser.');
    }
}

function getPreferredSpeechVoice(lang) {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    if (!voices.length) return null;
    const preferred = lang === 'hi' ? ['hi-IN','hi'] : ['en-IN','en-US','en-GB','en'];
    const matching = voices.filter(v => preferred.some(code => String(v.lang || '').toLowerCase().startsWith(code.toLowerCase())));
    const pool = matching.length ? matching : voices;
    const score = v => {
        const n = String(v.name || '').toLowerCase();
        let score = 0;
        if (/natural|neural|premium|enhanced|online/.test(n)) score += 20;
        if (/microsoft|google/.test(n)) score += 8;
        if (v.localService === false) score += 5;
        if (v.default) score += 2;
        return score;
    };
    return [...pool].sort((a,b) => score(b) - score(a))[0] || voices[0];
}

function cleanSpeechText(text) {
    return String(text || '')
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/^\s{0,3}#{1,6}\s*/gm, '')
        .replace(/^\s*>\s?/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^\s*[-*+]\s+/gm, '')
        .replace(/^\s*\d+[.)]\s+/gm, '')
        .replace(/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/gm, '')
        .replace(/\s*\|\s*/g, ', ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

function splitSpeechChunks(text, maxLength = 220) {
    const sentences = String(text || '').match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g) || [];
    const chunks = [];
    let current = '';
    for (const raw of sentences) {
        const sentence = raw.trim();
        if (!sentence) continue;
        const next = `${current} ${sentence}`.trim();
        if (next.length <= maxLength) current = next;
        else { if (current) chunks.push(current); current = sentence; }
    }
    if (current) chunks.push(current);
    return chunks.length ? chunks : [String(text || '').trim()].filter(Boolean);
}

function speakMessage(button, textToSpeak, questionText = '') {
    if (!('speechSynthesis' in window)) {
        alert('Sorry, your browser does not support text-to-speech.');
        return;
    }
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
        synth.cancel();
        if (button) { button.textContent = '🔊'; button.title = 'Speak'; }
        return;
    }
    const cleanText = cleanSpeechText(textToSpeak);
    if (!cleanText) return;
    const lang = detectLanguage(String(questionText || '').trim() || cleanText);
    const voice = getPreferredSpeechVoice(lang);
    const chunks = splitSpeechChunks(cleanText);
    let index = 0;
    const speakNext = () => {
        if (index >= chunks.length) {
            if (button) { button.textContent = '🔊'; button.title = 'Speak'; }
            return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[index++]);
        utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        if (voice) utterance.voice = voice;
        utterance.rate = lang === 'hi' ? 0.90 : 0.93;
        utterance.pitch = lang === 'hi' ? 1.00 : 1.02;
        utterance.volume = 1;
        utterance.onstart = () => { if (button) { button.textContent = '⏹️'; button.title = 'Stop speaking'; } };
        utterance.onend = () => setTimeout(speakNext, 100);
        utterance.onerror = () => { if (button) { button.textContent = '🔊'; button.title = 'Speak'; } };
        synth.speak(utterance);
    };
    speakNext();
}

async function sendFeedback(button, feedbackType, answer, question, mode) {
    try {
        await fetch('/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question, answer, feedback: feedbackType, mode })
        });
        const container = button.parentElement;
        container.innerHTML = `<span class="feedback-thanks">${feedbackType === 'good' ? '✅ धन्यवाद!' : ' सुधार के लिए धन्यवाद!'}</span>`;
    } catch (err) {
        console.error("Failed to send feedback:", err);
        const container = button.parentElement;
        container.innerHTML = `<span class="feedback-thanks" style="color: #ef4444;">Error!</span>`;
    }
}

/* ================================================================
   LOADING / BUTTON STATE
================================================================ */
const aiWaitingStyle = document.createElement("style");
aiWaitingStyle.textContent = `.ai-waiting{display:flex;flex-direction:column;gap:7px}.thinking-status{font-size:13px;color:#667085;font-weight:600;white-space:nowrap}.thinking-ellipsis{display:inline-flex;align-items:flex-end;justify-content:flex-start;gap:2px;width:18px;min-width:18px;height:16px;overflow:visible;vertical-align:baseline}.thinking-ellipsis i{display:block;width:4px;height:4px;border-radius:50%;opacity:.25;transform:translateX(0);animation:odopThinkingDot 1.05s ease-in-out infinite}.thinking-ellipsis i:nth-child(2){animation-delay:.15s}.thinking-ellipsis i:nth-child(3){animation-delay:.30s}@keyframes odopThinkingDot{0%,60%,100%{opacity:.25;transform:translateX(0)}30%{opacity:1;transform:translateX(2px)}}`;
document.head.appendChild(aiWaitingStyle);

const aiPresentationStyle = document.createElement("style");
aiPresentationStyle.textContent = `.ai-presentation-summary{padding:2px 0 10px}.ai-presentation-label{font-size:12px;font-weight:700;color:#667085;margin-bottom:7px}.ai-verified-details{margin-top:10px;border:1px solid rgba(102,112,133,.18);border-radius:10px;padding:8px 10px;background:rgba(102,112,133,.035)}.ai-verified-details summary{cursor:pointer;font-weight:700;font-size:13px;color:#475467}.ai-verified-body{padding-top:8px}`;
document.head.appendChild(aiPresentationStyle);


function showLoading() {
    if (chatBox) {
        chatBox.innerHTML += `
            <div id="loading" class="message assistant ai-waiting">
                <div class="thinking-status" aria-live="polite">Thinking<span class="thinking-ellipsis" aria-hidden="true"><i></i><i></i><i></i></span></div>
            </div>`;
        scrollToBottom(true);
    }
    if (askBtn) askBtn.style.display = 'none';
    if (stopBtn) stopBtn.style.display = 'flex';
    if (questionInput) questionInput.disabled = true;
}
function hideLoading() {
    removeLoadingIndicator();
    if (askBtn) askBtn.style.display = 'flex';
    if (stopBtn) stopBtn.style.display = 'none';
    if (questionInput) questionInput.disabled = false;
}

function removeLoadingIndicator() {
    const loadingIndicator = document.getElementById('loading');
    if (loadingIndicator) {
        loadingIndicator.remove();
    }
}

function setProcessingState(value) {
    isProcessing = value;
    if (value) showLoading();
    else {
        hideLoading();
        abortController = null;
        if (questionInput) questionInput.focus();
    }
}

/* ================================================================
   FILE HANDLING
================================================================ */

function clearFile() {
    uploadedFileContent = null;
    uploadedFileName = null;
    if (fileInput) fileInput.value = "";
    if (filePreview) filePreview.style.display = "none";
    if (fileNameDisplay) fileNameDisplay.textContent = "";
    if (questionInput) questionInput.placeholder = "अपना सवाल लिखें... (Type Hindi or English)";
}

function updateFilePreview(fileName) {
    if (filePreview) filePreview.style.display = "flex";
    if (fileNameDisplay) fileNameDisplay.textContent = fileName;
    if (questionInput) questionInput.placeholder = `📄 "${fileName}" attached. Ask your question...`;
}

async function readPdfFile(arrayBuffer) {
    if (typeof pdfjsLib === "undefined") throw new Error("PDF library is not loaded.");
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((item) => item.str).join(" ");
        text += "\n";
    }
    return text;
}

async function readDocxFile(arrayBuffer) {
    if (typeof mammoth === "undefined") throw new Error("DOCX library is not loaded.");
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value || "";
}

function readXlsxFile(arrayBuffer) {
    if (typeof XLSX === "undefined") throw new Error("Excel library is not loaded.");
    const workbook = XLSX.read(arrayBuffer, { type: "array" });
    let text = "";
    workbook.SheetNames.forEach((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(sheet);
        text += `Sheet: ${sheetName}
${csv}

`;
    });
    return text;
}

async function readFileContent(file) {
    const fileName = file.name || "";
    const ext = fileName.split(".").pop().toLowerCase();
    if (ext === "txt") return await file.text();
    const arrayBuffer = await file.arrayBuffer();
    if (ext === "pdf") return await readPdfFile(arrayBuffer);
    if (ext === "docx") return await readDocxFile(arrayBuffer);
    if (ext === "xlsx" || ext === "xls") return readXlsxFile(arrayBuffer);
    throw new Error("Unsupported file type. Please upload PDF, DOCX, XLSX, XLS, or TXT.");
}

async function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (fileBtn) { fileBtn.textContent = "⏳"; fileBtn.disabled = true; }
    try {
        const text = await readFileContent(file);
        if (!text || !text.trim()) throw new Error("No readable text found.");
        uploadedFileContent = text.substring(0, 10000);
        uploadedFileName = file.name;
        updateFilePreview(file.name);
    } catch (err) {
        console.error("File read error:", err);
        alert("File पढ़ने में समस्या हुई: " + err.message);
        clearFile();
    } finally {
        if (fileBtn) { fileBtn.textContent = "📎"; fileBtn.disabled = false; }
        if (event.target) event.target.value = "";
    }
}

/* ================================================================
   CORE ASK FUNCTION
================================================================ */

async function askQuestion(customQuestion = null) {
    console.log("🔍 askQuestion called with:", customQuestion);
    const typedQuestion = customQuestion || (questionInput ? questionInput.value.trim() : "");
    const hasFile = !!uploadedFileContent;
    const fileContentToSend = uploadedFileContent;
    const fileNameToSend = uploadedFileName;

    if (!typedQuestion && !hasFile) {
        alert("Please type a question or upload a file.");
        return;
    }

    if (isProcessing) return;

    hideWelcomeIfNeeded();

    const displayQuestion = typedQuestion || `📄 Analyze uploaded file: ${fileNameToSend}`;

    addMessage(displayQuestion, "user");

    if (questionInput) {
        questionInput.value = "";
    }

    setProcessingState(true);

    try {
        abortController = new AbortController();

        const endpoint = hasFile ? "/ask-file" : "/ask-direct";

        const body = {
            question: typedQuestion || "Analyze this file and suggest the best suitable scheme.",
            sessionId: getSessionId(),
            conversationHistory: conversationHistory
        };

        if (hasFile) {
            body.fileContent = fileContentToSend;
            body.fileName = fileNameToSend;
        }

        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "text/event-stream, application/json",
                "X-ODOP-AI-STREAM": "presentation"
            },
            body: JSON.stringify(body),
            signal: abortController.signal
        });

        if (!response.ok) {
            let errorText = "";
            try { errorText = await response.text(); } catch (e) {}
            throw new Error(`Server error ${response.status}: ${errorText || response.statusText}`);
        }

        const contentType = response.headers.get("content-type") || "";

        if (contentType.includes("text/event-stream")) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let fullAnswer = "";
            let verifiedAnswer = "";
            let contentDiv = null;
            let streamMode = "presentation";
            let streamProvider = null;
            let completed = false;
            let renderScheduled = false;
            let displayQueue = '';
            let displayTimer = null;
            let streamDoneReceived = false;

            const scheduleStreamingRender = () => {
                if (renderScheduled) return;
                renderScheduled = true;
                requestAnimationFrame(() => {
                    renderScheduled = false;
                    if (fullAnswer) showStreamingText();
                });
            };

            const ensureCursorStyle = () => {
                if (document.getElementById('aiStreamCursorStyle')) return;
                const style = document.createElement('style');
                style.id = 'aiStreamCursorStyle';
                style.textContent = '.ai-stream-cursor{display:inline-block;animation:odopAiCursorBlink 0.9s steps(1,end) infinite;font-weight:700;margin-left:2px}@keyframes odopAiCursorBlink{50%{opacity:0}}';
                document.head.appendChild(style);
            };

            const showStreamingText = () => {
                if (!contentDiv) {
                    removeLoadingIndicator();
                    contentDiv = createStreamingAssistantMessage();
                    ensureCursorStyle();
                }
                contentDiv.setAttribute('aria-live', 'polite');
                const aiBlock = fullAnswer
                    ? `<div class="ai-presentation-summary"><div class="ai-presentation-label">✨ AI से आसान भाषा में</div>${renderMarkdown(fullAnswer)}<span class="ai-stream-cursor" aria-hidden="true">▍</span></div>`
                    : `<div class="ai-presentation-summary"><div class="ai-presentation-label">✨ AI से आसान भाषा में</div><span class="ai-stream-cursor" aria-hidden="true">▍</span></div>`;
                contentDiv.innerHTML = aiBlock;
                scrollToBottom(true);
            };

            const startDisplayTyping = () => {
                if (displayTimer || !displayQueue) return;
                const tick = () => {
                    displayTimer = null;
                    if (!displayQueue) return;
                    const step = displayQueue.length > 24 ? 3 : 1;
                    fullAnswer += displayQueue.slice(0, step);
                    displayQueue = displayQueue.slice(step);
                    scheduleStreamingRender();
                    if (displayQueue) displayTimer = setTimeout(tick, 24);
                };
                displayTimer = setTimeout(tick, 24);
            };

            const finishStreamingMessage = () => {
                if (!contentDiv) {
                    removeLoadingIndicator();
                    contentDiv = createStreamingAssistantMessage();
                }
                const aiBlock = fullAnswer.trim() ? `<div class=\"ai-presentation-summary\"><div class=\"ai-presentation-label\">✨ AI से आसान भाषा में</div>${renderMarkdown(fullAnswer)}</div>` : '';
                contentDiv.innerHTML = aiBlock || renderMarkdown(fullAnswer || verifiedAnswer);
                contentDiv.removeAttribute('aria-live');
                const stored = fullAnswer.trim() || verifiedAnswer.trim();
                saveMessageToStorage(stored, "assistant");
                setTimeout(updateSchemeHistorySidebar, 100);
                scrollToBottom(true);
            };

            const applyFallback = (payload) => {
                const result = payload?.result || {};
                const fallbackText = String(payload?.reply || result?.reply || '').trim();
                fullAnswer = fallbackText;
                if (!contentDiv) {
                    removeLoadingIndicator();
                    contentDiv = createStreamingAssistantMessage();
                }
                contentDiv.innerHTML = renderMarkdown(fullAnswer || 'No response received.');
                contentDiv.removeAttribute('aria-live');
                saveMessageToStorage(fullAnswer, "assistant");
                setTimeout(updateSchemeHistorySidebar, 100);
                scrollToBottom(true);
            };

            const handleEvent = (eventBlock) => {
                const lines = eventBlock.split(/\n/);
                let eventName = 'message';
                const dataLines = [];
                for (const line of lines) {
                    if (line.startsWith('event:')) eventName = line.slice(6).trim();
                    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
                }
                if (!dataLines.length) return;
                let data = {};
                try { data = JSON.parse(dataLines.join('\n')); } catch (_) { return; }

                if (eventName === 'meta') {
                    streamMode = data.mode || streamMode;
                    streamProvider = data.provider || streamProvider;
                    return;
                }
                if (eventName === 'token') {
                    displayQueue += String(data.text || '');
                    startDisplayTyping();
                    return;
                }
                if (eventName === 'reset') {
                    fullAnswer = '';
                    displayQueue = '';
                    if (displayTimer) { clearTimeout(displayTimer); displayTimer = null; }
                    if (contentDiv) contentDiv.innerHTML = '';
                    return;
                }
                if (eventName === 'fallback') {
                    applyFallback(data);
                    completed = true;
                    return;
                }
                if (eventName === 'verified') {
                    // Legacy compatibility: do not render a second verified answer in PRESENTATION.
                    verifiedAnswer = String(data?.reply || '').trim();
                    return;
                }
                if (eventName === 'done') {
                    streamDoneReceived = true;
                    if (displayQueue) {
                        fullAnswer += displayQueue;
                        displayQueue = '';
                    }
                    if (displayTimer) { clearTimeout(displayTimer); displayTimer = null; }
                    completed = true;
                    finishStreamingMessage();
                }
            };

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                let boundary;
                while ((boundary = buffer.indexOf("\n\n")) >= 0) {
                    const eventBlock = buffer.slice(0, boundary);
                    buffer = buffer.slice(boundary + 2);
                    handleEvent(eventBlock);
                }
            }
            buffer += decoder.decode();
            if (buffer.trim()) handleEvent(buffer);

            if (!completed) {
                if (fullAnswer.trim()) finishStreamingMessage();
                else {
                    removeLoadingIndicator();
                    addMessage("No response received.", "assistant");
                }
            }
            if (hasFile) clearFile();
        } else if (contentType.includes("application/json")) {
            const data = await response.json();
            let reply = data.reply || { reply: "No response received." };
            // Preserve the full structured response for clarification/candidate UI.
            // Passing only data.reply would discard candidates[] before addMessage() can render them.
            const structuredCandidateResponse =
                data.mode === 'clarification_needed' &&
                Array.isArray(data.candidates) &&
                data.candidates.length > 0;
            if (data.component || structuredCandidateResponse) {
                removeLoadingIndicator();
                addMessage(data, "assistant", true, data.mode);
            } else {
                removeLoadingIndicator();
                addMessage(reply, "assistant", true, data.mode, { typewriter: data.formattedByAI === true });
            }
            if (hasFile) clearFile();
        } else {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let fullAnswer = "";
            removeLoadingIndicator();
            const contentDiv = createStreamingAssistantMessage();

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value, { stream: true });
                fullAnswer += chunk;

                if (contentDiv) {
                    contentDiv.innerHTML = renderMarkdown(fullAnswer);
                }
                scrollToBottom(true);
            }

            if (!fullAnswer.trim()) {
                const lang = detectLanguage(displayQuestion);
                fullAnswer = lang === "hi" ? "❌ कोई उत्तर प्राप्त नहीं हुआ।" : "❌ No response received.";
                if (contentDiv) contentDiv.innerHTML = renderMarkdown(fullAnswer);
            }

            saveMessageToStorage(fullAnswer, "assistant");
            if (hasFile) clearFile();
        }

    } catch (err) {
        console.error("Request error:", err);
        if (err.name === "AbortError") {
            addMessage("⏹️ Response stopped by user.", "assistant");
            removeLoadingIndicator();
        } else {
            const lang = detectLanguage(displayQuestion);
            const errorMessage = lang === "hi" ? `❌ त्रुटि: ${err.message}` : `❌ Error: ${err.message}`;
            removeLoadingIndicator();
            addMessage(errorMessage, "assistant");
        }
    } finally {
        setProcessingState(false);
    }
}

/* ================================================================
   VOICE INPUT
================================================================ */

function startVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert("❌ Voice input is not supported in this browser. Please use Chrome or Edge.");
        return;
    }
    
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ audio: true })
            .then((stream) => {
                stream.getTracks().forEach(track => track.stop());
                startRecognition();
            })
            .catch((err) => {
                alert("❌ Microphone access denied. Please allow microphone permission and try again.");
                console.error("Microphone permission error:", err);
            });
    } else {
        startRecognition();
    }
}

function startRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "hi-IN";

    if (voiceBtn) { voiceBtn.disabled = true; voiceBtn.textContent = "🎙️"; voiceBtn.style.opacity = "0.7"; }

    recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
        }
        if (questionInput) { 
            questionInput.value = transcript; 
            questionInput.focus();
            setTimeout(() => askQuestion(), 500);
        }
    };

    recognition.onerror = (event) => {
        console.error("Voice error:", event.error);
        if (event.error === "not-allowed") {
            alert("❌ Microphone access blocked. Please allow microphone in browser settings.");
        } else if (event.error === "no-speech") {
            alert("❌ No speech detected. Please try again.");
        } else {
            alert("❌ Voice error: " + event.error);
        }
    };

    recognition.onend = () => {
        if (voiceBtn) { voiceBtn.disabled = false; voiceBtn.textContent = "🎤"; voiceBtn.style.opacity = "1"; }
    };

    recognition.start();
}

/* ================================================================
   STOP RESPONSE
================================================================ */

function stopAI() {
    if (abortController) abortController.abort();
    setProcessingState(false);
}

/* ================================================================
   EVENT BINDING
================================================================ */

document.addEventListener("DOMContentLoaded", () => {
    console.log("🚀 DOM loaded – binding events");

    if (askBtn) askBtn.addEventListener("click", () => askQuestion());
    if (stopBtn) stopBtn.addEventListener("click", stopAI);
    if (voiceBtn) voiceBtn.addEventListener("click", startVoiceInput);

    if (fileBtn && fileInput) {
        fileBtn.addEventListener("click", () => fileInput.click());
    }
    if (fileInput) fileInput.addEventListener("change", handleFileSelect);

    if (questionInput) {
        questionInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.shiftKey && !isProcessing) {
                event.preventDefault();
                askQuestion();
            }
        });
    }

    const newChatBtn = document.getElementById('btnNewChat');
    if (newChatBtn) {
        newChatBtn.addEventListener('click', startNewSession);
    }

    const pmegpBtn = document.getElementById('btnPmegpDetails');
    if (pmegpBtn) {
        pmegpBtn.addEventListener('click', () => askQuestion('PMEGP योजना की जानकारी दें'));
    }

    const age30Btn = document.getElementById('btnSchemesAge30');
    if (age30Btn) {
        age30Btn.addEventListener('click', () => askQuestion('मेरी उम्र 30 साल है, मेरे लिए कौन सी योजना है?'));
    }

    const odopVsPmegpBtn = document.getElementById('btnOdopVsPmegp');
    if (odopVsPmegpBtn) {
        odopVsPmegpBtn.addEventListener('click', () => askQuestion('ODOP और PMEGP में क्या अंतर है?'));
    }

    const listAllBtn = document.getElementById('btnListAll');
    if (listAllBtn) {
        listAllBtn.addEventListener('click', () => askQuestion('सभी योजनाओं की सूची दें'));
    }

    const savedMessages = loadMessagesFromStorage();
    if (savedMessages.length > 0) {
        if (welcomeSection) welcomeSection.style.display = "none";
        savedMessages.forEach((msg) => {
            addMessage(msg.content, msg.role, false);
        });
        setTimeout(updateSchemeHistorySidebar, 500);
    }

    if (questionInput) questionInput.focus();

    console.log("✅ UP AI Advisor frontend loaded successfully.");
});

window.askQuestion = askQuestion;
window.clearFile = clearFile;
window.sendFeedback = sendFeedback;
window.copyMessage = copyMessage;
window.speakMessage = speakMessage;
window.clearChatHistory = clearChatHistory;
window.startNewSession = startNewSession;
window.updateSchemeHistorySidebar = updateSchemeHistorySidebar;