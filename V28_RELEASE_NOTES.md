# V28 — ODOP vs MDA Comparison Selection Fix

## Problem fixed
When a comparison had two ambiguous sides (for example `ODOP vs MDA`), the UI correctly showed both candidate groups, but a numeric selection such as `3,2` could be reinterpreted as a new query instead of completing the pending comparison. In addition, the `ODPMDA Scheme` record can legitimately appear in both ambiguity groups; selecting it on both sides must not produce a self-comparison or fall through to a generic data-unavailable response.

## Changes
- Resolve `comparison_multi_selection` numeric choices before the normal AI/understanding/parser pipeline.
- Preserve the full two-sided pending comparison state instead of collapsing it into legacy flat candidate state.
- Reject same-canonical-record selections across the two sides while keeping the picker state intact.
- Disable an already-selected canonical record in the other comparison-side dropdown so the UI prevents self-comparison before submit.
- Added regression coverage for `ODOP vs MDA`, including valid combinations and the shared `ODPMDA Scheme` collision.

## Safety
- No AI scheme-selection authority added.
- No calculation rules changed.
- No search ranking/data changed.
- Deterministic comparison engine remains authoritative.
