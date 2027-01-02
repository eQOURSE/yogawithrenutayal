# Task 12: FAQs and versioned policy documents

**FRs:** FR-128 (Help and FAQ section), FR-129 (admin-managed FAQs by category), FR-130 (admin-managed Terms and Conditions, Privacy Policy, Refund Policy, Health Disclaimer), FR-131 (prepares the versions that Task 13 records at registration), FR-006 (the parental-consent text version, per the approved decision).
**Branch:** `feature/FR-128-faqs-policies` from up-to-date `develop`.
**Read first:** `AGENTS.md`, `backend/docs/README.md`, `backend/docs/handoff.md` (access decorators, audit rules), `backend/docs/tasks/task-10-roles-permissions.md`, `backend/docs/tasks/task-11-audit-log.md`, `docs/decisions/phase-0-client-decisions.md`.
**GitHub rules:** unchanged.
**Process:** red tests first. Every new test must fail on a real assertion before the fix. Never remove a business rule to make tests pass. If something is unclear, stop and ask.

## Out of scope

- **Re-acceptance of updated policies.** Whether students must accept a new version is an open decision. Leave `// TODO(Phase0): policy re-acceptance` in the policy service, and nothing else.
- **Registration and acceptance records** (Task 13).
- **Rendering.** The backend stores Markdown text and never renders HTML.
- **Images or attachments** in FAQs or policies.
- **Translations.** The app is English only.

## Data (migration `0006-content`, registered)

`faq_categories`

```
{ _id, name (2–60), nameKey (lowercase trimmed), order (int), status: 'active' | 'archived', createdAt, updatedAt }
```

- Unique index on `nameKey`.

`faqs`

```
{ _id, categoryId, question (5–300), answer (Markdown, 1–5000), order (int),
  status: 'draft' | 'published' | 'archived', publishedAt?, createdAt, updatedAt }
```

- Indexes: `{ categoryId: 1, status: 1, order: 1 }`.

`policy_documents`

```
{ _id, type: 'terms' | 'privacy' | 'refund' | 'health_disclaimer' | 'parental_consent',
  version (int, starting at 1 per type), title (2–120), body (Markdown, 1–100000),
  status: 'draft' | 'published' | 'superseded', publishedAt?, createdAt, updatedAt }
```

- Unique `{ type, version }`.
- Partial unique index on `{ type }` where `status = 'published'`, so at most one current version per type.
- Partial unique index on `{ type }` where `status = 'draft'`, so at most one draft per type.
- `parental_consent` holds the text of the under-18 consent checkbox. Its version is what Task 13 stores. It is the only addition beyond FR-130, and it exists for the approved FR-006 decision.

`up` must be safe to re-run; `down` drops all three collections.

## Rules

- **Published policy versions are immutable,** including for the Super Admin. To change a policy:
  1. create a draft (a blank one, or a copy of the current version);
  2. edit the draft;
  3. publish it.
- **Publishing** sets the draft to `published`, sets the previous published version to `superseded`, and writes the audit event, all in **one transaction**. The version number is assigned at draft creation as `max(version) + 1`.
- **Retention:** published and superseded versions can never be deleted, because they are acceptance evidence. Drafts can be discarded (deleted).
- **FAQs aren't versioned.** A published FAQ can be edited in place; this is audited.
- **Public readers** see only active categories and published FAQs, ordered by category `order`, then FAQ `order`, then `createdAt`.
- **Text only:** Markdown is stored as plain text. Strip ASCII control characters except `\n` and `\t`. Write a handoff note saying that clients must render Markdown without raw HTML.

## Public endpoints (no session; not under `/v1/admin`; `Cache-Control: public, max-age=300`)

| Method and path                            | Response                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/faqs`                             | `{ categories: [{ id, name, faqs: [{ id, question, answer }] }] }`. Categories with no published FAQs are omitted. |
| `GET /v1/policies/current`                 | `{ items: [{ type, version, title, publishedAt }] }` for every type that has a published version                   |
| `GET /v1/policies/:type/current`           | `{ type, version, title, body, publishedAt }`. 404 `POLICY_NOT_FOUND` if none is published.                        |
| `GET /v1/policies/:type/versions/:version` | Same shape, for published or superseded versions only. Drafts → 404.                                               |

- Validate `:type` against the enum and `:version` as a positive integer. Bad input → 400.
- Apply the existing rate limiter: 60 requests per IP per minute per route group.

## Admin endpoints (`/v1/admin/...`)

Every endpoint needs `@RequirePermission('content.manage')`. Every mutation needs CSRF and an audit event in the same transaction.

| Method and path                                                                                                                                                      | Notes                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/faq-categories` · `POST` · `PATCH /:id` · `POST /:id/archive` · `POST /:id/restore`                                                                   | Duplicate names → 409 `CATEGORY_NAME_TAKEN`                                                             |
| `GET /v1/admin/faqs?categoryId&status` · `POST` (creates a draft) · `PATCH /:id` · `POST /:id/publish` · `POST /:id/unpublish` (back to draft) · `POST /:id/archive` | The category must exist and be active to create or publish (`CATEGORY_NOT_FOUND` 422)                   |
| `GET /v1/admin/policies`                                                                                                                                             | Every type, with all versions' metadata (no bodies)                                                     |
| `GET /v1/admin/policies/:type/versions/:version`                                                                                                                     | Full body, any status                                                                                   |
| `POST /v1/admin/policies/:type/drafts`                                                                                                                               | Body `{ fromCurrent: boolean, title?, body? }`. One draft per type, otherwise 409 `POLICY_DRAFT_EXISTS` |
| `PATCH /v1/admin/policies/:type/drafts`                                                                                                                              | Edit the draft's title and body only                                                                    |
| `DELETE /v1/admin/policies/:type/drafts`                                                                                                                             | Discard the draft                                                                                       |
| `POST /v1/admin/policies/:type/drafts/publish`                                                                                                                       | Needs `@SensitiveStaffAction()` (fresh re-auth) because it changes legal text                           |

- Idempotent no-ops (publishing an already published FAQ, archiving an archived one) return success and write no audit event.
- Real zod response schemas with `@ApiErrorResponses` everywhere. No `z.any()`.

## Audit actions (add them to `AuditAction`)

```
faq_category.create  faq_category.update  faq_category.archive  faq_category.restore
faq.create  faq.update  faq.publish  faq.unpublish  faq.archive
policy.draft_create  policy.draft_update  policy.draft_discard  policy.publish
```

- **Metadata:** ids, `type`, `version`, `changedFields` (comma-joined) and `fromCurrent`. **Never** question, answer, title or body text.
- `policy.publish` also stores `supersededVersion` (number or null).

## Dev seed (`scripts/dev/seed-content.ts`, `npm run dev:seed-content`)

- Refuses unless `APP_ENV` is `dev` or `test`.
- Creates two FAQ categories with two published FAQs each, and publishes version 1 of all five policy types with placeholder text that is clearly marked `DEV PLACEHOLDER – not legal text`.
- Goes through the services, so audit events are written. The actor is `cli`.
- Idempotent: a second run adds nothing.

## Coverage

Add a 90% threshold for `src/modules/content/`.

## Required tests (names include FR ids)

1. **FR-129:** category CRUD, archive and restore; duplicate names case-insensitive.
2. **FR-129:** FAQ lifecycle: draft → publish → unpublish → archive. Public `GET /v1/faqs` shows only published FAQs in active categories, in order. Archived categories hide their FAQs. Categories with no published FAQs are omitted.
3. **FR-130:** create a draft (blank and `fromCurrent`), edit, publish → version 1 is current. Draft v2 → publish → v2 is current, v1 is superseded, and both are readable through `/versions/:n`. Drafts are never public.
4. **FR-130:** a second draft for the same type → 409. Editing or deleting a published or superseded version is impossible: there's no route, and a repository-level attempt fails because the repository has no such method.
5. **FR-130:** concurrent publishes of two drafts can't leave two published versions. The partial unique index plus the transaction guarantee this; prove it with a real-database concurrency test.
6. **FR-130:** publish requires `X-Reauth-Token`. Without it → 401 `REAUTH_REQUIRED`.
7. Every admin route: no session → 401; no `content.manage` → 403; a mutation without CSRF → 403.
8. **FR-115:** each mutation writes exactly one audit event with the right metadata and no text content. No-ops write none. A failure rolls back both the change and the event.
9. Public endpoints: the `Cache-Control` header; 400 for a bad type or version; 404 for a missing policy; the rate limit returns 429 after 60 requests in a minute.
10. Input: length limits; control characters stripped; Markdown stored byte-for-byte otherwise.
11. Migration 0006: indexes including both partial unique indexes; `up` re-runs cleanly; the registry up/down test passes.
12. Dev seed: creates the content once; the second run adds nothing; it refuses outside dev and test.
13. OpenAPI: all routes, schemas and error responses; no drift.

## Manual demo (user)

```powershell
npm run migrate:up
npm run dev:seed-content
npm run start:api      # another window
curl.exe -s http://127.0.0.1:<PORT>/v1/faqs
curl.exe -s http://127.0.0.1:<PORT>/v1/policies/current
curl.exe -s http://127.0.0.1:<PORT>/v1/policies/terms/current
npm run audit:verify
```

Expected:

- FAQs grouped by category;
- five policy types at version 1;
- the terms body containing `DEV PLACEHOLDER`;
- `audit:verify` prints OK.

Write these steps into `local-development.md` under "FAQs and policies (Task 12)".

## Docs

- `handoff.md`:
  - the content module, the policy versioning rules and the Markdown rendering rule for clients;
  - the public routes and their caching;
  - the new audit actions;
  - the open re-acceptance decision;
  - updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 12 → ✅.

## Commits

1. `docs(FR-128,FR-129,FR-130): Task 12 brief`
2. `test(FR-128,FR-129,FR-130,FR-131): FAQs, versioned policies, public reads and audit (red)`.
   Paste the failing summary.
3. `feat(FR-128,FR-129,FR-130): content module with FAQs and versioned policies`
4. `feat(FR-130): dev content seed`
5. `docs(FR-128,FR-129,FR-130): Task 12 handoff, local guide and plan`

Before each commit, run all of these:

- prettier on the **whole** backend;
- lint, typecheck, `npm test`, `npm run test:e2e`, `npm run test:cov`;
- `npm run openapi:export` with no drift;
- gitleaks on the full history.

Run exactly what CI runs.

## PR

Title: `feat(FR-128,FR-129,FR-130,FR-131): FAQs and versioned policy documents (Task 12)`.

Include the `AGENTS.md` §8 fields, security impact **yes** (public endpoints, legal text immutability) and a checklist:

- published versions are immutable;
- at most one published version and one draft per type;
- publishing needs fresh re-auth;
- no text in audit metadata;
- public endpoints are read-only, rate-limited and cached;
- no HTML rendering on the server.

If GitHub returns 403, give the compare URL, title and body. Wait for `backend-ci` and `scan` to be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and content);
- CI links;
- deviations;
- open questions.
