const storage = require("node-persist");

const SESSION_EXPIRY_MS = parseInt(
    process.env.SESSION_EXPIRY_MS || String(30 * 60 * 1000),
    10
);

async function getSession(sessionId) {
    const id = sessionId || "default";
    const storageKey = `session_${id}`;
    let session = await storage.getItem(storageKey);

    if (!session) {
        session = { messages: [], lastActive: Date.now() };
    }
    session.lastActive = Date.now();
    await storage.setItem(storageKey, session, { ttl: SESSION_EXPIRY_MS });
    return session;
}

async function addToSession(sessionId, role, content) {
    const session = await getSession(sessionId);
    session.messages.push({ role, content, timestamp: Date.now() });
    if (session.messages.length > 10) {
        session.messages = session.messages.slice(-10);
    }
    session.lastActive = Date.now();
    await storage.setItem(`session_${sessionId || "default"}`, session, { ttl: SESSION_EXPIRY_MS });
    return session.messages;
}

async function getSessionMessages(sessionId) {
    const session = await getSession(sessionId);
    return session.messages || [];
}

async function getActiveScheme(sessionId) {
    const storageKey = `active_scheme_${sessionId}`;
    return await storage.getItem(storageKey) || null;
}

async function setActiveScheme(sessionId, scheme) {
    const storageKey = `active_scheme_${sessionId}`;
    await storage.setItem(storageKey, scheme, { ttl: SESSION_EXPIRY_MS });
}

async function getFollowUpState(sessionId) {
    const storageKey = `follow_up_state_${sessionId}`;
    return await storage.getItem(storageKey) || { schemeId: null, lastDetailIndex: -1 };
}

async function setFollowUpState(sessionId, state) {
    const storageKey = `follow_up_state_${sessionId}`;
    await storage.setItem(storageKey, state, { ttl: SESSION_EXPIRY_MS });
}

/**
 * Ensures a session object has the correct, standardized context structure.
 * If the session or its context is missing, it initializes them with default values.
 * This function is the single source of truth for the session's shape.
 *
 * @param {object | null} session - The raw session object from storage.
 * @returns {object} A session object guaranteed to have the correct structure.
 */
function initializeSession(session) {
  const newSession = session || {};

  if (!newSession.context) {
    newSession.context = {
      userProfile: {
        name: null,
        district: null
      },
      activeEntity: {
        type: null,
        id: null
      },
      lastIntent: null,
      language: 'hi' // Default language
    };
  }

  if (!newSession.history) {
    newSession.history = [];
  }

  return newSession;
}

module.exports = {
    getSession,
    addToSession,
    getSessionMessages,
    getActiveScheme,
    setActiveScheme,
    getFollowUpState,
    setFollowUpState,
    initializeSession,
    storage, // ✅ यह होना चाहिए
};
