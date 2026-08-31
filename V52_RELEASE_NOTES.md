# V52 — AI Presentation Completion + Thinking UI

Surgical follow-up to V51.1.

- Removes the API route’s legacy 96-token presentation cap.
- Presentation default budget is 600 tokens, configurable up to 800.
- Local GGUF presentation generation defaults to 600 tokens.
- Strengthens presentation instructions: no substantive omission and requested-language adherence.
- Replaces the loading text “उत्तर तैयार हो रहा है...” with “Thinking...” plus animated dots.
- Deterministic scheme/calculation/comparison core is not intentionally modified by this patch.
