# V8 informational presentation fix

## Root cause
AI presentation was blocked for normal informational modes because they were included in the protected-mode set. This made PRESENTATION mode return the same deterministic answer as OFF.

## Fix
Presentation now uses an explicit allow-list for informational modes:
- scheme_detail_full
- service_detail_full
- info_get
- concept
- dic_info
- dic_info_not_found
- process

Protected factual flows remain blocked from free-form AI presentation:
- calculation
- eligibility_check / eligibility_info
- documents
- comparison
- multi_intent
- clarification_needed

True streaming is enabled only when the result mode is on the presentation allow-list.
