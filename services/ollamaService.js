async function generateOllamaResponse(prompt, model = "llama3.2:3b", ollamaUrl = "http://127.0.0.1:11434/api/generate") {
    try {
        const response = await fetch(ollamaUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: model,
                prompt: prompt,
                stream: false // हमें एक साथ पूरा जवाब चाहिए
            })
        });

        if (!response.ok) {
            throw new Error(`Ollama Error: ${response.statusText}`);
        }

        const data = await response.json();
        return data.response; 
    } catch (error) {
        console.error("❌ Ollama Fetch Failed:", error.message);
        return null; // ताकि कोड लोकल सर्च पर फॉलबैक कर सके
    }
}

module.exports = { generateOllamaResponse };