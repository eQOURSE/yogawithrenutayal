# Yoga With Renu Tayal backend architecture

**Status** — Phase 0 plan approved on 7 December 2026. Validation and release decisions are tracked in the [Phase 0 decision record](../../docs/decisions/phase-0.md).

**Scope** — Shared API, background jobs, and recorded-video delivery for the student app and admin panel.

The approved plan uses one NestJS application in TypeScript, with a separate process for background jobs and an on-demand EC2 worker for video encoding. The application and paid-video workloads run on AWS Mumbai. Firebase provides phone authentication and push notifications, with a Google Cloud spend target below ₹1,000 per month. The [SRS v1.3](<../../docs/Yoga Classes App — Software Requirements Specification (SRS) (1).md>) defines product behaviour. The [implementation plan](../../docs/spec.md) defines delivery phases. The [hybrid infrastructure proposal](https://docs.google.com/document/d/1ygOIBuDjnKiO_Sr9AsSyP_6TdNADAhHgOJ3szCayZdg/edit?tab=t.466r1hnmoiby) is the infrastructure input. Production sizing and service settings depend on the Phase 0 validation results.

## System layout

```mermaid
flowchart LR
    Student["Flutter student app"]
    Admin["Admin web panel"]
    Firebase["Firebase phone OTP and push"]
    Paytm["Paytm Gateway"]
    YouTube["YouTube"]
    subgraph AWS["AWS Mumbai workloads"]
        API["NestJS REST API"]
        Jobs["Background job process"]
        Encoder["On-demand EC2 with FFmpeg"]
        S3["Private S3 storage"]
    end
    Atlas[("MongoDB Atlas M10 · proposed")]
    CDN["CloudFront CDN"]
    Student --> API
    Admin --> API
    Student -->|Phone OTP| Firebase
    Admin -->|Phone OTP| Firebase
    API -->|Verify identity| Firebase
    API --> Atlas
    Jobs -->|Lease jobs and persist results| Atlas
    Jobs -->|Push notifications| Firebase
    API -->|Create checkout and refund requests| Paytm
    Paytm -->|Payment and refund events| API
    Admin -->|Authorised multipart upload| S3
    Jobs -->|Start encoding job| Encoder
    Encoder <-->|Read MP4 and write HLS| S3
    CDN -->|Fetch published video objects| S3
    CDN -->|Deliver paid HLS| Student
    YouTube -->|Deliver free videos| Student
```

The API and job process share a codebase and keep durable state in Atlas and S3. The API returns catalogue data, schedules, and playback authorisation. CloudFront serves the video playlists and chunks. Keeping the API stateless lets the same application run on the pilot instance or behind a production load balancer. [NestJS modules](https://docs.nestjs.com/modules) · [CloudFront origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)

## Backend boundaries and data

Use versioned REST endpoints and an OpenAPI contract shared by the Flutter and admin clients. Define separate authorisation policies for student, staff, and provider requests. The entities below are the proposed data model. Collection names, endpoint paths, and response schemas belong in the API and database design for each phase.

| Module                                                            | Responsibilities                                                                                                        | Main records and consistency rules                                                                                                                                                                 |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts, roles and policies (FR-001–011, FR-109–118, FR-128–131) | Firebase sign-in, profiles, policy acceptance, staff permissions, suspensions, and OTP-confirmed deletion and recovery. | Account keyed by Firebase UID, role and permission records, student session, staff sessions, policy acceptance and audit events. Atomically replace the single student session on device transfer. |
| Video and premiere (FR-012–033, FR-093–108)                       | Admin upload, conversion and scheduling, current premiere authorisation, and a separate free catalogue.                 | Media assets, upload state, processing attempts, premiere schedules and playback sessions. Keep one effective premiere per IST day and retain historical references when media is removed.         |
| Payments and subscriptions (FR-034–060)                           | Plan catalogue, owner-managed promos, checkout, verified payments, subscription periods, invoices and refunds.          | Orders capture the checkout terms and amounts. Uniquely identify provider payments, confirmed refund actions and invoice numbers. Update related payment, promo and access records atomically.     |
| Attendance and operations (FR-061–070, FR-085–092, FR-132–136)    | Attendance, watch time, streaks, reminders, maintenance, outages and extensions.                                        | Unique attendance record per student and effective IST practice day. Track watch time separately. Assign each scheduled reminder and qualifying extension a stable deduplication key.              |
| Chat and reports (FR-071–084, FR-119–127)                         | Student-initiated instructor and support conversations, attachments, authorised reporting and exports.                  | Separate conversation permissions, message and read state, attachment metadata, and export jobs. Generate reports from verified payment, refund, attendance and viewing records.                   |

Persist jobs and their deduplication keys before processing. Workers claim jobs with an expiring lease, retry recoverable failures, and record a terminal outcome. External effects such as sending reminders or issuing refunds require separate deduplication or reconciliation because job handlers can be retried. Use MongoDB transactions for changes that must commit together. [MongoDB transaction behaviour](https://www.mongodb.com/docs/manual/core/transactions/)

## Login and playback authorisation

1. Firebase completes phone OTP. The API verifies the Firebase ID token and issues an application session after a successful sign-in. Phase 0 must validate fresh OTP proof and protection against replaying a session exchange. Token refresh and retried sign-in requests must preserve the active session rules.
2. Every protected student request checks the verified Firebase identity, the current application session, and the account state. A new-device sign-in replaces the previous session atomically and prevents it from renewing playback. Staff use independent sessions with server-enforced roles, secure cookies and CSRF protection.
3. When a student opens the premiere, the API checks active subscription and session eligibility, then returns the current premiere, server time, start offset, and expiry. Use an injectable clock and the `Asia/Kolkata` timezone. The start offset for a new open is elapsed time since midnight IST modulo video duration. A permitted pause, resume, or reconnect within the same playback session uses the last position instead, subject to valid access and the current premiere window.
4. Issue short-lived CloudFront credentials scoped to the permitted media path. Limit expiry to the earliest of the approved playback authorisation interval, subscription expiry, and IST day cutoff. Validate signed-cookie handling in the Android and iOS players. Give the player the server-issued cutoff so it can stop buffered playback at midnight.
5. On device transfer, revoke playback authorisation immediately in backend state and notify the old player when connected. The player stops when it receives or detects revocation. CloudFront evaluates credential expiry when a request arrives, and the player can already have video buffered. Measure the actual time to stop on Android and iOS under connected, buffered, and interrupted conditions. Phase 0 will agree the transport, credential lifetime, refresh interval and acceptable cutoff. [CloudFront signed-cookie behaviour](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-cookies.html) · [Phase 0 device-transfer scenarios](../../docs/decisions/phase-0.md#playback-fr-003-fr-012025-fr-100108)

## Video upload and delivery

The paid premiere uses **standard HLS for a pre-recorded video with a server-synchronised start position**. HLS splits video into small files and lets players switch quality with network conditions. The design measures tap-to-first-frame and server-position accuracy separately. [Apple HLS overview](https://developer.apple.com/documentation/http-live-streaming) · [Fora Soft streaming architecture guide](https://www.forasoft.com/blog/article/custom-video-streaming-app-guide)

1. An authorised admin creates an upload for an MP4 of up to 8 GB. The API records multipart upload state and grants short-lived S3 part-upload URLs for the designated object. The client uploads directly and resumes using the recorded upload ID. Verify the completed size and file contents before conversion. Expire abandoned uploads through an S3 lifecycle rule. [S3 multipart upload cleanup](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html)
2. A leased job starts a separate FFmpeg worker. Build 360p, 480p, 720p and 1080p renditions up to source resolution, with H.264 and AAC as the initial compatibility profile to validate. Keep source and output in S3 so a replacement worker can retry. Publish one versioned output only after all required manifests and chunks pass validation. Store progress and results, and terminate the worker after the job.
3. Serve published paid HLS through CloudFront with origin access control and viewer authorisation. Keep uploads, job outputs that are still being processed, chat attachments, invoices and exports outside the published media path. Delete source MP4s 30 days after successful conversion and enforce the SRS restrictions on deleting media linked to scheduled or active premieres. [CloudFront origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)
4. Store free YouTube video identifiers and publication state in the separate catalogue. The API grants catalogue access to registered students, including expired subscribers whose account state permits access. Free playback contributes no attendance or watch-time credit.

## Checkout and refunds

**SRS v1.3 design input** — The backend calculates the final amount after applying an eligible owner-managed promo and records the terms before creating a Paytm order. Apply the approved GST treatment to the order snapshot. Represent INR amounts in integer paise. Reserve a promo redemption while an order is pending and finalise it in the same transaction that records the verified successful payment and subscription entitlement.

Verify the checksum and order, merchant and amount against the stored order before accepting `TXN_SUCCESS`. The first confirmed payment activates access once. Early renewal adds a new period after the existing expiry. Record invoice generation as a durable job after payment confirmation. Reconcile missing, delayed and out-of-order events against the provider and keep unresolved payment state visible to staff. Agree how to handle a missing webhook or a payment confirmed after its promo reservation has expired.

Record the authorised refund decision and reason before issuing the provider request. When the provider confirms a full refund, commit its status and revoke the refunded subscription period together. Preserve any independent active period. Queue the GST credit note on completion. Exceptional partial refunds require the authorised, audited access decision in FR-059–060. Platform billing eligibility, GST classification and checkout channels remain Phase 0 decisions. Align the phase plan and engineering rules with the agreed checkout flow before payment implementation.

## Deployment, data protection and recovery

| Area                        | Proposed approach                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development and staging     | Separate environment configuration, Firebase projects, databases, buckets, signing keys and provider test credentials. Prove the full upload-to-playback path and payment reconciliation in staging.                                                                                                                                                                                                                                                                            |
| Pilot and production        | Pilot with the proposed 8 GB Lightsail instance in Mumbai. For production, price an EC2 Auto Scaling group across Availability Zones behind a load balancer to meet the SRS demand-scaling requirement. Size instances from API burst and steady-state measurements. A single Lightsail instance is a fixed-capacity pilot and a single point of failure. [Amazon EC2 Auto Scaling](https://docs.aws.amazon.com/autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html) |
| Secrets and data access     | Use managed secrets storage, encryption in transit and at rest, narrowly scoped credentials, and a restricted Atlas network path. Keep phone numbers, payment payloads, playback credentials, and chat content out of logs. Grant private downloads through short-lived URLs after an access check.                                                                                                                                                                             |
| Data retention and recovery | Keep the 30-day account recovery flow separate from ordinary access. Purge applicable data under the approved retention rules. Target daily backups with 180-day retention, a 24-hour recovery point and a 48-hour recovery time. Test backup restoration in staging, including handling of completed deletions.                                                                                                                                                                |
| Monitoring and deploys      | Track API availability, latency and errors, job backlog, payment reconciliation exceptions, and playback startup, buffering and failures. Use email for technical alerts. Follow dev → staging → production promotion and verify automated and manual rollback.                                                                                                                                                                                                                 |

## Capacity and cost assumptions

- **Load profiles** — Use 300 concurrent viewers for initial sizing and 450 for the proposed stress test. The SRS requires acceptance at **500 concurrent viewers**, standard API responses within **1 second** excluding third-party and streaming time, playback startup within **2 seconds** on stable connectivity, and **99% availability**. Agree the network profile, percentile and uptime window in Phase 0. [SRS v1.3](<../../docs/Yoga Classes App — Software Requirements Specification (SRS) (1).md>)
- **Video delivery example** — At 300 viewers, 45 minutes per day for 30 days and an average delivered bitrate of 1.5 Mbps, projected video transfer is about **4.56 TB per month** before overhead. With six-second segments, the same model generates about **4.05 million video-segment requests** before audio, playlists, retries and replays. Model those separately against CloudFront Pro's published allowances. Benchmark encoding time, retry cost and peak API load using representative class files. [CloudFront plan allowances](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html) · [Infrastructure costing assumptions](https://docs.google.com/document/d/1ygOIBuDjnKiO_Sr9AsSyP_6TdNADAhHgOJ3szCayZdg/edit?tab=t.foi57fcwyrs5)
- **Google Cloud target** — Keep Google Cloud focused on Firebase. FCM is a no-cost service. Track OTP sends, including resends, and use budget alerts with headroom. At the listed India rate of $0.07 per billable SMS and ten free SMS per day, 900 SMS evenly spread across 30 days would cost about **₹3,990 before GST** at the proposal's ₹95/USD rate. Validate actual SMS volume and production abuse controls before relying on the **₹1,000/month** target. [Firebase pricing](https://firebase.google.com/pricing) · [Identity Platform SMS pricing](https://cloud.google.com/identity-platform/pricing) · [Google Cloud budget alerts](https://cloud.google.com/billing/docs/how-to/budgets)

## Phase 0 decisions and acceptance evidence

| Decision to validate or finalise                                              | Evidence to collect                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlas placement and production topology                                       | Validate Atlas connectivity and region placement. Measure the API burst at premiere open and size production capacity and failover.                                                                                                                                     |
| Playback rules and capture protection (FR-003, FR-015–023, FR-108)            | Demonstrate a representative HLS class on Android 10+ and iOS 15+ devices. Cover startup, join offset, pause, reconnect, midnight cutoff, and old-device playback during session transfer. Agree backgrounding, fallback, replacement, and permission expiry behaviour. |
| Billing rewrite and platform policy (FR-034–060)                              | Confirm Paytm flows for each allowed channel and the GST treatment. Verify sandbox success, failure, duplicate and missing events, promo expiry, verified full and partial refunds, and invoice and credit-note outputs.                                                |
| Attendance and privacy rules (FR-006–011, FR-061–070, FR-117–118, FR-135–136) | Resolve consent, failed playback opens, watch time, streak grace and qualifying downtime. Test repeated job runs, pending-deletion recovery, the purge boundary and restored backups.                                                                                   |
| Capacity and budget                                                           | Verify 500-viewer acceptance, confirm the scaling and recovery plan, and reconcile expected Firebase OTP usage with the ₹1,000 monthly target.                                                                                                                          |

Once the applicable Phase 0 exit criteria are met, build accounts and permissions first, followed by video and premieres, subscriptions and payments, attendance and operations, and finally chat and reporting. [Implementation phases and exit criteria](../../docs/spec.md) · [Open Phase 0 decisions](../../docs/decisions/phase-0.md#open-decisions-and-inputs)
