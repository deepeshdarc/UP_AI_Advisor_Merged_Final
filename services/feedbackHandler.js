// services/feedbackHandler.js
const storage = require('node-persist');

const FEEDBACK_LOGS_KEY = 'feedback_logs';

/**
 * Logs user feedback.
 * @param {object} feedbackData - The feedback data to log.
 * @param {string} feedbackData.question - The user's question.
 * @param {string} feedbackData.answer - The provided answer.
 * @param {string} feedbackData.feedback - 'like' or 'dislike'.
 * @param {string} feedbackData.mode - The response mode.
 * @param {string} feedbackData.sessionId - The user's session ID.
 */
async function logFeedback(feedbackData) {
    try {
        const logs = await storage.getItem(FEEDBACK_LOGS_KEY) || [];
        logs.push({
            timestamp: new Date().toISOString(),
            ...feedbackData
        });
        await storage.setItem(FEEDBACK_LOGS_KEY, logs);
    } catch (error) {
        console.error('Feedback logging failed:', error);
    }
}

module.exports = { logFeedback };