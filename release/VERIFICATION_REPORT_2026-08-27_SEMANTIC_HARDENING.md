# ODOP AI — Verification Report (Semantic Hardening)

**Date:** 2026-08-27  
**Source:** exact uploaded project archive `All.zip` unpacked to the working copy used for this verification.

## PROJECT STATUS

**PARTIAL / RELEASE-CANDIDATE READY — application logic verified; Windows runtime gate BLOCKED in this container because the supplied archive does not contain `node_modules`, and this environment has no dependency installation access.**

This report deliberately does **not** claim 100/100 or full production verification.

## What was hardened

1. **Output-scoped dynamic calculation**
   - The calculation engine now derives required inputs from the dependency graph of the output(s) actually requested.
   - Non-influential finite enum inputs are pruned by evaluating the canonical JSON rules rather than by scheme-specific hardcoding.
   - Multiple explicitly requested outputs are preserved (`subsidy + contribution + bank loan`) instead of collapsing to the first detected field.
   - Compound comparison calculations can request all outputs for each compared scheme when the user says to calculate without naming a single output.

2. **Safe clarification behavior**
   - A calculation asks only for inputs that can affect the requested result.
   - Example validated behavior: for PMEGP, a low project amount can avoid asking for sector when sector does not change the requested subsidy result; at amounts where the sector changes the cap, sector is still requested.

3. **Noun-only financial queries**
   - Bare queries such as `PMEGP loan`, `PMEGP subsidy`, and `ODOP Margin Money` no longer trigger an unnecessary calculation questionnaire.
   - A quantitative cue such as `kitna`, `how much`, an amount, or a calculation request is still allowed to enter calculation flow.
   - Eligibility/process/certificate wording is protected from the bare-financial guard.

4. **Ambiguity-safe comparison resolution**
   - Shared aliases are treated as ambiguity evidence rather than permission to choose the first record.
   - Explicit comparison targets are resolved from canonical/uniquely-owned identities.
   - Broad terms such as `ODOP`, `Yuva`, `Handloom`, and `Powerloom` no longer inject unrelated schemes into a comparison.
   - Explicit three-target comparisons are preserved.

5. **Concept vs. concrete scheme precedence**
   - A concrete named scheme such as `ODOP Margin Money Scheme` wins over a generic concept record when the user asks about that concrete scheme.

6. **Recommendation protection**
   - Recommendation queries containing an age or another numeric profile value no longer get hijacked by an unrelated scheme calculation input.

7. **Semantic Forensic Oracle V3**
   - Added `tools/semantic_forensic_oracle_v3.js` and `RUN_SEMANTIC_FORENSIC_AUDIT_V3.bat`.
   - V3 distinguishes strict expected-mode mismatch from a valid clarification where the clarification asks only genuinely required inputs.
   - It also tracks entity mismatch, comparison target contamination, and over-clarification.

## Verification results

### Original 714-question regression benchmark

**714 / 714 PASS — 100.00%**

All benchmark categories passed, including calculation variants, eligibility, process/documents/portal, comparison, concepts, multi-intent, session chains, and the 280 generated mixed cases.

### Golden + boundary suite

**Golden: 50 / 50 PASS**  
**Boundary: 28 / 28 PASS**

### Dynamic calculation self-test

**11 explicit calculation checks PASS**, including PMEGP, ODOP CFC, MSME Policy, freight assistance, and stale-context protection.

### Partial-answer characterization

**4 / 4 PASS**

### Multi-intent characterization

**3 / 3 PASS**

### Long-question understanding characterization

**1 / 1 PASS**

### Knowledge-boundary characterization

**5 / 5 out-of-domain blocked; 4 / 4 valid definitions preserved**

### JavaScript syntax scan

**146 JS files checked; 0 syntax errors**

### Semantic Forensic Oracle V2 vs V3

The strict V2 oracle currently reports:

- **901 total**
- **739 pass**
- **162 strict-mode failures**

Those 162 are not accepted as 162 program bugs.

V3 reclassifies the same audit evidence as:

- **901 total**
- **739 hard-pass cases**
- **158 valid clarifications**
- **4 review cases**
- **0 hard failures**
- **0 entity mismatches**
- **0 comparison-target failures**
- **0 over-clarification findings**

Representative valid clarification: `PMEGP me 1 lakh project par subsidy kitni milegi` correctly asks for the two inputs that materially determine the subsidy rate (location and beneficiary category), while sector is identified as removable for that requested output.

## Security check performed

A source scan found no obvious hardcoded assignments matching common `ADMIN_SECRET`, API-key, password, or secret-key patterns in the packaged source. No `.env`, `.pem`, `.key`, or obvious secret-named file was found in the working copy outside `node_modules`.

This is a lightweight source scan, **not** a substitute for a complete production secret-management review.

## Runtime status

**BLOCKED in this container.**

Attempting `PORT=3000 AI_ENABLED=false node server-improved.js` stopped immediately because `dotenv` was not installed. The uploaded archive does not contain `node_modules`, and this environment does not have dependency-install access. Therefore localhost:3000/Windows runtime verification is not claimed here.

## Important remaining review item

The current application logic is strong on deterministic routing/calculation safety, but a true “lakhs of large questions” production proof still requires load testing with the user's actual Windows dependency/runtime environment, including sustained concurrency, memory behavior, latency distribution, and long-context adversarial traffic.

## Files changed for this hardening pass

- `services/dynamicCalculator.js`
- `services/calculator.js`
- `services/queryParser.js`
- `services/mainHandler.js`
- `services/comparisonHandler.js`
- `tools/semantic_forensic_oracle_v3.js`
- `RUN_SEMANTIC_FORENSIC_AUDIT_V3.bat`

## Safety / rollback

Pre-change backups created for the main calculation/routing changes:

- `services/dynamicCalculator.js.pre_dependency_slice_2026-08-27.bak`
- `services/mainHandler.js.pre_dependency_slice_2026-08-27.bak`

The original uploaded archive remains untouched outside this working copy.

## Output package

A cleaned release-candidate ZIP is created from this exact patched working copy. It excludes `node_modules`, transient runtime logs, the uploaded source archive, and internal backup snapshots from the distributable package, while retaining source, canonical JSON data, tests, audit tools, V3 results, and this report.
