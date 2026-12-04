# Phase 0 validation and decision record

**Started** — 3 December 2026  
**Status** — In progress. The local video check passed. Mobile playback, native store transactions, and client sign-off are pending.  
**Scope** — [Phase 0 implementation plan](../spec.md#phase-0--validation-and-planning) and [SRS v1.2](<../Yoga Classes App — Software Requirements Specification (SRS) (1).md>)

## Confirmed decisions

| Requirement | Decision |
| --- | --- |
| FR-003, FR-015 | A successful sign-in on a new device immediately revokes the old session's playback authorization. A connected old device stops the premiere when it receives or detects revocation. Measure the cutoff with buffering and interrupted connectivity. |
| FR-034–041 | Launch uses Apple In-App Purchase on iOS and Google Play Billing on Android. Monthly, quarterly, and yearly plans renew manually. Cashfree is deferred to a later release. |
| FR-039–040, FR-048–052 | The owner sets plan prices and manages coupons from the web admin panel without releasing a new app build. The respective store controls the effective checkout price. The admin panel shows publication status per store. |

## Validation completed

| Check | Result | Remaining verification |
| --- | --- | --- |
| Local adaptive video packaging (FR-102, FR-107) | FFmpeg generated an eight-second synthetic HLS sample. FFprobe found 640 × 360 and 1280 × 720 renditions in the master playlist, and both decoded successfully from that playlist. | Test a representative class clip through the proposed cloud pipeline and measure playback on Android and iOS. |
| Proposed cloud video services (FR-015, FR-021, FR-093, FR-102, FR-107–108) | Google Cloud documents HLS packaging and signed delivery. The documented dual-token flow issues a playback token that can outlive the original app session, so it cannot by itself prove compliance with device transfer and midnight cutoff. [Transcoder API overview](https://docs.cloud.google.com/transcoder/docs/concepts/overview) · [Media CDN token behaviour](https://docs.cloud.google.com/media-cdn/docs/prevent-unauthorized-distribution-overview) | Compare how candidate delivery configurations stop already-playing sessions under normal and interrupted connectivity. Record how they affect startup latency. |
| Native products and promotions (FR-034–041, FR-048–052) | Apple documents non-renewing purchases and offer codes. In-app offer-code redemption for non-renewing subscriptions requires iOS 16.3 or later, while the SRS supports iOS 15. Google documents prepaid products and promotional pricing through separate prepaid base plans. [Apple purchase types](https://developer.apple.com/help/app-store-connect/reference/in-app-purchases-and-subscriptions/in-app-purchase-types/) · [Apple offer code support](https://developer.apple.com/documentation/storekit/supporting-offer-codes-in-your-app) · [Google Play catalogue guidance](https://support.google.com/googleplay/android-developer/answer/14590082?hl=en) | Verify the store product setup, admin price publication, coupon redemption and limits on each platform, and the iOS 15 customer experience. |
| Local tooling | Flutter, Dart, ADB, and FFmpeg are available on this Windows machine. No local Android virtual device definition was found. Xcode and the Google Cloud CLI were unavailable on PATH. | Confirm Android and iOS test devices, a Mac build environment, and the team's development project and store account access. |

## Prototype checks to run

### Playback (FR-003, FR-012–025, FR-100–108)

Use a short representative clip on Android and iOS. Exercise the app's proposed streaming path and collect a recording, device and OS details, network conditions, time to first frame, and time to stop after device transfer.

| Scenario | Expected behaviour |
| --- | --- |
| Open at 00:02:15 IST with a one-minute test clip | Start about 15 seconds into the current loop, using server time. The test tolerance remains to be agreed. |
| Pause and resume in the same established session | Resume at the paused position. |
| Lose Internet and reconnect in the same session before midnight | Resume from the last playback position if access and the premiere remain valid. |
| Keep the premiere open across midnight IST | Stop the old premiere. The next day's premiere becomes available. |
| Sign in on a second device while the old device is playing | Revoke the old session's playback authorization immediately. Measure when the old player's visible playback stops, including when it is buffered or briefly offline. Verify that the revoked session cannot resume. |

### Store billing (FR-034–060)

Use an Apple Sandbox account and a Google Play license tester. Check the available duration and price of each product, a verified first purchase, early renewal and changing the plan duration, restoration, one price publication and promotion from an admin test flow, a refund, and a repeated or delayed provider event. Capture what the student sees and what the backend records for each test. Confirm invoice, GST, and payout responsibilities with the client finance representative. A Google Play test purchase does not calculate tax. [Apple sandbox](https://developer.apple.com/help/app-store-connect/test-in-app-purchases/overview-of-testing-in-sandbox) · [Google Play license testing](https://developer.android.com/google/play/billing/test)

## Open decisions and inputs

| Area | Decision needed | Decision owner |
| --- | --- | --- |
| Launch age and consent (FR-006) | Confirm whether to follow the SRS's no-minimum-age rule with a validated parental consent flow, or approve an adults-only launch as a change to FR-006. | Product owner and compliance reviewer |
| Deletion and retention (FR-007–011, FR-117–118) | Agree on deletion entry points, consent and recovery checks, retained records, and how backups and exports handle completed deletions. | Compliance reviewer and development team |
| Premiere exceptions (FR-016–023) | Classify backgrounding, app restart, replacement, cancellation, and fallback behaviour when a playable video is unavailable. | Product owner and development team |
| Attendance and downtime (FR-061–070, FR-135–136) | Clarify failed playback opens, the seven-day streak window, partial days, the watch-time rule, and which outages excuse attendance or extend access. | Product owner and development team |
| Infrastructure and performance (SRS §§5–6) | Confirm the mobile, backend and admin frameworks, database, delivery architecture, environments, 500-viewer test profile, latency percentiles, uptime window, and operating cost estimate. | Development team |

Phase 0 exit requires evidence of playback on both platforms and a purchase in both store test environments, along with agreed acceptance criteria and the decisions needed for formal SRS approval.
