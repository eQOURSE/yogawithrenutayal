# Decision: owner-approved Phase 1 rules and SRS v1.3 approval

**Status:** Final.
**Date:** 9 December 2026.
**Source:** Owner approval (Renu Tayal, the client) in chat on 9 December 2026. The chat itself is kept by the project team outside git.
**Related:** [SRS v1.3](<../Yoga Classes App — Software Requirements Specification (SRS) (1).md>) · [Phase 0 record](phase-0.md) · [CR-001 admin email and password login](cr-001-admin-email-password-login.md) · [Paytm payments](payments-paytm.md)

## SRS approval

The owner approved SRS v1.3 in chat on 9 December 2026, together with the decisions below. This unblocks Phase 1 (accounts) implementation.

The Phase 0 exit evidence is still pending and is tracked in [phase-0.md](phase-0.md): sample playback on Android and iOS devices, and the purchase flow in the Paytm staging environment.

## Approved decisions

| Area | Decision | FRs |
| --- | --- | --- |
| Minor consent | There is no minimum registration age. If the age entered at registration is under 18, a mandatory parent or guardian consent checkbox is shown. The backend stores the consent text version, the acceptance timestamp and the account id with the policy acceptance records. | FR-006, FR-131 |
| Deletion and retention | SRS FR-011 as written. OTP-confirmed deletion puts the account into pending deletion for 30 days, during which it can be recovered with OTP and restoration confirmation. After 30 days, personal data (name, phone, email, profile), chat and progress and attendance data are purged and the Firebase user is deleted. Financial records (orders, payments, invoices, refunds, credit notes) and audit events are kept, referring to an anonymised account id instead of personal data. Subscription validity keeps running during the recovery window. | FR-007–011, FR-117–118 |
| Staff roles | Launch with a single Super Admin. The custom role system (FR-109) is still built in full, so more roles can be created later from the admin panel without code changes. The Super Admin is the owner (`isOwner = true`), so only that account can change plan prices and promo codes. | FR-109, FR-114, FR-039, FR-048–052 |
| Student session | No expiry. The session ends only on logout, on sign-in on another device (atomic replacement), or on suspension, blocking or deletion of the account. | FR-003, FR-004 |
| OTP freshness | Engineering security setting, approved. The Firebase `auth_time` must be within 5 minutes to exchange a token for a session and to perform sensitive actions. Student sensitive actions: account deletion, recovery and phone change. Staff sensitive actions: price and promo changes, refund decisions, role changes, adding or removing staff, and exports. | FR-001, FR-005, FR-007, FR-110 |
| Admin session | Sliding cookie session, renewed on activity, with an idle timeout of 7 days and an absolute maximum of 30 days, after which a fresh login is needed. Sensitive actions also need fresh authentication within 5 minutes. Multiple simultaneous sessions are allowed. This replaces the first answer ("always logged in") so that the `AGENTS.md` §5 rule for short-lived admin sessions holds. | FR-110, FR-111 |
| Suspension and subscription | Suspension doesn't change subscriptions automatically. The admin decides per case, using the FR-047 manual adjustments (grant, extend, shorten, revoke) with a mandatory reason and an audit entry. | FR-112, FR-113, FR-047 |
| Admin email and password login | Admin panel only: Firebase email and password sign-in in addition to mobile OTP. Students stay OTP-only. Included in Phase 1 (Task 9) by owner decision. Details: [CR-001](cr-001-admin-email-password-login.md). | FR-110 (changed) |
| Student registration date of birth | Owner approval in chat on 16 December 2026: registration collects date of birth, not a number; age is derived from it in IST using the injected Clock. | FR-002 |
| Student registration gender | Owner approval in chat on 16 December 2026: gender is one of `female`, `male` or `other`. | FR-002 |
| Premiere fallback | Owner approval in chat, 22 December 2026. When no premiere is scheduled for an IST day, play the next video from an admin-maintained fallback list, rotating in list order. Confirmed by the owner in chat, 24 December 2026: the fallback video is chosen once per IST day, the first time it is needed, and is the same for every student that day. | FR-023 |
| Changing today's premiere | Owner approval in chat, 24 December 2026. Admins may replace or cancel today's premiere, and may schedule one for today. Students who are watching have their playback paused, and the app then shows the free YouTube video catalogue for them to choose from. Paid library videos are never listed (FR-025). The playback behaviour is built in Tasks 23–25. | FR-097, FR-016–021, FR-026–033 |
| Premiere visibility | Owner approval in chat, 24 December 2026. Students without an active subscription do not see today's premiere title or details. | FR-015, FR-022 |
| No playable video | Owner approval in chat, 22 December 2026. If neither a scheduled premiere nor a playable fallback video exists, the API returns `PREMIERE_UNAVAILABLE` and the app shows a "today's session isn't available" message. | FR-023 |
| Device-transfer cutoff | Owner approval in chat, 22 December 2026. Target: immediate. The backend revokes the old device's playback authorisation at the moment of the new sign-in. The app stops playback as soon as it receives or detects revocation. Video already buffered on the old device may play until then, so the observed cutoff is measured in the Phase 0 device tests. | FR-003, FR-015, FR-021 |
| Free-video controls | Owner approval in chat, 22 December 2026. The YouTube player's seek, playback speed and quality controls meet FR-030 and FR-107. | FR-026–033, FR-107 |
| Adding a free video | Owner approval in chat, 25 December 2026. The admin pastes a YouTube link and either types the title and description, or fetches them from YouTube and edits them before saving. Fetching uses a YouTube Data API key; manual entry always works. | FR-028, FR-099 |
| Free-video categories | Owner approval in chat, 25 December 2026. Free videos use the same category list as paid videos. The two video collections stay separate. | FR-028, FR-033 |
| "Latest first" | Owner approval in chat, 25 December 2026. Order by when the admin added the video to the app. | FR-029 |
| Removing free videos | Owner approval in chat, 25 December 2026. Admins can unpublish, republish and permanently delete. Deletion is recorded in the audit log. | FR-027, FR-099 |
| Free-video search | Owner approval in chat, 25 December 2026. Search covers the title and the description. | FR-028 |
| YouTube video visibility | Owner approval in chat, 25 December 2026. Free videos must be public or unlisted on YouTube so they play in the app. The owner accepts that anyone with the link can watch them outside the app. | FR-026 |

## Risk note: parental consent

India's Digital Personal Data Protection Act 2023 requires verifiable parental consent before processing a child's personal data. A checkbox alone may not meet that standard. The client's compliance adviser should confirm this before launch. If a stronger method is needed, the consent step is isolated behind the backend's consent policy, so it can change without touching the rest of registration.

## Still open (later phases)

These decisions are not covered by this approval. They remain `TODO(Phase0)` stubs until decided:

- **Premiere:** fallback when nothing is scheduled, backgrounding, app restart, replacement and cancellation (FR-016–023).
- **Playback:** credential lifetime, refresh, revocation transport and the device-transfer cutoff tolerance (FR-003, FR-015, FR-021, FR-108).
- **Free videos:** whether the YouTube player meets the required controls and adaptive quality (FR-030, FR-107).
- **Billing details:** plan period length; GST inclusive or exclusive and the merchant's registered state; checkout channel per platform under store policy; promo reservation expiry and payment after it; a missing webhook; the basis of the three-day refund window (FR-034–060).
- **Attendance and downtime:** failed playback opens, watch time, the seven-day streak window, partial days, and which outages qualify for extensions (FR-061–070, FR-135–136).
- **Notifications and reports:** notification target groups (FR-088) and report metric definitions (FR-119–127).
- **Production:** topology, scaling, the 500-viewer test profile, latency percentiles, the uptime window and operating cost (SRS §§5–6).
