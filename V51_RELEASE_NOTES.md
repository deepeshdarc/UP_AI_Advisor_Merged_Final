# V51 — AI Presentation Completeness & Language Boundary Fix

Surgical changes on V50.1 baseline:
- Presentation stream token ceiling is driven by normalized provider configuration instead of a hard-coded 96-token cap.
- Default/minimum presentation budget increased to support complete scheme answers.
- Local GGUF keeps a 45s first-token window and up to 30s stall window.
- Current user-message language is authoritative; stored language is retained only for numeric/comma selections.
- `hindi me batao bhai`-style language-only requests preserve the active scheme and switch presentation language.
- Presentation prompts explicitly forbid substantive omission.
- Final AI presentation language is fail-closed validated.
- Deterministic core/comparison/calculation code is otherwise unchanged from V50.1.
