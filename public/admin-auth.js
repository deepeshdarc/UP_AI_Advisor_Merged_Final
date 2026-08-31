/* ODOP AI — shared admin frontend session guard
 * Client-side convenience/session layer only. The server remains authoritative:
 * every protected API call still requires the existing x-admin-key header.
 */
(() => {
  'use strict';

  const SESSION_KEY = 'odop_admin_session_v2';
  const IDLE_TIMEOUT = 5 * 60 * 1000;
  const CHECK_INTERVAL = 15 * 1000;
  const ADMIN_PAGES = new Set([
    'admin.html',
    'AdminS.html',
    'admin_editor.html',
    'analytics.html',
    'debug.html',
    'editor.html',
    'aicontrol.html'
  ]);

  const originalFetch = window.fetch.bind(window);

  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw);
      if (!session || typeof session.key !== 'string' || !session.key.trim()) return null;
      if (!Number.isFinite(session.lastActivity) || Date.now() - session.lastActivity >= IDLE_TIMEOUT) {
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem('odop_admin_key');
        return null;
      }
      return session;
    } catch (_) {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem('odop_admin_key');
      return null;
    }
  }

  function writeSession(key) {
    const session = { key: String(key || '').trim(), lastActivity: Date.now() };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    // Keep legacy pages working without changing their internal code.
    sessionStorage.setItem('odop_admin_key', session.key);
    return session;
  }

  function touch() {
    const session = readSession();
    if (!session) return false;
    session.lastActivity = Date.now();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    sessionStorage.setItem('odop_admin_key', session.key);
    return true;
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem('odop_admin_key');
  }

  function currentKey() {
    const session = readSession();
    return session ? session.key : '';
  }

  function isAdminPage() {
    return ADMIN_PAGES.has((location.pathname.split('/').pop() || '').toLowerCase()) ||
      location.pathname === '/admin/editor' || location.pathname === '/admin/ai-control';
  }

  function isLoginPage() {
    const leaf = (location.pathname.split('/').pop() || '').toLowerCase();
    return leaf === 'admin.html';
  }

  function addSharedStyles() {
    if (document.getElementById('odop-admin-auth-styles')) return;
    const style = document.createElement('style');
    style.id = 'odop-admin-auth-styles';
    style.textContent = `
      #odopAdminGate {
        position: fixed; inset: 0; z-index: 2147483000;
        display: grid; place-items: center; padding: 24px;
        background:
          radial-gradient(circle at 20% 15%, rgba(34,211,238,.12), transparent 28%),
          radial-gradient(circle at 80% 85%, rgba(99,102,241,.16), transparent 32%),
          rgba(2, 6, 23, .88);
        backdrop-filter: blur(14px);
      }
      #odopAdminGate .odop-auth-card {
        width: min(430px, 100%); padding: 30px; border-radius: 24px;
        background: rgba(15,23,42,.92); color: #e5e7eb;
        border: 1px solid rgba(148,163,184,.18);
        box-shadow: 0 30px 80px rgba(0,0,0,.45);
      }
      #odopAdminGate .odop-auth-brand {
        display:flex; align-items:center; gap:12px; margin-bottom:22px;
      }
      #odopAdminGate .odop-auth-logo {
        width:44px; height:44px; display:grid; place-items:center; border-radius:14px;
        background: linear-gradient(135deg,#2563eb,#7c3aed); font-size:22px;
        box-shadow: 0 10px 30px rgba(59,130,246,.28);
      }
      #odopAdminGate h2 { margin:0 0 5px; font-size:24px; }
      #odopAdminGate p { margin:0; color:#94a3b8; line-height:1.55; font-size:14px; }
      #odopAdminGate label { display:block; margin:22px 0 8px; font-size:13px; color:#cbd5e1; }
      #odopAdminGate input {
        width:100%; box-sizing:border-box; height:50px; padding:0 15px;
        border-radius:14px; border:1px solid #334155; background:#020617; color:#f8fafc;
        outline:none; font:inherit;
      }
      #odopAdminGate input:focus { border-color:#60a5fa; box-shadow:0 0 0 4px rgba(96,165,250,.12); }
      #odopAdminGate button {
        width:100%; height:50px; margin-top:14px; border:0; border-radius:14px;
        background:linear-gradient(135deg,#2563eb,#4f46e5); color:#fff; cursor:pointer;
        font-weight:700; font-size:15px;
      }
      #odopAdminGate button:disabled { opacity:.65; cursor:wait; }
      #odopAdminGate .odop-auth-msg { min-height:20px; margin-top:12px; color:#fca5a5; font-size:13px; }
      #odopAdminGate .odop-auth-meta { margin-top:18px; padding-top:15px; border-top:1px solid rgba(148,163,184,.13); color:#64748b; font-size:12px; }
      .odop-admin-session-pill {
        position: fixed; right: 18px; bottom: 18px; z-index: 2147482000;
        padding:8px 12px; border-radius:999px; background:rgba(15,23,42,.9); color:#cbd5e1;
        border:1px solid rgba(148,163,184,.16); font:600 12px/1 system-ui,sans-serif;
        box-shadow:0 10px 30px rgba(0,0,0,.2); display:flex; align-items:center; gap:8px;
      }
      .odop-admin-session-pill::before { content:''; width:7px; height:7px; border-radius:50%; background:#22c55e; box-shadow:0 0 10px #22c55e; }
      .odop-admin-logout { margin-left:8px; padding:0; border:0; background:none; color:#93c5fd; cursor:pointer; font:inherit; }
    `;
    document.head.appendChild(style);
  }

  function createGate() {
    if (document.getElementById('odopAdminGate')) return document.getElementById('odopAdminGate');
    const gate = document.createElement('div');
    gate.id = 'odopAdminGate';
    gate.innerHTML = `
      <div class="odop-auth-card" role="dialog" aria-modal="true" aria-labelledby="odopAdminTitle">
        <div class="odop-auth-brand">
          <div class="odop-auth-logo">🔐</div>
          <div>
            <h2 id="odopAdminTitle">Admin Access</h2>
            <p>Use your existing Admin API Key to continue.</p>
          </div>
        </div>
        <label for="odopAdminKeyInput">Admin API Key</label>
        <input id="odopAdminKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="Enter admin API key" />
        <button id="odopAdminLoginBtn" type="button">Continue to Admin</button>
        <div id="odopAdminAuthMsg" class="odop-auth-msg" aria-live="polite"></div>
        <div class="odop-auth-meta">Session stays active while you use the admin area. It expires after 5 minutes of inactivity.</div>
      </div>`;
    document.body.appendChild(gate);
    return gate;
  }

  function unlockLegacyPage() {
    const authContainer = document.getElementById('authContainer');
    const dashboard = document.getElementById('dashboard');
    if (authContainer) authContainer.style.display = 'none';
    if (dashboard) dashboard.style.display = 'block';

    // Let existing admin pages initialise themselves using the shared session.
    try {
      if (typeof window.fetchAdminConfig === 'function') window.fetchAdminConfig();
      if (typeof window.loadAnalytics === 'function') window.loadAnalytics();
      if (typeof window.fetchSchemes === 'function') window.fetchSchemes();
      if (typeof window.loadSchemes === 'function') window.loadSchemes();
    } catch (_) { /* existing page handles its own API errors */ }
  }

  function ensurePill() {
    if (!readSession() || document.querySelector('.odop-admin-session-pill')) return;
    const pill = document.createElement('div');
    pill.className = 'odop-admin-session-pill';
    pill.innerHTML = '<span>Admin session active</span><button class="odop-admin-logout" type="button">Logout</button>';
    pill.querySelector('.odop-admin-logout').addEventListener('click', () => {
      clearSession();
      window.location.href = isLoginPage() ? location.href : '/admin.html';
    });
    document.body.appendChild(pill);
  }

  function showGate() {
    const gate = createGate();
    gate.style.display = 'grid';
    const input = gate.querySelector('#odopAdminKeyInput');
    const button = gate.querySelector('#odopAdminLoginBtn');
    const msg = gate.querySelector('#odopAdminAuthMsg');
    setTimeout(() => input?.focus(), 0);

    const submit = async () => {
      const key = input.value.trim();
      if (!key) { msg.textContent = 'Please enter the Admin API Key.'; input.focus(); return; }
      button.disabled = true;
      msg.textContent = 'Checking key…';
      try {
        const response = await originalFetch('/api/admin/config', { headers: { 'x-admin-key': key }, cache: 'no-store' });
        if (!response.ok) {
          msg.textContent = response.status === 401 ? 'Invalid Admin API Key.' : 'Admin service is not available right now.';
          return;
        }
        const data = await response.json();
        if (!data || data.success !== true) {
          msg.textContent = data?.error || 'Admin authentication failed.';
          return;
        }
        writeSession(key);
        gate.style.display = 'none';
        document.body.classList.add('odop-admin-authenticated');
        const legacy = document.getElementById('adminKey');
        if (legacy) legacy.value = key;
        ensurePill();
        unlockLegacyPage();
        window.dispatchEvent(new CustomEvent('odop-admin-authenticated'));

        // When authentication was requested by another admin page, return there.
        // Keep only same-origin admin HTML paths; never trust an external redirect.
        if (isLoginPage()) {
          const params = new URLSearchParams(location.search);
          const requested = params.get('return') || '';
          let destination = '';
          try {
            const target = new URL(requested, location.origin);
            const leaf = (target.pathname.split('/').pop() || '').toLowerCase();
            if (target.origin === location.origin && ADMIN_PAGES.has(leaf) && leaf !== 'admin.html') {
              destination = target.pathname + target.search + target.hash;
            }
          } catch (_) {}
          if (destination) {
            window.location.replace(destination);
          }
        }
      } catch (error) {
        msg.textContent = 'Unable to reach the admin API.';
      } finally {
        button.disabled = false;
      }
    };

    button.onclick = submit;
    input.onkeydown = (event) => { if (event.key === 'Enter') submit(); };
  }

  window.ODOPAdmin = {
    getKey: currentKey,
    isAuthenticated: () => !!readSession(),
    touch,
    logout: () => { clearSession(); window.location.href = '/admin.html'; },
    fetch: (url, options = {}) => {
      const headers = new Headers(options.headers || {});
      const key = currentKey();
      if (key && String(url).includes('/api/admin/')) headers.set('x-admin-key', key);
      touch();
      return originalFetch(url, { ...options, headers });
    }
  };

  // Transparently attach the active admin key to existing admin-page fetch calls.
  window.fetch = (url, options = {}) => {
    const headers = new Headers(options.headers || {});
    const key = currentKey();
    if (key && String(url).includes('/api/admin/')) headers.set('x-admin-key', key);
    if (key) touch();
    return originalFetch(url, { ...options, headers });
  };

  function bootstrap() {
    if (!isAdminPage()) return;
    addSharedStyles();
    const session = readSession();
    if (session) {
      document.body.classList.add('odop-admin-authenticated');
      const legacy = document.getElementById('adminKey');
      if (legacy) legacy.value = session.key;
      ensurePill();
      unlockLegacyPage();
      return;
    }
    if (!isLoginPage()) {
      window.location.replace('/admin.html?return=' + encodeURIComponent(location.pathname + location.search));
      return;
    }
    showGate();
  }

  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'].forEach(type => {
    document.addEventListener(type, () => touch(), { passive: true });
  });

  setInterval(() => {
    if (isAdminPage() && !readSession()) {
      clearSession();
      if (!isLoginPage()) window.location.replace('/admin.html');
      else showGate();
    }
  }, CHECK_INTERVAL);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  else bootstrap();
})();
