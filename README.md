# ODOP V18.4 AI V26

Single-visible-answer AI presentation layer for the deterministic ODOP engine.

AI PRESENTATION mode uses the deterministic answer as authoritative evidence and asks the configured provider to polish/rewrite it in the user's language. The AI is not a knowledge source, calculator, scheme selector, or fact generator.

AI OFF continues to use the deterministic engine directly.


V29 fixes live PRESENTATION reset caused by requiring every numeric/URL token from the full verified reply to appear in a concise AI summary. New numbers/URLs introduced by AI are still rejected.

## Advisor Toolkit (vNext)

The merged release now includes a deterministic Applicant Copilot layer:

- `/api/advisor/profile` — extracts only user-provided applicant signals.
- `/api/advisor/recommend` — ranks canonical schemes without an LLM deciding facts.
- `/api/advisor/readiness` — produces an application-readiness view from structured data.
- `/api/advisor/evidence/:id` — shows source/GO/document links only when present in canonical data.
- `/api/advisor/action-plan` — combines recommendation, readiness, DIC information and next actions.
- `/api/advisor/health` — reports data completeness indicators for the toolkit.

The toolkit deliberately does not invent missing documents, GO URLs, eligibility or subsidy values. Unknown fields are surfaced as unknown/needs-source-check.
