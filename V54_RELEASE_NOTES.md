# V54 — Complete AI Presentation Fix

Base: V53. Deterministic core preserved.

- Local GGUF presentation context default raised to 8192.
- Local GGUF presentation generation raised to 1800 default / 2400 max.
- Presentation evidence window raised to 20000 characters.
- Presentation validation length ceiling raised to 5000 chars.
- Language-only follow-ups are explicitly concise and do not repeat the full structured card.
- Existing fact, acronym, numeric, URL and language guards retained.
