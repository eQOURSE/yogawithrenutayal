# Yoga With Renu Tayal implementation plan

**Status** — Draft for development planning and client approval  
**Source** — [Yoga Classes App SRS v1.2, 3 December 2026](<Yoga Classes App — Software Requirements Specification (SRS) (1).md>)

This plan sequences the SRS into delivery phases for the Android and iOS student apps, the web admin panel, and the shared backend. It covers all 136 functional requirements. The SRS remains the source for product behaviour and acceptance. The phase order is proposed, and dates and staffing can be estimated after Phase 0.

## Phase overview

| Phase | Outcome | Primary SRS coverage | Dependencies |
| --- | --- | --- | --- |
| 0. Validation and planning | Approved business rules, architecture decisions, and acceptance scenarios | Sections 5–12 and decisions affecting several requirements | Client and development team review |
| 1. Platform and accounts | Students and staff can sign in and use their authorised features | FR-001–011, FR-109–118, FR-128–131 | Phase 0 decisions on consent, deletion, and staff access |
| 2. Video and daily premieres | Admins can publish video and eligible students can stream it | FR-012–033, FR-093–108 | Phase 1 identity, access, and environments |
| 3. Subscriptions and payments | Verified purchases, renewals, and refunds govern access | FR-034–060 | Phase 0 billing decisions and Phase 1 accounts. Integrate with playback from Phase 2. |
| 4. Attendance, notifications, and maintenance | Students can track practice and receive reminders. Admins can manage service interruptions. | FR-061–070, FR-085–092, FR-132–136 | Phase 2 premiere events and Phase 3 subscription state |
| 5. Chat and reporting | Staff can handle student conversations and export operational reports | FR-071–084, FR-119–127 | Phase 1 permissions and Phase 4 notification delivery. Reports use data from Phases 2–4. |
| 6. Release and handover | Tested mobile apps, production admin panel, and written client acceptance | Sections 5, 7–9 and end-to-end verification of FR-001–136 | All implementation phases complete |

Run the video and billing prototypes in parallel in Phase 0. Once the Phase 1 account and access interfaces are agreed, video and billing implementation can also overlap. Chat can start after admin permissions are in place. Financial and engagement reports depend on the underlying events from earlier phases.

## Phase 0 — Validation and planning

Resolve the decisions that determine how the most expensive and interconnected features work.

| Decision | What to record | Proposed decision owner |
| --- | --- | --- |
| Native billing validation | For Apple and Google in India, confirm product setup, publication of admin price changes and coupons, early renewal and plan changes, purchase restoration, refunds, invoice and GST handling, and settlement. Record store-specific behaviour and any gaps with the SRS. | Development team and client finance or compliance representative |
| Premiere behaviour | Define an open or reopen versus a resume or reconnect, when a playback session ends, midnight rollover, replacement during playback, cancellation, and fallback selection when no video is scheduled or ready. Validate the confirmed device-transfer cutoff under normal connectivity and measure the effect of buffering and network interruption. Agree on capture protection to test on Android and iOS. | Product owner and development team |
| Attendance and downtime | Define an eligible attendance event, streak treatment during the seven-day renewal window, elapsed and partial subscription days, watch time, and how cancelled days and outages affect attendance and extensions. | Product owner and development team |
| Privacy and retention | Confirm the launch age and consent policy, account deletion entry points, recovery behaviour, subscription handling, and purge rules for chat, attachments, exports, backups, and audit records. Validate what may be retained for financial or legal obligations. | Client compliance representative and development team |
| Infrastructure and acceptance | Choose the database and application frameworks, confirm the Google Cloud video and notification services, estimate operating costs, and define devices, test networks, load profiles, latency percentiles, and the uptime measurement window. | Development team |

**Confirmed device-transfer behaviour (FR-003 and FR-015)** — A successful sign-in on a new device must immediately stop a premiere playing on the old device. The backend revokes the old session's playback authorization at transfer, and the old app stops playback when it receives or detects that revocation. Phase 0 validation will document the observable cutoff under the agreed network conditions, including interrupted connectivity.

**Confirmed launch billing (FR-034–041)** — Use Apple In-App Purchase on iOS and Google Play Billing on Android. Validate Apple non-renewing subscriptions and Google Play prepaid plans as the product types for manually renewed monthly, quarterly, and yearly plans. Cashfree is deferred to a later release.

**Confirmed owner controls (FR-039–040 and FR-048–052)** — The owner sets initial plan prices and manages price changes and coupons from the web admin panel without a new app build. Checkout uses the price and discount made effective by the respective store. Validate Apple offer codes, including the redemption experience on supported iOS versions, and promotional prepaid base plans on Google Play before committing to the same coupon rules on both platforms. [Apple offer-code documentation](https://developer.apple.com/documentation/storekit/supporting-offer-codes-in-your-app) · [Google Play product catalogue guidance](https://support.google.com/googleplay/android-developer/answer/14590082?hl=en)

**Exit criteria** — Demonstrate sample video playback on both mobile platforms and the purchase flow in the Apple and Google test environments. Record the approved rules and any unresolved decisions alongside the requirements they affect. Confirm launch scope and acceptance criteria before requesting formal SRS approval.

## Phase 1 — Platform and accounts

- Establish development, staging, and production environments, deployment approvals, monitoring, configuration, and initial data models. Set up the Android, iOS, admin web, and backend projects.
- Build Firebase phone OTP sign-in and registration, profile editing and mobile-number verification, and a single active student session with unlimited device changes. Allow simultaneous sessions for staff.
- Build OTP-confirmed deletion and recovery, including the 30-day window, data purge, and the approved consent flow. Verify the effect on active subscriptions with provider sandbox billing in Phase 3.
- Implement staff roles and permissions, student suspension and blocking with reasons, and immutable audit records with restricted access. Connect subscription handling during suspension to Phase 3.
- Publish admin-managed FAQs and policies. Record the policy version accepted during student registration.

**Exit criteria** — On staging, a student can register, accept policies, switch devices, request deletion, and recover within the 30-day window using OTP and restoration confirmation. The old device's next protected API request fails after switching. A pending-deletion account has access to the recovery flow while ordinary student access is blocked. Verify continued subscription validity in Phase 3. Authorised staff can manage student accounts, and restricted staff cannot access or modify protected records.

## Phase 2 — Video and daily premieres

- Build the admin video library, metadata, categories, difficulty levels, and the resumable MP4 upload flow up to 8 GB. Show conversion progress and failures, allow retries, generate adaptive renditions up to the source resolution and 1080p, and delete successful uploads' source files after 30 days.
- Implement scheduling and bulk scheduling, replacement, cancellation, and fallback selection. Guard deletion of videos used by active or upcoming premieres and preserve historical metadata and analytics when deleting eligible videos.
- Build the paid player around the current IST day. Enforce the 24-hour loop, server-synchronised entry, approved pause and reconnect behaviour, landscape full-screen playback, midnight cutoff, and subscriber-only access. Validate approved download and capture controls per OS.
- Build the registered-student free library with search, category filters, newest-first ordering, publishing controls, seeking, and playback speed. Start each reopened free video from the beginning and exclude free views from attendance and progress.

**Exit criteria** — An admin can upload, process, schedule, replace, and cancel a test video. Android and iOS play the correct premiere and enforce the expected access and midnight behaviour. With a premiere playing on one device, sign in on another and verify that the old device stops playback and cannot resume it under the revoked session. Staging may use a test subscription until Phase 3 connects verified payments. Also verify a resumed upload, a failed conversion retry, a missing schedule, and an expired subscriber accessing free video.

## Phase 3 — Subscriptions and payments

- Provision the native monthly, quarterly, and yearly products and map them to the admin plan catalogue. Let the owner set and update prices from the web admin panel and see the requested price, effective price, and publication status for each store. Preserve purchased terms through price changes. Implement immediate first activation, manual renewal, early renewal, and plan changes according to the approved rules for each store.
- Verify transactions on the backend and maintain one record of each student's access across providers. Handle duplicate, delayed, and out-of-order events, purchase restoration, and reconciliation for transactions changed outside the app.
- Let the owner create, publish, and deactivate coupon campaigns in the web admin panel. Validate fixed or percentage discounts, eligibility, dates, and usage limits against each store's supported configurations. Show the effective checkout price and the publication status per store. Provide access to downloadable invoices through the approved store-specific flow and apply the approved tax and settlement rules for each store.
- Implement student refund requests, admin review, provider-specific processing and status, and full and partial refund effects on access. Apply the SRS's three-day request window and 5–7 working-day processing target where the approved provider flow supports them. Support audited manual subscription changes and validate suspension and deletion recovery with active subscriptions.
- Connect verified access to premiere playback and expose expiry information for Phase 4 reminders. Expired subscriptions retain the free library, profile, progress history, chat, and renewal, subject to account status and delivery of those features.

**Exit criteria** — In both stores' test environments, verify purchase, supported renewals, failed or pending payment, repeated provider events, restore where applicable, and refund. A verified purchase unlocks playback once. A successful full refund removes the refunded access while preserving any other valid subscription. Check amounts, invoices, supported coupon usage, and admin records against the store's test results.

Verify that the owner can publish a test price and a supported coupon from the admin panel without a new app build. Check that the native checkout reflects the effective store price, existing purchases retain their terms, unauthorised staff cannot make changes, and a pending or rejected store change is visible to the owner with the currently effective price retained.

## Phase 4 — Attendance, notifications, and maintenance

- Record a student's attendance once per eligible IST premiere day and track watch time separately. Build the current and longest streaks, monthly calendar, totals, attendance percentage, and 12 months of student history. Provide complete admin history subject to deletion policy.
- Apply the approved rules for renewals, cancelled sessions, replacements, and maintenance-affected days. Keep attendance system-generated.
- Deliver the 6:00 AM IST premiere reminder, the 6:00 PM IST reminder for eligible students who have yet to attend, and expiry reminders seven, three, and one day before expiry. Add immediate and scheduled admin announcements, targeting, and the in-app notification centre with read and unread controls.
- Add mandatory and optional app update prompts, full and feature-specific maintenance modes, and expected restoration messages. Grant exactly one day of subscription extension per completed 24-hour period of qualifying continuous downtime, preserve affected streaks under the approved rules, and send push and in-app notices with the revised expiry.

**Exit criteria** — Verify repeated opens, free viewing, midnight, expiry, renewal within and outside the grace window, cancellation, replacement, and qualifying outages. Job retries must avoid duplicate attendance, extensions, and notifications. Reconcile displayed attendance and watch time with the underlying events.

## Phase 5 — Chat and reporting

- Launch student-initiated Instructor Chat and Support Chat with separate staff permissions, timestamps, read receipts, unread counts, and student push notifications for replies. Support JPG, JPEG, PNG, and PDF attachments up to 5 MB, the 15-minute edit and delete window, and placeholders for deleted messages.
- Enforce three months of student-visible chat history and three years of admin-visible history, subject to account deletion. Provide authorised exports of individual conversations to PDF and CSV.
- Build admin analytics for registered students, subscription status, plans, revenue, refunds, coupons, attendance, and video engagement. Add custom date ranges and Excel, CSV, and PDF report downloads.

**Exit criteria** — Students can initiate both chat types and receive replies from the appropriate staff. Verify attachment validation, visibility and export permissions, expiry of the edit window, and history retention. Reconcile dashboard figures and exported reports against a known set of purchase, refund, attendance, and viewing events.

## Phase 6 — Release and handover

- Run end-to-end tests on Android 10 and iOS 15 or later across the agreed device matrix. Cover sign-in and session transfer, purchase and refund, video access, midnight rollover, attendance, reminders, chat, account deletion, and admin permissions.
- Load-test 500 concurrent video viewers against the SRS targets of two-second playback startup under stable connectivity and one-second standard API responses excluding third-party and streaming time. Measure against the agreed conditions and configure monitoring and email alerts for the 99% availability target.
- Verify automated daily backups and 180-day retention. Rehearse recovery against the 48-hour recovery time and 24-hour recovery point objectives, including restoration of data subject to deletion rules. Exercise automatic rollback for critical deployment failures and the manual rollback path.
- Prepare store submissions, reviewer access, store disclosures, and production operational handover. Complete the SRS, API documentation, database schema, architecture, deployment guide, admin manual, test cases, UAT checklist, security documentation, and disaster recovery procedures.
- Complete internal QA and client user acceptance testing. Resolve critical and major issues before launch. Defer minor issues only with client approval. Obtain written client acceptance and coordinate production rollout with store approval.

**Exit criteria** — The client signs off in writing, the production admin panel and approved mobile releases are available, and smoke tests confirm sign-in, scheduling, paid playback, and support. The in-house team has the operating documentation and owns technical maintenance under the agreed arrangement.

## MVP boundary and change control

The phases are internal delivery milestones for the existing MVP. Per the SRS, scope changes after formal approval move to the next development phase. Actual live broadcasting or interaction, screen sharing, upcoming premiere listings, a permanent paid archive, offline downloads, student-to-student or group chat, voice messages, a separate instructor app, a student web app, multilingual support, manual attendance edits, and external payment checkout are outside the launch scope. Assignment features require separate definition and approval.
