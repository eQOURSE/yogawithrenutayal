# Stitch Design Reference (`Yoga With Renu App`)

Retrieved from Stitch project `projects/12360226896656268769` (<https://stitch.google.com/projects/12360226896656268769>).

> [!IMPORTANT]
> These files are **visual reference exports** from Stitch. Product behaviour, navigation, authentication, payments, attendance, and premiere rules must follow [docs/spec.md](../../spec.md), the SRS, and [AGENTS.md](../../../AGENTS.md). Where Stitch visual tokens conflict with the root [design.md](../../../design.md) (for example, `button-gradient-*` in Stitch vs flat `#007B70` primary buttons in `design.md`), reconcile against `design.md` and the SRS before implementing.

## Contents

- [project.json](project.json) — Project metadata and canvas layout (`screenInstances`)
- [screens.json](screens.json) — Screen list metadata from Stitch
- [DESIGN.md](DESIGN.md) — Design system specification stored in Stitch (extends root `design.md` with YAML tokens and component sticker-sheet references)
- [design-system.json](design-system.json) — Extracted design tokens (`colors`, `spacing`, `radius`, `type`, `surface`) and identity
- `components/` — Component HTML sticker sheets (`badge.html`, `button.html`, `card.html`, `typography.html`)
- `screens/` — Full standalone HTML exports for all 16 Stitch screens

## Retrieved Screens & Scope Alignment

| Stitch Title | File | Viewport | Alignment with `docs/spec.md` / `AGENTS.md` |
| --- | --- | --- | --- |
| Home Dashboard | `screens/home-dashboard.html` | 390×1182 | In-scope visual reference (bind to real premiere/progress state; do not label prerecorded premieres as live) |
| Home Dashboard (Reimagined) | `screens/home-dashboard-reimagined.html` | 390×1200 | Alternate visual exploration of Home Dashboard |
| Mobile & OTP Login | `screens/mobile-otp-login.html` | 390×884 | In-scope (Phase 1, FR-001–006) |
| Onboarding & Profile Setup | `screens/onboarding-profile-setup.html` | 390×884 | In-scope (Phase 1 registration/profile/policy consent) |
| Video Library | `screens/video-library.html` | 390×984 | In-scope for Free Library (Phase 2); ensure no paid permanent archive is exposed |
| Video Player | `screens/video-player.html` | 390×884 | In-scope reference (note: Phase 2 paid premiere player uses landscape full-screen) |
| Video Player (Landscape) | `screens/video-player-landscape.html` | 1280×1024 | In-scope (Phase 2 landscape premiere playback) |
| Progress & Analytics | `screens/progress-analytics.html` | 390×884 | In-scope (Phase 4 attendance, streaks, monthly calendar, 12-month history) |
| Class & Instructor Chat | `screens/class-instructor-chat.html` | 390×884 | In-scope (Phase 5 student-initiated Instructor & Support chat) |
| Profile & Payments | `screens/profile-payments.html` | 390×884 | In-scope (Phase 1 & Phase 3 profile, subscription status, deletion/recovery) |
| Subscription & Payment Gateway | `screens/subscription-payment-gateway.html` | 390×884 | Partial/out-of-scope checkout UI: Stitch mockup shows UPI/card gateway & auto-renewal, whereas launch uses Apple IAP / Google Play Billing with manual renewal |
| Notifications | `screens/notifications.html` | 390×884 | In-scope (Phase 4 notification centre; ignore out-of-scope assignment/live class copy) |
| Single-Device Security | `screens/single-device-security.html` | 390×884 | In-scope reference for single active student session (Phase 1, FR-003–004) |
| Class Booking & Schedule | `screens/class-booking-schedule.html` | 390×884 | **Out of launch scope** (upcoming premiere listings / live class booking excluded in `docs/spec.md`) |
| Cloud Reports & History | `screens/cloud-reports-history.html` | 390×884 | Reference only (verify against Phase 4 12-month student history scope; avoid "Live" labels) |
| Practice Assignments | `screens/practice-assignments.html` | 390×884 | **Out of launch scope** (`docs/spec.md`: assignment features require separate definition and approval) |
