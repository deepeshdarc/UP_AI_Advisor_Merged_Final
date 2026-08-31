// services/chitChatHandler.js
const greetings = ['hello', 'hi', 'hey', 'namaste', 'salaam', 'good morning', 'good evening', 'नमस्ते', 'सलाम', 'हेलो', 'हाय', 'bhai', 'ji', 'thanks', 'thank you', 'ok', 'haan', 'yes', 'ठीक है'];
const introductions = ['my name is', 'mera naam', 'i am', 'main hoon'];

function handleChitChat(question, lang, userName = '') {
    const qLower = question.toLowerCase().trim();

    // 🔥 1. NAME QUESTION – "aapka naam", "your name", "tumhara naam" वाले सवाल (Regex)
    const nameQuestionRegex = /(aapka|tumhara|tumhari|your|mera|bot ka|ai ka)\s*(?:kya|what)?\s*(naam|name)\s*(?:kya|what|he|hai|is)?/i;
    const isNameQuestion = nameQuestionRegex.test(qLower) && !qLower.includes('scheme') && !qLower.includes('yojana');

    if (isNameQuestion) {
        const reply = lang === 'hi'
            ? '🤖 **मेरा नाम UP AI Advisor है।** मैं उत्तर प्रदेश की सरकारी MSME/औद्योगिक योजनाओं और सेवाओं के बारे में जानकारी देने के लिए बनाया गया हूँ। आप कोई भी सवाल पूछ सकते हैं।'
            : '🤖 **My name is UP AI Advisor.** I am designed to provide information about Uttar Pradesh government MSME/industrial schemes and services. You can ask me anything.';
        return { reply, mode: 'chit_chat', score: 85 };
    }

    // 🔥 2. SYSTEM QUESTIONS – बॉट की कार्यप्रणाली (जैसे "kaise samjhi")
    const systemRegex = /(kaise|how)\s*(samjhe|samjhi|understand|kaam karte|work)|(aapne|tumne)\s*(meri|मेरी)\s*(bhasha|language|baat)|logic|process/i;
    if (systemRegex.test(qLower) && !qLower.includes('scheme')) {
        const reply = lang === 'hi'
            ? `🤖 **मैं Natural Language Processing (NLP)** का उपयोग करता हूँ। 
        
मैं आपके सवाल को इन 4 स्टेप्स में समझता हूँ:
1️⃣ **भाषा पहचान** – पहचानता हूँ कि आपने हिंदी/हिंग्लिश में लिखा है या अंग्रेज़ी।
2️⃣ **कीवर्ड निकालना** – आपके शब्दों में से योजना का नाम, उम्र, पैसा (Amount) जैसी महत्वपूर्ण बातें निकालता हूँ।
3️⃣ **डेटाबेस सर्च** – निकाले गए कीवर्ड को मेरी 45+ योजनाओं से मिलाता हूँ।
4️⃣ **जवाब बनाना** – मिली जानकारी को आपकी भाषा (हिंदी/अंग्रेज़ी) में पढ़कर सुनाता हूँ।

अब आप बताइए, किस योजना के बारे में जानना चाहेंगे? 😊`
            : `🤖 **I use Natural Language Processing (NLP)**.

I understand your question in 4 steps:
1️⃣ **Language Detection** – Detect if you wrote in Hindi/Hinglish or English.
2️⃣ **Keyword Extraction** – Extract important things like scheme name, age, amount from your words.
3️⃣ **Database Search** – Match the keywords with my 45+ schemes.
4️⃣ **Response Generation** – Read the found information and present it in your language.

Now, tell me which scheme you want to know about? 😊`;
        return { reply, mode: 'chit_chat', score: 90 };
    }

    // 🔥 3. META QUESTIONS (WHO ARE YOU, WHAT CAN YOU DO) – पुराने वाले भी इसी में आ जाएँगे
    const metaRegex = /(aap|tum|you)\s*(kaun|who|kya|what)\s*(he|ho|are)|(what|kya)\s*(can|kar sakte|do|kaam)|purpose|help/i;
    if (metaRegex.test(qLower) && !qLower.includes('scheme')) {
        const reply = lang === 'hi'
            ? `🤖 **मेरा नाम UP AI Advisor है।** मैं उत्तर प्रदेश की सरकारी MSME/औद्योगिक योजनाओं और सेवाओं के बारे में जानकारी देने के लिए बनाया गया हूँ।\n\nआप मुझसे पूछ सकते हैं:\n• किसी विशेष योजना के बारे में\n• योजना की पात्रता, लाभ, आवेदन प्रक्रिया\n• आपकी उम्र के हिसाब से Eligible Schemes\n• दो योजनाओं की तुलना\n\nकृपया अपना सवाल पूछें।`
            : `🤖 **My name is UP AI Advisor.** I am designed to provide information about Uttar Pradesh government MSME/industrial schemes and services.\n\nYou can ask me about:\n• Specific schemes\n• Eligibility, benefits, application process\n• Schemes based on your age\n• Comparison of two schemes\n\nPlease ask your question.`;
        return { reply, mode: 'chit_chat' };
    }

    // 🔥 4. GREETINGS (Namaste, Hello, Hi)
    const isPureGreeting = greetings.some(g => qLower.startsWith(g));
    const nameMatch = qLower.match(/(?:my name is|mera naam hai|mera naam)\s+([a-zA-Z\u0900-\u097F]+)/);
    const name = nameMatch ? nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1) : '';

    if (name) {
        const reply = lang === 'hi'
            ? `नमस्ते ${name}! मैं आपकी क्या सहायता कर सकता हूँ? आप किसी सरकारी योजना के बारे में पूछ सकते हैं।`
            : `Hello ${name}! How can I assist you? You can ask me about any government scheme.`;
        return { reply, mode: 'chit_chat', score: 30 };
    }

    if (isPureGreeting && !name) {
        const greeting = userName ? `${userName} जी` : '';
        const reply = lang === 'hi'
            ? `नमस्ते${greeting ? ` ${greeting}` : ''}! मैं आपकी क्या सहायता कर सकता हूँ? आप किसी सरकारी योजना के बारे में पूछ सकते हैं।`
            : `Hello${greeting ? ` ${greeting}` : ''}! How can I assist you? You can ask me about any government scheme.`;
        return { reply, mode: 'chit_chat', score: 20 };
    }

    if (/(scheme|योजना|apply|आवेदन|eligible|पात्र)/i.test(qLower) && /i am|main hoon/i.test(qLower)) {
        return null; // chitChat नहीं, आगे बढ़ो
}
    if (introductions.some(i => qLower.includes(i))) {
        const reply = lang === 'hi'
            ? 'आपसे मिलकर अच्छा लगा! मैं योजनाओं से संबंधित आपके सवालों का जवाब देने के लिए यहाँ हूँ।' 
            : 'Nice to meet you! I am here to answer your questions about government schemes.';
        return { reply, mode: 'chit_chat', score: 30 };
    }

    return null;
}

module.exports = { handleChitChat };