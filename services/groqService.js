// services/groqService.js
const OpenAI = require('openai');
const { aiAllowed, selectedProvider } = require('./aiGate');

const groqClient = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: "https://api.groq.com/openai/v1"
});

async function askGroq(prompt) {
    if (!aiAllowed() || selectedProvider() !== 'groq') return null;
    if (!process.env.GROQ_API_KEY) throw new Error('GROQ_API_KEY is not configured.');
    const completion = await groqClient.chat.completions.create({
        model: "llama-3.3-70b-versatile", // या "mixtral-8x7b-32768"
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7,
        max_tokens: 512
    });
    return completion.choices[0].message.content;
}