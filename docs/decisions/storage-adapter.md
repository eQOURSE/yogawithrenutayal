# Decision: object storage behind an adapter (local disk for dev, Amazon S3 for deployment)

**Status:** approved by the user in chat, 2026-12-30 (Task 19 commit).
**Affects:** FR-094 (thumbnails), FR-100–FR-104 (upload, conversion, statuses, source retention),
FR-105 (deletion), FR-012–FR-025 (paid playback), and later chat attachments, invoices and exports.

## Decision

1. All backend code stores and reads files through one storage interface, `ObjectStorage`.
   Feature code never touches the file system or the AWS SDK directly.
2. Two adapters implement it:
   - `LocalDiskStorage`, for local development and tests. Files live in a folder outside the
     repository (`LOCAL_STORAGE_ROOT`). It is refused at startup outside `dev` and `test`.
   - `S3Storage`, for staging and production (Amazon S3, served through CloudFront for playback).
     It is built in a later task, when AWS access exists.
3. Switching is configuration only: `STORAGE_DRIVER=local` or `s3`, plus that driver's settings.
4. **The interface follows S3's model,** so the switch needs no feature changes:
   - large files go directly from the client to storage in parts, using short-lived signed
     links, and resume from the last finished part;
   - files are read through signed links that expire;
   - nothing large passes through the API's JSON endpoints.
5. One shared contract test suite runs against every adapter. An adapter that doesn't pass it
   can't be used.

## Not used

- **Google Drive and Dropbox.** They have no expiring signed links (AGENTS.md §5 requires them for
  paid videos), they handle HLS's many small segment files poorly, and they throttle heavy
  traffic.
- **MinIO.** It isn't needed while the local adapter covers development.

Other S3-compatible services (for example Cloudflare R2) could use `S3Storage` later with a
different endpoint, after a new decision record.

## Retention

Source MP4s are deleted 30 days after successful conversion (FR-104). The published library is
permanent until an admin deletes a video (FR-093, FR-105). Lifecycle cleanup is built in Task 21.

## Consequences

- Local playback and upload behave like production, so Tasks 19–24 can be built and tested
  without AWS.
- The local adapter's signed links are served by the API itself (dev and test only). In
  deployment, S3 and CloudFront serve them instead.
- The S3 adapter must pass the same contract suite before staging uses it.
