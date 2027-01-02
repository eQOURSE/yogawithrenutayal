# Phase 0 validation and decision record

**Started** — 3 December 2026

**Status** — Phase 0 plans approved on 7 December 2026. The owner approved SRS v1.3 and the Phase 1 decisions in chat on 9 December 2026 ([approved decisions](phase-0-client-decisions.md)). The local video check passed. The Phase 0 exit evidence is still pending: device playback on Android and iOS, and payment evidence in the Paytm staging environment. Operating estimates are also pending.

**Scope** — [Phase 0 implementation plan](../spec.md#phase-0--validation-and-planning), [SRS v1.3](<../Yoga Classes App — Software Requirements Specification (SRS) (1).md>) and the [backend architecture plan](../../backend/docs/backend-architecture.md).

**Implementation status** — Phase 1 is unblocked by the owner's SRS v1.3 approval and the recorded Phase 1 decisions. Later phases remain gated by their applicable decisions and evidence. [SRS planning and sign-off](../srs-signoff-plan.md)

## Confirmed decisions

| Requirement | Decision |
| --- | --- |
| FR-003, FR-015 | A successful sign-in on a new device immediately revokes the old session's playback authorization. A connected old device stops the premiere when it receives or detects revocation. Measure the cutoff with buffering and interrupted connectivity. |
| FR-034–060 | Final: Paytm Payment Gateway with the client's Paytm Business account (see [payments-paytm.md](payments-paytm.md)). |
| FR-001–011, FR-109–118, FR-131 | Owner-approved Phase 1 rules (minor consent checkbox, FR-011 retention, single Super Admin as owner, session lifetimes, 5-minute OTP freshness, suspension handling) and admin email and password login. See [phase-0-client-decisions.md](phase-0-client-decisions.md) and [CR-001](cr-001-admin-email-password-login.md). |
| FR-003, FR-012–033, FR-093–108 and SRS §§5–6 | Proceed with the hybrid architecture plan. Use NestJS and TypeScript for the shared backend and an 8 GB Lightsail pilot in Mumbai. Task 7 subsequently approved [MongoDB on private EC2](mongodb-on-ec2.md) in place of the Atlas M10 candidate. Validate recorded premieres with standard HLS, FFmpeg on an on-demand EC2 worker and private S3 delivery through CloudFront. Firebase covers phone OTP and push notifications, with a Google Cloud spend target below ₹1,000 per month. |
| SRS §5 | Use 300 viewers for pilot sizing and 450 for the proposed stress test. Use 500 concurrent viewers for formal acceptance. Collect API, playback and availability evidence before committing to the production sizing and topology. |

The Phase 0 plan approval covers architecture direction and validation. Final deployment sizing, payout and tax treatment, platform checkout eligibility, playback tolerances and formal client acceptance require their own evidence and sign-off.

## Validation completed and prior research

| Check | Result | Remaining verification |
| --- | --- | --- |
| Local adaptive video packaging (FR-102, FR-107) | FFmpeg generated an eight-second synthetic HLS sample. FFprobe found 640 × 360 and 1280 × 720 renditions in the master playlist, and both decoded successfully from that playlist. | Test a representative class clip through the proposed cloud pipeline and measure playback on Android and iOS. |
| Prior Google Cloud video research (FR-015, FR-021, FR-093, FR-102, FR-107–108) | The documented Google Media CDN dual-token flow issues a playback token that can outlive the original app session. [Media CDN token behaviour](https://docs.cloud.google.com/media-cdn/docs/prevent-unauthorized-distribution-overview) | Test the approved CloudFront design for visible playback cutoff under normal and interrupted connectivity, and measure startup time. |
| Prior SRS v1.2 native billing research (FR-034–041, FR-048–052) | The original review considered Apple non-renewing products and Google Play prepaid plans and identified an iOS 15 offer-code compatibility question. [Apple purchase types](https://developer.apple.com/help/app-store-connect/reference/in-app-purchases-and-subscriptions/in-app-purchase-types/) · [Apple offer code support](https://developer.apple.com/documentation/storekit/supporting-offer-codes-in-your-app) · [Google Play catalogue guidance](https://support.google.com/googleplay/android-developer/answer/14590082?hl=en) | Validate the checkout flows permitted for the SRS v1.3 payment design and document any native billing steps the applicable store policy requires. |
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

### Payments and store policy (FR-034–060)

Use Paytm's test environment to validate server-calculated checkout amounts, manual renewal, verification of payment events, repeated and delayed events, promo reservations, refunds, invoices and credit notes. Capture the student experience and backend records. Confirm the permitted iOS and Android checkout flows and validate any mandatory native billing steps in the applicable store test environment. Confirm GST, invoicing and settlement treatment with the client finance representative. Align the implementation plan and engineering rules with the agreed launch flow before implementing payments.

## Open decisions and inputs

| Area | Decision needed | Decision owner |
| --- | --- | --- |
| Launch age and consent (FR-006) | **Decided 9 December 2026:** no minimum age, mandatory parent or guardian consent checkbox under 18. See [phase-0-client-decisions.md](phase-0-client-decisions.md). Compliance should confirm the checkbox meets DPDP verifiable-consent requirements. | Product owner and compliance reviewer |
| Deletion and retention (FR-007–011, FR-117–118) | **Decided 9 December 2026:** FR-011 as written; financial records and audit events are kept with an anonymised account id. See [phase-0-client-decisions.md](phase-0-client-decisions.md). | Compliance reviewer and development team |
| Premiere exceptions (FR-016–023) | **Partially decided 22 December 2026:** fallback and no playable video. See [phase-0-client-decisions.md](phase-0-client-decisions.md). **Decided 24 December 2026:** changing today's premiere pauses playback and the app shows the free YouTube catalogue. Backgrounding and app restart remain open. | Product owner and development team |
| Attendance and downtime (FR-061–070, FR-135–136) | Clarify failed playback opens, the seven-day streak window, partial days, the watch-time rule, and which outages excuse attendance or extend access. | Product owner and development team |
| Playback authorisation (FR-003, FR-015, FR-021, FR-108) | **Partially decided 22 December 2026:** immediate device-transfer cutoff target. See [phase-0-client-decisions.md](phase-0-client-decisions.md). Credential lifetime and refresh remain open, and platform capture controls still require device tests. | Development team |
| Billing eligibility and tax (FR-034–060) | Confirm checkout by platform, applicable GST classification, and behaviour when a webhook is missing or payment arrives after promo reservation expiry. | Product owner, finance and development team |
| Production topology and performance (SRS §§5–6) | Confirm the admin framework, Atlas placement, production scaling and failover, the 500-viewer test profile, latency percentiles, uptime window and operating cost. Validate OTP usage against the GCP target. | Development team |

Phase 0 exit requires playback evidence on both platforms, payment test evidence for the agreed checkout channels, and agreed acceptance criteria. Record the remaining decisions before requesting formal SRS approval.
