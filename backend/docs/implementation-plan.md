# Backend implementation plan

Approved with the user on 7 December 2026. Sources: `backend/docs/backend-architecture.md`, `docs/spec.md`, `docs/srs-signoff-plan.md`, `docs/decisions/phase-0.md`, SRS v1.3 and `AGENTS.md`.

The planner gives each task a detailed brief in `backend/docs/tasks/task-NN-*.md` before work starts. This file is the map. The brief is the contract.

Full per-phase detail (what, where, how and when for every task) is in the spec `.kiro/specs/backend-delivery-plan/requirements.md`.

## Agreed decisions

| Topic                  | Decision                                                                                                                                                                                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope                  | Full backend. Phases 1–5 broken into tasks, plus Phase 6 backend readiness.                                                                                                                                                                                                                                    |
| Gate                   | Foundation (Tasks 1–7) can proceed. Phase 1 is unblocked: the owner approved SRS v1.3 and the Phase 1 decisions in chat on 9 December 2026 (`docs/decisions/phase-0-client-decisions.md`). Later FR tasks also need their own Phase 0 decision. Undecided rules become `TODO(Phase0)` stubs behind interfaces. |
| Data layer             | Official MongoDB driver with hand-written repositories. Tests use Jest, `mongodb-memory-server` as a replica set, and Supertest.                                                                                                                                                                               |
| Payments               | **Final:** Paytm Payment Gateway with the client's Paytm Business account (`docs/decisions/payments-paytm.md`). `AGENTS.md` and `docs/spec.md` are aligned (PR #1).                                                                                                                                            |
| CI and packaging       | GitHub Actions. One Docker image runs `api` or `jobs`. A separate FFmpeg encoder image runs on EC2.                                                                                                                                                                                                            |
| Encoder launch         | EC2 `RunInstances` from a launch template. The worker claims a leased attempt and shuts itself down.                                                                                                                                                                                                           |
| Sessions               | Opaque sessions stored as SHA-256 hashes. Students send `Authorization: Bearer` plus `X-Firebase-Token`. Staff get a `__Host-staff_sid` HttpOnly, Secure, SameSite=Strict cookie and a synchronizer CSRF token in `X-CSRF-Token`.                                                                              |
| Validation             | zod with `nestjs-zod`. OpenAPI through `@nestjs/swagger` and `cleanupOpenApiDoc`.                                                                                                                                                                                                                              |
| Infrastructure as code | AWS CDK in TypeScript under `backend/infra`.                                                                                                                                                                                                                                                                   |

## Conventions

- **Routes:** `/v1/...` for students, `/v1/admin/...` for staff and `/v1/webhooks/paytm/...` for Paytm.
- **Errors and paging:** errors use `{ error: { code, message, details? } }`. Pagination is cursor-based.
- **Values:** ids are strings outside the database. Money is integer paise. Times are UTC instants. IST days are `YYYY-MM-DD` strings from `IstCalendar`.
- **Repositories:** one repository per collection. Indexes are declared in migrations. Writes accept an optional session. Writes that must commit together use `TransactionRunner.run()`, and that includes job enqueues (the outbox pattern).
- **Database users:** the API, jobs process and encoder each have their own user. The encoder can write only to `encoding_attempts`. `audit_events` is insert-only with a `prevHash` chain.
- **Logs:** never contain phone numbers, tokens, chat text, payment payloads or signed cookies.

## Decided for Phase 1 (owner approval, 9 December 2026)

See `docs/decisions/phase-0-client-decisions.md` and `docs/decisions/cr-001-admin-email-password-login.md`.

- **Minor consent (FR-006):** no minimum age; mandatory parent or guardian consent checkbox under 18, with the consent version and time stored.
- **Deletion and retention (FR-007–011):** FR-011 as written. After 30 days, purge personal, chat and progress data and the Firebase user; keep financial records and audit events with an anonymised account id.
- **Staff roles (FR-109, FR-114):** one Super Admin at launch, who is the owner (`isOwner = true`). The full custom role system is still built.
- **Student session (FR-003, FR-004):** no expiry; ends on logout, sign-in on another device, suspension, blocking or deletion.
- **OTP freshness:** Firebase `auth_time` within 5 minutes for session exchange and sensitive actions.
- **Admin session (FR-110, FR-111):** sliding, 7 days idle, 30 days absolute; sensitive actions need fresh authentication within 5 minutes.
- **Suspension (FR-113):** no automatic subscription change; the admin uses FR-047 adjustments.
- **Admin login (CR-001, FR-110):** mobile OTP or Firebase email and password, admin panel only.

## Open decisions (implement as `TODO(Phase0)` stubs)

- **Accounts:** retried sign-in behaviour.
- **Premiere and playback:** backgrounding and restart. Revocation transport and credential lifetime.
- **Billing:** plan period length. GST inclusive or exclusive. Checkout channel per platform. Payment after promo reservation expiry. IST basis for the three-day refund window. Google Play UCB reporting.
- **Attendance and operations:** failed playback opens. Streak grace window. Partial days. Qualifying outages and who they cover. Notification groups. Metric definitions.

## Tasks

Status: ✅ done · 📝 brief ready · ⏳ not started · 🔒 gated

### Foundation

| #   | Task                                                                                                                                                                                                                                              | Status                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Scaffold NestJS with API and jobs entry points, `/v1/health/live`, clock lint rule                                                                                                                                                                | ✅                                                                                 |
| 2   | zod config, error format, redacted pino logs, helmet, CORS, body limits                                                                                                                                                                           | ✅                                                                                 |
| 3   | `Clock`, `FixedClock`, `IstCalendar`                                                                                                                                                                                                              | ✅                                                                                 |
| 4   | Mongo module, `TransactionRunner`, migrations and CLI, `/v1/health/ready`                                                                                                                                                                         | ✅                                                                                 |
| 5   | Durable job queue, leases, retries, runner, IST recurring scheduler, diagnostic job ([as built](tasks/task-05-job-queue.md))                                                                                                                      | ✅                                                                                 |
| 6   | OpenAPI export with drift check, Dockerfile (non-root, `api` or `jobs`), GitHub Actions (lint, typecheck, tests, coverage gate 80% overall and 90% on identity/access/billing/attendance, gitleaks, `npm audit --audit-level=high`, Docker build) | ✅                                                                                 |
| 6a  | Shared error contract and `/ready` 503, one pinned MongoDB version, always-reporting `backend-ci` check, branch coverage ≥ 82%, local development on Atlas                                                                                        | ✅                                                                                 |
| 7   | Lightsail dev and staging deploy (ECR, Secrets Manager, Atlas per environment, HTTPS proxy, migrations before cutover, automatic rollback, runbooks)                                                                                              | 🔒 needs the Lightsail instances, Atlas projects, IAM, DNS and GitHub environments |

### Phase 1: accounts (unblocked: owner approval, 9 December 2026)

| #   | Task                                                                                                                     | FRs               | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------ |
| 8   | `IdentityVerifier` port and Firebase adapter, `FreshAuthPolicy`, token replay store                                      | 001, 110          | ✅     |
| 9   | Staff accounts, bootstrap CLI, cookie sessions with CSRF, rate limits, email and password sign-in alongside OTP (CR-001) | 110, 111, 114     | ✅     |
| 10  | Custom roles, permission catalogue, deny-by-default guard, startup check for undecorated routes, staff management        | 109, 114, 116     | ✅     |
| 11  | Immutable audit log with hash chain, written inside transactions                                                         | 115–118           | ✅     |
| 12  | FAQs and versioned policy documents                                                                                      | 128–131, 006      | ✅     |
| 13  | Student registration and atomic single-session sign-in                                                                   | 001–004, 006, 131 | ✅     |
| 14  | Student guard (session, Firebase uid, account state), profile, phone change                                              | 003, 005          | ✅     |
| 15  | Suspension and blocking with reasons                                                                                     | 112, 113          | ✅     |
| 16  | OTP-confirmed deletion, 30-day recovery, idempotent purge                                                                | 007–011           | ✅     |

Task 11 is complete. Its exit checks cover transactional writes for all listed staff and role actions, bootstrap concurrency and rollback, hash-chain verification and tamper detection, restricted read access with filters and cursor paging, immutable routing/repository surfaces, migration idempotence, PII exclusion, and the full coverage gate.

Task 12 is complete. Its exit checks cover public FAQ and policy reads, admin lifecycle controls, immutable published policy versions, transactional audit events, migration 0006, development seed content, cache/rate-limit behavior, and the full content coverage gate.

Task 13 is complete. Its exit checks cover phone-only registration and sign-in, IST age and minor-consent rules, current policy acceptance, one active student session with atomic device replacement, migration 0007, route-specific rate limits, redacted validation failures, and the full students coverage gate.

Task 15 is complete. Its exit checks cover permissioned student list/detail endpoints, transactional suspend/lift/block transitions, session revocation and audit events, informational subscription notes without subscription changes, migration 0008, pagination/filter validation, no-unblock routing, PII exclusion, and the full students coverage gate.

Task 16 is complete. Its exit checks cover OTP-confirmed deletion, the 30-day recovery boundary, purged admin visibility, migration 0009 partial indexes, the IST purge schedule, idempotent personal-data purging with Firebase retry, retained audit/legal/financial records, the dev purge helper, PII exclusion, and the full students coverage gate.

### Phase 2: video and premieres (🔒 Phase 1)

| #   | Task                                                                                                                                                                                                       | FRs                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 17  | CDK staging infrastructure: S3 prefixes, CloudFront OAC, launch template, IAM                                                                                                                              | —                                          |
| 18  | ✅ Categories, difficulty levels and media metadata. Thumbnails moved to Task 19.                                                                                                                          | 093–095, 098                               |
| 19  | ✅ Storage adapter, local disk multipart uploads, MP4 validation, thumbnails and upload expiry. S3 remains a later task.                                                                                   | 094, 100–101, 103, 115                     |
| 19  | Resumable S3 multipart upload up to 8 GB with MP4 signature check and thumbnail upload                                                                                                                     | 094, 100, 101, 103                         |
| 20  | ✅ FFmpeg encoder worker and image. Review the parked `feature/FR-102-hls-packaging` branch.                                                                                                               | 102, 107                                   |
| 21  | Encoding orchestration through `EncoderLauncher`, heartbeat sweeper, retries, 30-day source cleanup                                                                                                        | 102–104                                    |
| 22  | ✅ [Premiere scheduling, fallback rotation, today's premiere, and guarded deletion](tasks/task-22-premiere-scheduling.md)                                                                                  | 013, 015, 022, 023, 096–098, 105, 106, 115 |
| 23  | Playback sessions, server offset, CloudFront signed cookies, renewal, and progress. Pause playback on devices using an older premiere revision and direct the app to the free YouTube catalogue (Task 25). | 012, 014–021, 025                          |
| 24  | Revoke playback on device transfer and add the notifier job. Notify devices playing an older premiere revision so they pause playback and the app opens the free YouTube catalogue (Task 25).              | 003, 015                                   |
| 25  | ✅ [Free YouTube catalogue](tasks/task-25-free-videos.md)                                                                                                                                                  | 026–033, 099, 107, 115                     |
| 25a | ✅ Premiere media and free-video category picker endpoints for permission-specific staff roles.                                                                                                            | 028, 096, 098                              |

### Phase 3: payments (🔒 Phases 1–2)

| #   | Task                                                                                                                                                                 | FRs                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 26  | Plans and owner-managed price versions                                                                                                                               | 034, 039, 040           |
| 27  | Pure pricing engine: promos and GST split                                                                                                                            | 044, 048–050            |
| 28  | Use subscription periods for entitlement and manual adjustments. Replace Task 22's deny-all premiere entitlement implementation with the active subscription lookup. | 010, 015, 046, 047, 113 |
| 29  | Checkout orders, promo reservation, Paytm initiation                                                                                                                 | 041, 051                |
| 30  | Verified webhooks, exactly-once activation, renewal stacking                                                                                                         | 035–038, 042, 051       |
| 31  | Reconciliation polling, unresolved payments view                                                                                                                     | 041, 042                |
| 32  | Gapless GST invoices (PDF)                                                                                                                                           | 045                     |
| 33  | Refunds, status tracking, credit notes, access effects                                                                                                               | 053–060                 |

### Phase 4: attendance, notifications, maintenance (🔒 Phases 2–3)

| #   | Task                                                 | FRs               |
| --- | ---------------------------------------------------- | ----------------- |
| 34  | Attendance once per IST day, watch time              | 061, 062, 068     |
| 35  | Pure streak and statistics engine, history views     | 063–067, 069, 070 |
| 36  | Push devices, notification centre, delivery pipeline | 090, 091          |
| 37  | 6 AM, 6 PM and expiry reminders                      | 085–087           |
| 38  | Admin announcements                                  | 088, 089          |
| 39  | App update and maintenance controls                  | 132–134           |
| 40  | Downtime extensions                                  | 135, 136, 092     |

### Phase 5: chat and reports (🔒 Phases 1 and 4)

| #   | Task                                             | FRs                         |
| --- | ------------------------------------------------ | --------------------------- |
| 41  | Conversations, messages, 15-minute edit window   | 071–074, 077, 078, 080, 084 |
| 42  | Attachments validated by magic bytes, 5 MB limit | 074–076                     |
| 43  | Chat push, retention purge, PDF/CSV export       | 079, 081–083                |
| 44  | Dashboard analytics                              | 119–126, 052                |
| 45  | Excel, CSV and PDF report exports                | 127                         |

### Phase 6: readiness

| #   | Task                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 46  | k6 load tests at 300, 450 and 500 viewers; CloudWatch alarms with SNS email; timed restore rehearsal; runbooks; final OpenAPI and schema docs |
