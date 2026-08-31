# UP AI Advisor — UP-wide Coverage & Gap Table
**Audit date:** 31-Aug-2026

## Executive coverage snapshot

| Area | Current state | Coverage | Status | What remains / user action |
|---|---|---:|---|---|
| UP district identity | Official district portal mapping | 75/75 | ✅ | Keep aliases under maintenance |
| Current ODOP district products | Mapped from official ODOP district page | 75/75 | ✅ | Re-verify when portal changes |
| Detailed DIC contacts | Address/phone/email traceably populated | 4/75 | 🟡 | Obtain and verify the remaining 71 DIC records |
| District official portals | Official district portal links | 75/75 | ✅ | Keep URL-health monitoring |
| Development blocks | Full block directory | 0/820 | 🔴 | Need official block master + local office contacts |
| Tehsil / subdivision directory | Full structured directory | Not integrated | 🔴 | Need authoritative statewide dataset |
| Village / town-level directory | Full structured directory | Not integrated | 🔴 | Need authoritative statewide dataset |
| Local office contacts beyond DIC | Department-wise local contact directory | Partial | 🔴 | Need department + district + office master |
| ODOP CFC directory | Official list exists; many records need contact/status validation | Partial | 🟡 | Validate every CFC address/phone/status before treating as authoritative |
| Scheme registry | Current local registry | 41 schemes | 🟡 | Reconcile against broader official scheme universe |
| Official MSME 1-Connect universe | Portal currently shows 53+ total items (9 UP schemes, 21 central schemes, 23 policies) | 53+ portal items | 🟡 | Map portal cards to local canonical records and determine which should be included |
| Exact scheme process | Scheme-specific exact process | 14/41 | 🟡 | Obtain verified step-by-step process for remaining schemes |
| Guided process | Reusable/template/portal-guided | 41/41 effective | ✅ | Improve exactness over time |
| GO / circular registry | Verified direct documents where known | Partial | 🟡 | Build scheme-by-scheme GO index with GO no., date, page evidence |
| Source verification notes | Explicit record-level notes | 17/56 records currently complete; 39 need verification-note completion | 🟡 | Add field-level verification notes to remaining records |
| Application portals | Present where available | Partial | 🟡 | Fill missing portals only from authoritative sources |
| Hindi scheme fields | Core Hindi fields | 41/41 core schemes | ✅ | Continue language QA for secondary fields/services |
| Training/toolkit directory | Scheme-level support exists | Partial | 🟡 | Add statewide training-centre / batch / contact directory |
| Bank / lending directory | Scheme guidance exists | Partial | 🔴 | Need current participating-bank/branch dataset where officially published |
| Export / market support | Several scheme records exist | Partial | 🟡 | Add current event/calendar and exporter support records with freshness dates |
| All government departments | Unified UP-wide knowledge graph | Not integrated | 🔴 | Scope currently focuses on MSME/ODOP and related services |
| "Any question" guarantee | Open-domain factual QA | Intentionally bounded | ✅/🔴 | Do not hallucinate; unsupported questions should fail closed or provide official referral |

## Data-quality backlog from the local completeness audit

| Missing field | Records | Priority | Meaning |
|---|---:|---|---|
| `source_verification_note` | 39 | 🔴 High | Source exists, but the record lacks a concise field-level verification note |
| `application_portal` | 15 | 🟠 Medium | Current application URL was not stored for these records |
| `benefits` | 13 | 🟠 Medium | Service/concept records need richer benefit/use-case metadata |
| `last_updated` | 12 | 🟠 Medium | Freshness date missing on some service/concept records |
| `eligibility` | 9 | 🟠 Medium | Mostly utility/concept/service records or policy records; add only when conceptually applicable |
| `source_url` | 11 | 🟠 Medium | Mostly concept/service records; add authoritative source where applicable |

## Records needing source-verification-note completion

TECH-002, TECH-003, TECH-004, TECH-005, TECH-006, TECH-007, TECH-008, INFRA-001, INFRA-002, MKT-001, MKT-002, MKT-003, MKT-004, MKT-005, MKT-006, MKT-007, MKT-008, MKT-009, CAP-001, CAP-002, CAP-003, CAP-004, SOCIAL-001, SOCIAL-002, SOCIAL-003, AWARD-001, AWARD-002, and additional records flagged by the completeness JSON.

> The completeness checker is intentionally generic. Concept records and directory utilities do not necessarily need every scheme-style field. The backlog should therefore be handled by record type, not by blindly adding empty fields.

## High-value information that was not found as a sufficiently authoritative statewide dataset during this audit

1. A single, current, authoritative **all-UP DIC directory with verified address + phone + email for all 75 districts** was not found in the sources reviewed. Four DIC records were already traceable enough to retain; 71 remain portal-only.
2. A single authoritative **820-development-block directory** with block-level industry/MSME office contacts was not found in the current source set.
3. A single statewide **tehsil/subdivision/village-level MSME/industry service directory** was not found in the current source set.
4. A single canonical **all-department, all-local-office contact graph** for Uttar Pradesh was not found; the current product is still centered on ODOP/MSME and directly related services.
5. A complete, field-normalized **GO index for every scheme** (GO number/date/page-evidence/PDF) was not found as one authoritative dataset; the product therefore only exposes direct documents when a verified document link is available.
6. A complete, current **participating bank + branch directory for every relevant scheme** was not found as one stable statewide source.

## What the developer/user can work on next

**Priority 1:** collect/verify 71 missing DIC records.

**Priority 2:** build the 820-block directory and map each block to district, tehsil, local industries/MSME office and official portal.

**Priority 3:** reconcile the local 41-record scheme registry against the broader official MSME 1-Connect catalogue and explicitly classify each item as UP scheme / central scheme / policy / service / programme.

**Priority 4:** create a GO evidence index for every canonical scheme.

**Priority 5:** convert the 14 exact processes into 41 exact processes wherever official step-by-step documentation exists.

**Priority 6:** add training centres, CFCs, banks and other local support institutions only from verified authoritative sources.

## Safety rule

The system must not fill a missing contact, GO link, eligibility rule, subsidy percentage or local office name by inference. When authoritative evidence is missing, it should say that it could not verify the current detail and point the user to the official source.
