# Mobile UI Architecture & Design Reconciliation Decision Record

**Date:** 4 December 2026  
**Status:** Approved for UI implementation  
**Scope:** Student-facing Flutter app (`/mobile`), aligned with [docs/spec.md](../spec.md), [AGENTS.md](../../AGENTS.md), and [design.md](../../design.md)

## 1. Confirmed framework & package choices

| Area | Choice | Notes |
| --- | --- | --- |
| State management | `flutter_riverpod` | Single state-management approach across `/mobile` (`AGENTS.md` §6). Business state lives in Riverpod providers/notifiers, never `setState`. |
| Navigation | `go_router` | Single declarative router with typed route paths, `StatefulShellRoute` for the 4 bottom-nav tabs, and auth/session guard support (`AGENTS.md` §6). |
| Typography | `Playfair Display` (headings) & `Inter` (UI/body) | Defined in shared `AppTypography` theme tokens with system fallbacks (`Georgia`/`serif`, `sans-serif`). Bundle `.ttf` assets under `mobile/assets/fonts/` before release builds (`design.md` §3.1). |
| Icons | Material outlined icons (`Icons.*_outlined`) | Consistent outlined stroke style without unpinned third-party icon dependencies. |
| App identifiers | Android namespace/application IDs and iOS bundle IDs use `com.yogawithrenutayal.app`, with `.dev` and `.staging` suffixes for non-production flavors | Approved by the user in chat on 2027-01-01; permanent once published. |
| Firebase config | Native configuration files per flavor, not committed | Android uses the Google Services Gradle plugin and `Firebase.initializeApp()` without FlutterFire-generated options. Local files are supplied per flavor. |

## 2. Design reconciliation (Stitch vs `design.md` & `docs/spec.md`)

- **Home Dashboard layout:** Use **Home Dashboard (Reimagined)** (`docs/design/stitch/screens/home-dashboard-reimagined.html`) with the deep-teal hero card, adapted to remove out-of-scope booking, task, live-viewer, and screen-share elements.
- **Primary CTA button fill:** Use the Stitch teal gradient (`#009C91` → `#07DF9E` → `#02D2DB`) with `#1F2937` foreground text (`onSurface`) on primary CTA buttons (`AppPrimaryButton`), and solid `#007B70` / `#005E56` for active/pressed states and navigation indicators.
- **In-scope screens ported:**
  1. Mobile & OTP Login (`FR-001`, `FR-003`, `FR-004`)
  2. Onboarding & Profile Setup (`FR-002`, `FR-005`, `FR-006`, `FR-131`) — includes mandatory registration fields (name, email, age, gender) and policy acceptance instead of out-of-scope batch-booking preferences
  3. Home Dashboard (Reimagined) (`FR-012`–`FR-025`, `FR-065`) — daily premiere hero, 4 in-scope shortcuts (Today's Premiere / Progress / Free Library / Chat), and weekly progress summary
  4. Free Video Library (`FR-026`–`FR-033`) — search, category filters, newest-first list, no "Live" tab or permanent paid archive
  5. Video Player Portrait & Landscape (`FR-012`–`FR-025`, `FR-030`–`FR-033`) — paid premiere mode (Play/Pause, landscape full-screen, server-sync indicator; no mic/camera/screen-share/seek) and free-library mode (Play/Pause, seek, playback speed, full-screen)
  6. Progress & Analytics (`FR-061`–`FR-070`) — current/longest streak, consistency %, watch time, accessible attendance calendar, 12-month history entry
  7. History & Past Months (`FR-069`) — 12-month student attendance & performance history (replaces Stitch's "Cloud Reports & History" live/recorded wording)
  8. Chat (`FR-071`–`FR-084`) — separate **Instructor Chat** and **Support Chat** channels (no Peer Group / student-to-student chat), 5 MB JPG/JPEG/PNG/PDF attachment indicator, 15-minute edit/delete window notice
  9. Notifications (`FR-085`–`FR-092`) — read/unread states, mark-all-read, reminders/announcements/extensions (no live-class or assignment copy)
  10. Profile & Settings (`FR-005`, `FR-007`–`FR-011`, `FR-046`, `FR-128`–`FR-130`) — profile editing, subscription summary, Help & FAQs / Policies entry, active device entry, sign out, and 30-day OTP-confirmed deletion/recovery entry
  11. Single-Device Security (`FR-003`, `FR-004`, `FR-015`) — active device status & session transfer rule across Android/iOS
  12. Subscription & Renewal (`FR-034`–`FR-046`, `FR-053`–`FR-054`) — Monthly/Quarterly/Yearly manually renewed plans via Apple IAP (iOS) / Google Play Billing (Android), offer/coupon redemption note, invoices & refund request entry (no UPI/card gateway or auto-renewal)
- **Excluded Stitch screens/features (`AGENTS.md` §1):** `Class Booking & Schedule`, `Practice Assignments`, `Peer Group` chat, UPI/Card gateway & auto-renewal copy, live broadcasting/mic/camera/screen-share controls.
