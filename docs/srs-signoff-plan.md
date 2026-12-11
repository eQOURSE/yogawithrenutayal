# Yoga With Renu Tayal SRS planning and sign-off

**Scope** — SRS v1.3, FR-001–136 and Sections 1–12.

**Status** — Planning first. Feature implementation is on hold until the requirements baseline is complete and formally approved. The 7 December 2026 approval covers the Phase 0 architecture and validation plan. Formal approval of the full SRS remains pending. [SRS v1.3](<Yoga Classes App — Software Requirements Specification (SRS) (1).md>) · [Phase 0 decision record](decisions/phase-0.md)

## Review order

1. **Agree what is in the MVP.** Review the product overview, student and admin flows, and exclusions in SRS §§1–3 and §10. Confirm what students, instructors, support staff, the owner and other admins can do. Review the mock screens against the requirements and record any requested scope changes for approval.
2. **Resolve product and compliance decisions.** Close the decision items below with the appropriate owner. Write the approved rule and acceptance examples against the affected FRs. Use existing Phase 0 findings and record any remaining sandbox or device validation required for sign-off.
3. **Complete the engineering plan.** Define API and data boundaries, lifecycle states, environment and hosting decisions, security controls, and test evidence for each phase. Use the approved hybrid architecture as the starting point and record the production choices that depend on measurements. [Backend architecture](../backend/docs/backend-architecture.md)
4. **Reconcile and approve a versioned baseline.** Bring the SRS, implementation plan, decision records, architecture diagram and engineering rules into agreement through scoped documentation changes. Obtain written client approval of that version. Plan implementation tasks from the approved requirements and acceptance scenarios.

## Functional requirements and acceptance plan

Each row owns a continuous range in the SRS. Keep the exact FR ID on its test or review case, including checks for exclusions. Phase numbers follow the current delivery plan. [Delivery phases](spec.md)

| SRS area | Requirements | Phase | Evidence to plan for acceptance |
| --- | --- | --- | --- |
| Student accounts and authentication | FR-001–011 | 1 | OTP and registration, profile edits and verified phone changes, current-session enforcement on two devices, consent, and OTP-confirmed deletion and recovery across the 30-day boundary. Verify subscription time continues during recovery and authorised retention survives purge. |
| Daily premiere | FR-012–025 | 2 | A pre-recorded class loops for the current IST day. Verify subscriber access, server-synchronised join and re-open, permitted pause and reconnect, playback revocation on the old device, midnight cutoff, and approved fallback. Check paid player controls and MVP exclusions. |
| Free video catalogue | FR-026–033 | 2 | Registered users, including eligible expired subscribers, see only published free items. Verify search, categories, newest-first order, permitted playback controls, reopening from zero, and no attendance or watch-time credit. |
| Subscriptions, payments and renewals | FR-034–047 | 3 | Verify each plan, owner pricing changes, exact order amount, provider-confirmed first activation, early and changed-plan renewal, idempotency, settlement and invoice records, expired-user access and audited manual adjustments. Use the approved checkout matrix. |
| Promo codes | FR-048–052 | 3 | Verify discount types and thresholds, IST campaign dates, student and plan eligibility, concurrency at redemption caps, reservation expiry and reconciliation, and analytics from verified payments. |
| Refunds | FR-053–060 | 3 | Verify eligibility window, request and admin decision, provider and student status, credit notes, refund settlement target, and access changes for confirmed full and approved partial refunds. Preserve independent active subscription periods. |
| Attendance and streaks | FR-061–070 | 4 | Verify one eligible entry per student and day, watch time, grace-window outcomes, attendance denominators, exceptions for cancellation and qualifying downtime, replacement, history access and retries. |
| Instructor and support chat | FR-071–084 | 5 | Verify who can open or respond to a conversation, attachment type and size, timestamps and read state, the 15-minute edit and delete boundary, history visibility, authorised exports and excluded chat types. |
| Reminders and notifications | FR-085–092 | 4 | Verify 6 AM and 6 PM IST rules, 7/3/1-day expiry reminders, announcement targeting, scheduling, in-app read state and extension notifications. Verify failed job retries create no duplicate notifications. |
| Admin video and scheduling | FR-093–108 | 2 | Verify media metadata, categories, publication and reuse, bulk scheduling, replace and cancel, resumable MP4 upload and failure retry, adaptive renditions, source cleanup, guarded deletion and approved capture controls. Test direct upload and delivery using the selected infrastructure. |
| Staff access and audit | FR-109–118 | 1 | Verify staff OTP, concurrent staff sessions, role permissions and denied actions, suspension and blocking, the scope of subscription adjustments, and audit access and immutability. |
| Dashboards and exports | FR-119–127 | 5 | Verify counts, financials, attendance, promo and engagement analytics against known records. Compare UI totals and exports across date ranges and permission levels. |
| Help and policies | FR-128–131 | 1 | Verify FAQ organisation and admin publishing, access to legal documents, policy version acceptance and the evidence stored at registration. |
| Maintenance and app controls | FR-132–136 | 4 | Verify optional and required updates, full and feature-specific maintenance, restoration messages, exactly one extension per qualifying completed 24-hour interval, and affected attendance and streaks. |

## Decisions to close before the SRS baseline

| Area | What needs an explicit decision or reconciliation | Decision owner |
| --- | --- | --- |
| Checkout by platform and GST (FR-034–060) | Confirm which checkout path is permitted on Android and on iOS, including any mandatory native flow. Decide what happens to an eligible user on a platform without in-app checkout. Confirm merchant settlement, GST classification, taxable amount, invoice and credit-note treatment with finance. Reconcile Paytm in SRS v1.3 with the native billing guidance in the implementation plan and engineering rules. | Product owner, finance/compliance, development |
| Payment and promo edge cases (FR-039–060) | Agree success verification, the effect of late or missing webhooks, attempts confirmed after reservation expiry, price changes during checkout, and refund interactions with promo consumption and renewal. Confirm the payment and refund scenarios for the provider test environment. | Product owner, finance, development |
| OTP, consent and session state (FR-001–011, FR-109–113, FR-128–131) | Approve age and parental consent handling, the evidence captured at registration, account-state access rules, and OTP resend and abuse controls. Verify student session transfer revokes the old device's playback access and preserves concurrent staff access. | Product owner, compliance, development |
| Deletion and retention (FR-007–011, FR-069–070, FR-081–083, FR-115–118) | Agree the recovery boundary and what is deleted or retained in active storage, attachments, exports, backups, audit logs and financial records. Decide how a restoration handles accounts already purged. | Compliance, product owner, development |
| Premiere time and interruptions (FR-003, FR-012–025, FR-093–108) | Agree when an open differs from resuming, how restarts and background playback affect state, how fallback and in-progress replacement work, and what to show if no playable video exists. Define acceptable synchronisation and visible stop tolerances. Validate buffered, interrupted and two-device conditions. | Product owner, development, QA |
| Media protection and free videos (FR-026–033, FR-100–108) | Confirm platform capture controls and the expected player behaviour. Reconcile YouTube delivery with registered-student catalogue access and required free-player controls on both platforms. Record the representative source formats and ingest limits for test coverage. | Product owner, development, QA |
| Attendance, reminders and downtime (FR-061–070, FR-085–092, FR-132–136) | Agree what counts when playback fails, how watch time is credited, which days count in the seven-day renewal grace period and monthly denominator, which outages qualify, and how downtime interacts with reminders and entitlement extension. | Product owner, development, QA |
| Staff rules, reporting and policy access (FR-071–084, FR-109–131) | Confirm the staff permission matrix, scope of export access, metric definitions for net revenue, refunds and attendance, and rules for displaying or accepting updated policies. | Product owner, operations, finance, development |
| Infrastructure and budget (SRS §§5–6) | Align the architecture diagram and SRS component table with the approved AWS Mumbai and Firebase plan. Confirm Atlas placement, admin stack, environment ownership, autoscaling topology and estimates. Demonstrate that the anticipated OTP usage fits the ₹1,000/month Google Cloud target or agree a revised plan. | Development, product owner |
| Performance and release acceptance (SRS §§5, 8–9, 11–12) | Agree device and network profiles, API and startup percentiles, availability measurement and launch approvals. Keep 500 concurrent viewers as the acceptance load. Use 300 for sizing and 450 for the proposed stress test. Confirm the UAT owners and evidence required for written release acceptance. | Development, QA, client |

## Non-functional and cross-platform checks

| Requirement | Acceptance evidence to define |
| --- | --- |
| Performance and availability | Verify standard API responses within 1 second over the agreed measurement scope, excluding streaming and third-party latency. Verify playback first frame within 2 seconds on stable connectivity, and measure synchronisation accuracy separately. Record 99% availability against an agreed observation window. |
| Capacity and device coverage | Test 500 concurrent video viewers with the agreed premiere-start burst and steady-state load. Demonstrate demand-based scaling. Use Android 10+ and iOS 15+ devices and verify the video quality ceiling of 1080p. |
| Monitoring, environments and deployment | Review isolated dev, staging and production environments, email alerts, deployment approval and failure rollback. Record what staff see and who handles incidents. |
| Backup and recovery | Verify automated daily backups, 180-day retention, 24-hour recovery point and 48-hour recovery time with a timed staging restore. Include previously deleted accounts in the restore scenario. |
| Security and privacy | Review identity and role checks, signed private media and downloads, payment verification, upload validation, redacted logs, audit access and purge rules. Plan test-first coverage and security review against the engineering requirements. [Engineering rules](../AGENTS.md#5-security-rules-non-negotiable) |
| Client and release evidence | Collect client-owned legal and policy documents, account and test access, internal QA evidence and UAT sign-off. Plan SRS, API, schema, architecture, deployment, admin, security and disaster recovery documentation before handover. |

## Implementation entry gate

- [ ] All FR-001–136 and Sections 1–12 reviewed with the relevant owners. Requirements, MVP exclusions and unresolved design questions have explicit dispositions.
- [ ] Blocking decisions recorded against affected FRs and formally approved. Record the approved disposition of any deferred scope change. _9 December 2026: Phase 1 decisions and CR-001 recorded and approved by the owner ([decisions](decisions/phase-0-client-decisions.md)). Later-phase decisions remain open._
- [ ] SRS, architecture diagram and components, phased plan and engineering rules agree on infrastructure, platform billing and acceptance criteria.
- [ ] Acceptance scenarios, evidence, ownership and phase dependencies are documented. Phase 1 identity and permissions precede protected Phase 2 playback.
- [x] The client gives written approval of the final SRS version and the team confirms implementation may begin. Written release UAT is a later milestone. _9 December 2026: SRS v1.3 approved by the owner in chat ([decisions](decisions/phase-0-client-decisions.md))._

The existing Phase 2 HLS commits are parked on `feature/FR-102-hls-packaging`. Review them against the approved requirements when Phase 2 begins.
