// services/recommendationEngine.js
const { detectLanguage } = require("../utils/helpers");
const { aiAllowed, selectedProvider } = require('./aiGate');

async function getBestSchemeRecommendation(question, session, lang, groqClient, allSchemes) {
    // अगर chat history में 2 से कम exchanges हैं, तो मना कर दें
    if (!session.history || session.history.length < 2) {
        return lang === 'hi' 
            ? "😅 आपने अभी तक कोई स्कीम नहीं पूछी है। पहले कुछ स्कीम के बारे में पूछें, फिर मैं बताऊँगा कि आपके लिए सबसे बेस्ट कौन सी है।"
            : "😅 You haven't asked about any schemes yet. Ask about a few schemes first, then I'll tell you the best one.";
    }

    // अगर Groq/OpenAI उपलब्ध है, तो AI से पूरी हिस्ट्री पढ़वाकर बेस्ट स्कीम निकलवाएँ
    if (groqClient && aiAllowed() && selectedProvider() === 'groq') {
        try {
            const systemPrompt = `
आप एक Expert Financial Advisor हैं। नीचे User और Assistant के बीच हुई पूरी Chat History दी गई है।
User ने आखिर में पूछा है: "${question}"
उसकी पूरी बातचीत के आधार पर बताएँ कि उसके लिए **सबसे अच्छी (Best)** योजना कौन सी है और क्यों।

⚠️ सिर्फ एक योजना का नाम बताएँ और 3-4 लाइनों में कारण स्पष्ट करें।
            `;
            const userPrompt = `
Chat History:
${JSON.stringify(session.history, null, 2)}
            `;

            const completion = await groqClient.chat.completions.create({
                model: "llama-3.3-70b-versatile",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt }
                ],
                temperature: 0.4,
                max_tokens: Number(process.env.AI_RECOMMENDATION_MAX_TOKENS || 500)
            });

            return completion.choices[0]?.message?.content || null;
        } catch (err) {
            console.error("❌ AI Recommendation failed:", err.message);
            // अगर AI फेल हो, तो Local Logic पर आ जाएँ
        }
    }

    // 🔥 FALLBACK: Local Logic - जो स्कीम सबसे ज्यादा बार पूछी गई, उसे बेस्ट मानें
    const schemeCount = {};
    const schemeDetails = {};
    const allSchemeNames = allSchemes.map(s => s.name.toLowerCase());

    for (const entry of session.history) {
        const q = entry.question?.toLowerCase() || '';
        for (const scheme of allSchemes) {
            const name = scheme.name.toLowerCase();
            if (q.includes(name) || name.split(' ').some(word => q.includes(word) && word.length > 4)) {
                if (!schemeCount[name]) {
                    schemeCount[name] = 0;
                    schemeDetails[name] = scheme;
                }
                schemeCount[name]++;
            }
        }
    }

    let bestName = null;
    let maxCount = 0;
    for (const [name, count] of Object.entries(schemeCount)) {
        if (count > maxCount) {
            maxCount = count;
            bestName = name;
        }
    }

    if (bestName && schemeDetails[bestName]) {
        const scheme = schemeDetails[bestName];
        const userName = session.userName || '';
        const greeting = userName ? `${userName} जी, ` : '';
        return `${greeting}आपने सबसे ज्यादा **${scheme.name}** के बारे में पूछा है (${maxCount} बार)। मेरी राय में यही आपके लिए सबसे बेस्ट स्कीम है क्योंकि ${scheme.description || scheme.objective || 'यह आपकी ज़रूरतों से मेल खाती है।'}`;
    }

    return lang === 'hi' 
        ? "🤔 मुझे आपकी बातचीत के आधार पर कोई खास स्कीम नहीं मिली। कृपया कुछ योजनाओं के नाम ज़रूर बताएँ।"
        : "🤔 I couldn't find a specific scheme based on your conversation. Please mention some scheme names.";
}

module.exports = { getBestSchemeRecommendation };