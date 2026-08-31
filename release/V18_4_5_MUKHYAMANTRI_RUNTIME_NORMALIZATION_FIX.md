# V18.4.5 — Mukhyamantri Runtime Variant Normalization Fix

## Problem observed in V18.4.4 live testing

Parser-level variant certification passed, but live/manual runtime showed inconsistent behavior:
- `mukhya mantri` could degrade to the generic token `mantri` and surface an unrelated record.
- `mukhyamantry` / `mukhmantri` could hit the knowledge-boundary fallback instead of the Mukhyamantri family.

## Root cause

The parser had variant normalization in one ambiguity path, but the live `mainHandler` also performs earlier knowledge-boundary and direct-identity work using raw user text. Therefore parser-level normalization did not guarantee runtime-path normalization.

## Fix

A generic orthographic family normalizer is now applied in both layers:
- `services/queryParser.js` — universal family ambiguity identity normalization.
- `services/mainHandler.js` — knowledge-boundary and direct-identity matching.

Handled variants include:
- `mukhyamantri`
- `mukhya mantri`
- `mukhyamantrii`
- `mukhyamantry`
- `mukhmantri`
- `mulkha mantri`
- Hindi `मुख्य मंत्री` / `मुख्यमंत्री`

The normalizer only canonicalizes spelling/spacing; it never assigns a scheme ID and does not change any calculation rule or canonical registry data.

## Safety / preservation

- `schemes.json` unchanged.
- `services.json` unchanged.
- Calculator formulas unchanged.
- Context lifecycle logic unchanged.
- Existing 195 Jest tests remain the certification baseline from V18.4.4.

## New certification intent

The dedicated variant suite now covers the added spelling variant and a runtime-normalization static guard, while the existing exact-name, family-level, and intent-aware cases remain preserved.
