# CR-001: admin email and password login

**Status:** Approved.
**Approval:** Owner (Renu Tayal, the client), in chat on 9 December 2026.
**Phase:** Phase 1, Task 9. SRS §9 normally moves scope changes after approval to the next phase; the owner explicitly decided to include this change in Phase 1.
**Affects:** FR-110.

## Change

| | Before | After |
| --- | --- | --- |
| FR-110 | Admin authentication through Firebase mobile OTP. | Admin authentication through Firebase mobile OTP, or Firebase email and password (CR-001). |

Staff can sign in to the admin web panel with either method. Students are not affected: the student app stays mobile OTP only (FR-001).

## Why

The owner wants staff to be able to sign in to the admin panel with an email and password as well as with an OTP.

## Technical rules

- **One identity:** each staff member has one Firebase user with both the phone and the email provider linked. The backend maps staff by Firebase UID, so both methods resolve to the same staff account and the same roles.
- **Verified email:** a password sign-in is accepted only when the ID token's `email_verified` is true.
- **Passwords:** the Firebase password policy is enabled with a minimum of 12 characters. Password reset uses the Firebase email reset flow. The backend never receives, stores or logs passwords.
- **Same session:** both methods exchange a fresh Firebase ID token for the same staff cookie and CSRF session, with the same lifetimes (7 days idle, 30 days absolute) and the same 5-minute freshness rule for sensitive actions. See the [Phase 1 decisions](phase-0-client-decisions.md).
- **Rate limits:** sign-in attempts are rate-limited and locked out after repeated failures (`AGENTS.md` §5). Emails, passwords and tokens are never logged.
- **Bootstrap:** the `staff:bootstrap` command sets both the phone number and the email address of the first Super Admin.

## Affected work and documents

- **Task 9** (staff accounts, bootstrap, cookie sessions): implements this change.
- **SRS v1.3:** the FR-110 row.
- **`docs/spec.md`:** Phase 1 bullets.
- **Backend delivery spec** (`.kiro/specs/backend-delivery-plan/requirements.md`): the Task 9 requirement.
- **Firebase setup:** enable the Email/Password sign-in provider and the password policy in each environment's Firebase project.
