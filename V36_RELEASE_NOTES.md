# V36 Release Notes — Local GGUF Regression Preservation

Purpose: restore the legacy `local_gguf.modelPath` configuration field expected by the existing V33 regression test without changing runtime selection, deterministic ODOP logic, calculators, benchmarks, or provider behavior.

Changes:
- Added `providers.local_gguf.modelPath` as a backward-compatible alias of the existing model path.
- Retained `providers.local_gguf.model` for current runtime consumers.
- Restored the V33 local-GGUF regression test into the release package because it is part of the historical regression suite.
- Added a focused V36 compatibility test.
- No deterministic engine changes.
- No AI presentation behavior changes.
