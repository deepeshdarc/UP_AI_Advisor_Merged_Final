// services/analytics.js
const storage = require('node-persist');

const LOGS_KEY = 'analytics_logs';

/**
 * Logs a user query and its processed details for analytics.
 * @param {object} logData - The data to log.
 * @param {string} logData.question - The user's original question.
 * @param {string} logData.intent - The detected intent.
 * @param {object} logData.entities - Extracted entities.
 * @param {string|null} logData.schemeName - The name of the scheme that was matched.
 * @param {string} logData.mode - The final response mode.
 */
async function logQuery(logData) {
    try {
        const logs = await storage.getItem(LOGS_KEY) || [];
        logs.push({
            timestamp: new Date().toISOString(),
            ...logData
        });
        await storage.setItem(LOGS_KEY, logs);
    } catch (error) {
        console.error('Analytics logging failed:', error);
    }
}

/**
 * Generates a report from the logged analytics data.
 * @returns {object} An analytics report.
 */
async function getAnalyticsReport() {
    const logs = await storage.getItem(LOGS_KEY) || [];

    const schemeCounts = {};
    const intentCounts = {};
    const keywordCounts = {};

    logs.forEach(log => {
        // Count schemes
        if (log.schemeName) {
            schemeCounts[log.schemeName] = (schemeCounts[log.schemeName] || 0) + 1;
        }
        // Count intents
        if (log.intent) {
            intentCounts[log.intent] = (intentCounts[log.intent] || 0) + 1;
        }
    });

    const sortable = (obj) => Object.entries(obj).sort(([, a], [, b]) => b - a);

    return {
        totalQueries: logs.length,
        mostFrequentSchemes: sortable(schemeCounts),
        mostFrequentIntents: sortable(intentCounts),
        last10Queries: logs.slice(-10).reverse()
    };
}

module.exports = { logQuery, getAnalyticsReport };