# Task A1: students screen (search, detail, suspend, block, unblock)

**FRs:** FR-112 (suspend or block with a mandatory reason; CR-002: only the Super Admin unblocks),
FR-113 (suspension doesn't change the subscription), FR-115 (audited by the backend), and the
deletion states from FR-007 and FR-011.
**Branch:** `feature/FR-112-admin-students` from up-to-date `develop` (A0 merged).
**Read first:** `README.md` in this folder, `backend/docs/tasks/task-15-student-suspension.md`,
`backend/docs/tasks/task-16-deletion-recovery.md` ("Admin visibility"),
`docs/decisions/cr-002-student-unblock.md`, and the `/v1/admin/students` paths in
`docs/api/openapi.json`.

## Backend endpoints

| Endpoint                                      | Permission                       | Re-auth |
| --------------------------------------------- | -------------------------------- | ------- |
| `GET /v1/admin/students`                      | `students.read`                  | No      |
| `GET /v1/admin/students/:id`                  | `students.read`                  | No      |
| `POST /v1/admin/students/:id/suspend`         | `students.suspend`               | Yes     |
| `POST /v1/admin/students/:id/lift-suspension` | `students.suspend`               | Yes     |
| `POST /v1/admin/students/:id/block`           | `students.suspend`               | Yes     |
| `POST /v1/admin/students/:id/unblock`         | `students.suspend` + Super Admin | Yes     |

Confirm the re-auth column against the OpenAPI `security` of each operation.

## Navigation and routes

- Registry entry `students`: `available: true`, `frIds: ["FR-112", "FR-113", "FR-007", "FR-011"]`,
  description "Search students, and suspend, block or unblock accounts."
- Routes: `/students` and `/students/:id`.

## Students list (`/students`)

- **Filters**, kept in the URL:
  - name search (`q`): 2–50 characters, sent 300 ms after typing stops; it matches the start of the
    name;
  - phone (`phone`): an exact number in international format. Validate `^\+[1-9]\d{7,14}$` before
    sending, with help text "Include the country code, for example +91…". Don't add a country code
    for the user;
  - status: all, plus every value of the status enum in OpenAPI.
- **Columns:** name; phone, **masked** to the last 4 digits (for example `••••••1209`); status badge;
  joined date (IST); last sign-in (IST, or "Never").
- **Purged accounts** have no name or phone: show "Deleted account" and "—".
- Rows open the detail page. "Load more" fetches the next cursor page.
- Empty state: "No students match these filters."

Showing the full phone number only on the detail page is an engineering default that keeps personal
data off list screens. Note it in the PR.

## Student detail (`/students/:id`)

- **Header:** name (or "Deleted account") and status badge.
- **Profile:** every profile field the detail response returns, including the full phone number.
  Dates in IST.
- **Status panel:** status reason, when it changed (IST), who changed it (staff id), and the
  subscription note if present.
- **Pending deletion:** show "Deletion requested" and the purge date if the response has it.
- **Purged:** show only id, status, purged date and joined date, with the text "Personal data was
  removed after the 30-day recovery window."
- **Policy acceptances:** a table of type, version, accepted at (IST) and source, shown only when
  the response includes them. The backend includes them only for staff allowed to see them.
- A wrong or unknown id shows the not-found state.

## Actions

Show buttons only when they can work. The backend still decides.

| Student status               | Buttons (staff needs `students.suspend`)                                 |
| ---------------------------- | ------------------------------------------------------------------------ |
| `active`                     | Suspend, Block                                                           |
| `suspended`                  | Lift suspension, Block                                                   |
| `blocked`                    | Unblock, only when the signed-in staff has `isSuperAdmin`                |
| `pending_deletion`, `purged` | None. Text: "This account is managed by the student's deletion request." |

Each button opens a modal:

- **Reason:** required, 5–500 characters after trimming, with a counter.
- **Suspend** also has an optional subscription note. The reason and note together must be at most
  500 characters; show one combined counter. Help text: "Suspension doesn't change the
  subscription. Record any subscription decision here."
- **Warnings:**
  - suspend and block: "The student is signed out immediately.";
  - block: "Blocking stops all access. Only the Super Admin can unblock.";
  - unblock: "The student can sign in again."
- Submitting runs through `useSensitiveAction`. On success: toast, then refresh the detail and the
  list.

## Error codes to add

Add these if missing, and check OpenAPI for any others these endpoints return:

- `NOT_FOUND`: "This record no longer exists."
- `VALIDATION_FAILED`: "Some details aren't valid. Check the form and try again."
- `INVALID_STATE` already exists, but its message mentions FAQs. Change it to "This record changed.
  The latest version has been loaded." and update the FAQ test that checks the old text. On this
  code, refetch the student.

## Required tests (names include FR ids)

1. **FR-112 list:** each filter builds the right query; an invalid phone is blocked before any
   request; phone masking; purged rows; "Load more" appends without duplicates; filters survive a
   page reload through the URL.
2. **Detail:** renders each status, the purged minimal view, and policy acceptances only when
   present.
3. **Action matrix:** for every status, with and without `students.suspend`, and with and without
   `isSuperAdmin`, exactly the buttons in the table appear.
4. **Reason rules:** 4 characters can't submit; 5 can; 501 can't; reason plus note over 500 can't.
5. **Re-auth:** the request carries `X-Reauth-Token`; cancelling the confirmation sends nothing.
6. **Errors:** `INVALID_STATE` refetches and shows the message; `PERMISSION_DENIED` shows its
   message; network failure shows "Try again".
7. **Access:** the module is hidden and `/students` shows the forbidden page without
   `students.read`.
8. No phone number appears in the console or in error output.

## Manual check (local backend)

1. Register a test student with a Firebase test phone number (backend guide, "Student registration
   (Task 13)").
2. Sign in to the panel as the owner. Open Students, search by name, then by phone.
3. Suspend with a reason, lift the suspension, block, then unblock.
4. Open the Audit Log and confirm four events.

## Commits

1. `test(FR-112,FR-113): admin students screen (red)`
2. `feat(FR-112,FR-113): admin students list, detail and status actions`

PR title: `feat(FR-112,FR-113): admin students screen (Task A1)`. Security impact: medium
(account-status actions with re-auth, personal data on the detail page).
