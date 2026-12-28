# Admin Panel — Implementation Plan (Draft)

**Status:** Draft for owner and development-lead review
**Feature spec:** [`.kiro/specs/admin-panel/requirements.md`](../.kiro/specs/admin-panel/requirements.md), [`design.md`](../.kiro/specs/admin-panel/design.md) and [`tasks.md`](../.kiro/specs/admin-panel/tasks.md)
**Scope:** FR-114 admin web panel, with the FR ids traced per task in the full plan. Product behaviour remains defined by `docs/spec.md` and the SRS; engineering rules remain defined by `AGENTS.md`.

## Overview

The admin panel is a desktop-only React SPA in `admin-web/`. Staff use it for roles, staff, audit, FAQs, policies, students, media, premieres, billing, attendance views, announcements, system controls, chat and reports. The NestJS backend is always the authorization boundary: navigation and route checks only hide unavailable modules and never replace server enforcement.

Delivery is local-first. Build and test against the local backend and Firebase Auth Emulator, then add gated modules only when their backend contracts are merged. Hosting is last and is not part of the initial build.

## Current state

- `admin-web/` contains the admin application and this draft plan; no design record exists yet.
- The backend already contains the Phase 1 foundations and content work (identity/staff sessions, roles, audit, FAQs/policies). Backend task briefs are under `backend/docs/tasks/`.
- `docs/api/openapi.json` is the only source for generated API types. Three backend follow-ups are still needed: expose `Retry-After`, complete admin security/error declarations, and add staff cursor paging.
- `admin-web/DESIGN.md` will be created as **“proposed, owner approval pending”**. The architecture decision record will cite the approved hybrid architecture in `docs/decisions/phase-0.md`.

## Stack and toolchain

| Area     | Choice                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime  | Node 22.13 exact pin, npm, committed lockfile                                                                                                    |
| App      | React, Vite, strict TypeScript, React Router, TanStack Query, React Hook Form, zod                                                               |
| UI       | Radix UI primitives, CSS Modules and tokens, TanStack Table; Inter for UI, Playfair Display for page titles                                      |
| Auth/API | Firebase Web SDK with `inMemoryPersistence`; typed `ApiClient` generated from OpenAPI; HttpOnly `__Host-staff_sid`, in-memory CSRF/reauth tokens |
| Tests    | Vitest, Testing Library, MSW, fast-check; Playwright on Chromium, Firefox and WebKit; axe WCAG 2.1 AA checks                                     |
| CI       | `.github/workflows/admin.yml`, aggregate `admin-ci`, format/lint/type/coverage/build, OpenAPI drift, `npm audit`, three-engine E2E               |
| Browsers | Latest two stable desktop Chrome, Edge, Firefox and Safari; 1280 CSS px minimum layout with horizontal scrolling below                           |

Coverage gates are 80% on changed code and 90% on API client, session, sign-in/out, guards, registry permissions and `useSensitiveAction`.

## Phase order and task summary

| #   | Phase | Delivery item                                                                                                   | Gate / dependency                                         |
| --- | ----- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | 1     | Architecture decision, `DESIGN.md`, `/admin-web` layout in AGENTS.md                                            | None                                                      |
| 2   | 1     | Vite/strict TS scaffold, exact pins, lint bans, coverage, Clock/IST, env config, `admin-ci`, public status page | 1                                                         |
| 3   | 1     | UI kit, AppShell, dev gallery, axe                                                                              | 1–2                                                       |
| 4a  | 1     | Backend PR: expose `Retry-After`                                                                                | Existing backend; before 6b                               |
| 4b  | 1     | Backend PR: audit DTO, security schemes and error codes in OpenAPI                                              | Existing backend; before 5                                |
| 4c  | 1     | Backend PR: staff cursor paging                                                                                 | Existing backend; before 9                                |
| 5   | 1     | Generated types, typed ApiClient, ApiError, SessionStore; 90% coverage                                          | 2, 4b                                                     |
| 6a  | 1     | Early cross-engine Secure-cookie/session spike                                                                  | 2, 5; blocks all feature pages                            |
| 6b  | 1     | Email/password + phone OTP sign-in, reset, sign-out, guard, Retry-After countdown, Playwright emulator harness  | 4a, 5, 6a                                                 |
| 7   | 1     | Module registry, permission/owner guards, navigation and home                                                   | 3, 5, 6b                                                  |
| 8   | 1     | `useSensitiveAction`, Confirm Identity dialog and role management                                               | 7                                                         |
| 9   | 1     | Staff management with cursor paging and detail-only PII                                                         | 4c, 8                                                     |
| 10  | 1     | Audit viewer with URL-backed IST filters and safe metadata                                                      | 2, 4b, 7                                                  |
| 11  | 1     | FAQ categories and FAQs with raw-HTML-free Markdown preview                                                     | 8                                                         |
| 12  | 1     | Policy types, immutable published versions and one draft per type                                               | 11                                                        |
| 13  | 1     | Student search/detail and suspend/block                                                                         | **Backend Tasks 13–16**                                   |
| 14  | 2     | Video library, categories, difficulty levels, renditions and delete eligibility                                 | **Backend Tasks 18–25**                                   |
| 15  | 2     | Resumable 8 GB MP4 S3 multipart upload                                                                          | 14, same gate                                             |
| 16  | 2     | IST premiere calendar, single/bulk schedule, replace/cancel                                                     | 14–15, same gate                                          |
| 17  | 2     | Free-video publish/unpublish in a separate list                                                                 | 14, same gate                                             |
| 18  | 3     | Owner plans/prices in integer paise                                                                             | **Backend Tasks 26–33 + billing decisions**               |
| 19  | 3     | Owner promo codes and reasoned subscription adjustments                                                         | 13, 18, same gate                                         |
| 20  | 3     | Verified payments ledger, GST breakup and signed invoices                                                       | 18, same gate                                             |
| 21  | 3     | Refund decisions, partial refunds and credit notes                                                              | 13, 19–20, same gate                                      |
| 22  | 4     | Read-only student attendance history                                                                            | 13, **Backend Tasks 34–40**                               |
| 23  | 4     | Immediate/scheduled IST announcements                                                                           | 22, same gate                                             |
| 24  | 4     | App update prompts and maintenance controls                                                                     | 23, same gate                                             |
| 25  | 5     | Instructor/support chat, visible-tab polling, 15-minute edit/delete, gated export                               | **Backend Tasks 41–45**                                   |
| 26  | 5     | Dashboard metrics and Excel/CSV/PDF reports                                                                     | 20, 25, same gate                                         |
| 27  | 6     | S3 + CloudFront/OAC hosting and runbooks                                                                        | **Domain, AWS access, backend Task 7**; explicit approval |
| 28  | 6     | Supported-browser QA, axe sweep, admin manual and FR-mapped UAT checklist                                       | All built modules and 27                                  |

The six correctness properties live beside their features: IST conversion (2/10), safe return paths (6b), registry visibility (7), safe ApiError output (5), FAQ lifecycle (11), and paise round-trip (18, gated).

## Gates and delivery rules

- **No mock UI.** A gated module stays `available: false` with no route, page, fixture data or guessed endpoint until its backend dependency is merged into `develop` and its endpoints appear in `docs/api/openapi.json`.
- **Test first.** Every implementation task writes failing tests with FR ids first (`test(FR-xxx): ...`), then minimum code (`feat(FR-xxx): ...`), then refactor. Backend follow-ups 4a/4b/4c are separate briefs and PRs.
- **Playwright CI.** Add the cross-browser Playwright job with the first Playwright tests; Task A0 intentionally omits the old job because no Playwright config or test exists yet.
- **Security.** No tokens in web storage, no PII in lists/logs/analytics, no raw HTML Markdown, no client-side authorization decisions. Auth, session, sensitive-action, deletion and financial PRs include the AGENTS.md security checklist.
- **Checkpoints.** CP-1 follows the cross-engine session proof; CP-2 closes Phase 1; CP-3/CP-4 close gated video/billing; CP-5 precedes release.

## Open Phase 0 decisions

These remain `TODO(Phase0)` markers at their point of use and are not guessed: premiere fallback (FR-023), billing details (FR-034–FR-047), refund window basis (FR-053), notification groups (FR-088), report metric definitions (FR-119–FR-127), qualifying outages (FR-135), policy re-acceptance (FR-131), and the free-video player (FR-030–FR-031).

## Local-first topology

```text
Browser http://localhost:5173
  └─ /v1/... with credentials: include
       └─ Vite dev proxy (no path rewrite, target http://localhost:3000)
            └─ NestJS API, ADMIN_ORIGINS=http://localhost:5173
Firebase Auth Emulator supplies test identities; Playwright seeds staff/Firebase users.
```

`VITE_API_BASE_URL` is the Vite origin in this mode, not port 3000. The backend keeps its Secure, HttpOnly, SameSite=Strict, host-only `__Host-staff_sid` cookie. Chromium and Firefox can use HTTP localhost; WebKit/Safari uses the documented HTTPS localhost fallback (preferably mkcert). The early Task 6a spike proves this on all three engines before feature pages, using a temporary emulator-auth harness because the production sign-in UI is built in Task 6b. Routine tests use MSW/local backend test doubles and no live network.

## Deferred hosting plan

After the domain, AWS access and backend Task 7 gates open, Task 27 adds private S3 + CloudFront with Origin Access Control in `ap-south-1`, serving `admin.<domain>` on the same registrable site as the API. Separate buckets/distributions/config serve dev, staging and production. Responses carry CSP (`default-src 'self'`, `frame-ancestors 'none'`, approved API/Firebase/reCAPTCHA sources), HSTS, `nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`; unknown paths fall back to `index.html`. `vite preview` sends the equivalent CSP locally. Deployment, cache-invalidation and rollback runbooks live in `docs/runbooks`. No `infra/` directory, domain-specific rule or provisioned resource is created before the gate and explicit approval.

## Full specification

Use the linked spec documents for the complete 44 requirements, component interfaces, sequence diagrams, error handling and correctness properties. Use `.kiro/specs/admin-panel/tasks.md` for the executable checklist, branches, FR-tagged commit prefixes, per-task files/tests/demo outcomes and the dependency graph. This draft intentionally does not duplicate them.
