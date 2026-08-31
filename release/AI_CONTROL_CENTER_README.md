# AI Control Center

The project now has one protected admin page for AI configuration:

- Web page: `/admin/ai-control`
- Master modes: `OFF`, `SHADOW`, `PRESENTATION`
- Providers: Ollama, OpenAI, Gemini, Groq, DeepSeek, and any OpenAI-compatible endpoint
- Provider model/base URL/API-key settings are managed from the page.
- Changes are written to `.env`, immediately applied to the running Node process, and backed up under `.data/ai-config-backups`.
- Secrets are masked in API responses and are never returned to the browser in clear text.

## Safety contract

The deterministic ODOP engine remains authoritative. AI is presentation-only by design. The AI layer cannot calculate subsidies, select an unverified scheme, or invent official facts. If presentation AI fails, the deterministic result remains available.

## Offline modes

For a fully offline run, set `AI_MODE=off`. The application then uses the deterministic registry/rules only and does not call an external AI provider.

For local AI, use `AI_PROVIDER=ollama` and a locally available Ollama model.

## API key handling

Do not place secrets in `public/`. The control page sends the admin key through the existing `x-admin-key` protection and the server writes AI keys only to `.env`.
