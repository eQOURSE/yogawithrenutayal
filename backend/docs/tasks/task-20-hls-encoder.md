# Task 20: FFmpeg encoder (MP4 to adaptive HLS) and encoder image

**FRs:** FR-102 (convert into 360p, 480p, 720p and 1080p without exceeding source resolution),
FR-107 (adaptive quality), and the encoder part of FR-103 (the `ready` and `failed` outcomes are
wired in Task 21).
**Branch:** `feature/FR-102-hls-encoder` from up-to-date `develop` (must contain Task 19, PR #26,
and the upload-sample fix, PR #27).
**Read first:**

- `AGENTS.md`;
- `backend/docs/handoff.md` and `docs/decisions/storage-adapter.md`;
- `backend/docs/tasks/task-19-storage-and-upload.md`, especially the storage interface, the key
  rules and the contract suite;
- `backend/docs/backend-architecture.md`, "Video upload and delivery";
- the parked branch `feature/FR-102-hls-packaging`, specifically
  `backend/workers/video/package-hls.ts` and `backend/test/hls-packaging.test.mjs`. It's a Phase 0
  spike: **port its logic, don't merge the branch.**

**Process rules:**

- Red tests first; paste the failing summary.
- No database writes in this task: the encoder only reads the source and writes outputs. Task 21
  wires it to jobs and statuses.
- No shell. Call `ffmpeg` and `ffprobe` with `execFile` or `spawn` and an argument array. Never
  build a command string.
- **No hard-coded OS paths.** Build paths with `os.tmpdir()` and `path.join`. CI runs on Linux.
- Injected `Clock` only. If something is unclear, stop and ask.

## Out of scope

- Enqueuing jobs, the `processing` to `ready` or `failed` transition, retries, the stuck-job
  sweeper, and the 30-day source step (Task 21).
- Playback, signed playlist access and CloudFront (Task 23).
- The S3 adapter.

## 1. Storage interface additions

The encoder runs on the server, so it needs server-side object access. Add to `ObjectStorage`:

```ts
putObject(key: string, body: NodeJS.ReadableStream, contentType: string): Promise<{ size: number }>;
downloadToFile(key: string, filePath: string): Promise<{ size: number }>;
listKeys(prefix: string): Promise<string[]>;
deletePrefix(prefix: string): Promise<number>;
```

- Both match S3 operations (PutObject, GetObject streamed to a file, ListObjectsV2, batch delete).
- All four must stream and never hold a whole file in memory.
- They use the same key validation as the existing methods. A prefix must end in `/` and pass the
  same pattern for its segments.
- Implement them in `LocalDiskStorage` (write to a temporary name, then rename).
- Add them to the shared contract suite.

## 2. Encoder module (`src/workers/encoder/`)

Split into small, testable pieces:

| File             | Responsibility                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| `probe.ts`       | Run `ffprobe` and return width, height (with rotation applied), whether there's audio, and duration in seconds. |
| `renditions.ts`  | **Pure:** pick the renditions for a source size.                                                                |
| `ffmpeg-args.ts` | **Pure:** build the `ffmpeg` argument array for a plan.                                                         |
| `run-process.ts` | Run a process with a timeout, kill it on timeout, and capture at most 64 KB of stderr.                          |
| `encoder.ts`     | `encodeMedia(input, deps)`: the whole flow.                                                                     |

### Rendition rules (FR-102)

| Name  | Target (landscape) | Video bitrate |
| ----- | ------------------ | ------------- |
| 360p  | 640 × 360          | 800 kb/s      |
| 480p  | 854 × 480          | 1400 kb/s     |
| 720p  | 1280 × 720         | 2800 kb/s     |
| 1080p | 1920 × 1080        | 5000 kb/s     |

- Use a rendition only if its height is at most the source's **short side**. This never upscales.
- If the source is smaller than 360p, produce one rendition at the source size, rounded down to
  even numbers.
- Portrait sources swap width and height. Rotation metadata of 90 or 270 degrees swaps them too.
- Keep the aspect ratio. Both dimensions must be even.
- Put the bitrates and profiles in one constants block, and note in the handoff that they're
  adjustable after the Phase 0 device test.

### FFmpeg settings (from the parked spike)

- **Input:** `-protocol_whitelist file`, `-f mov`, `-nostdin`, `-xerror`. Strip metadata and
  chapters.
- **Video:** `libx264`, preset `fast`, `yuv420p`, closed GOP, `-sc_threshold 0`, keyframes forced
  every 6 seconds.
- **Audio:** AAC 128 kb/s, only when the source has audio.
- **Output:** HLS VOD, 6-second segments, `independent_segments`, and one master playlist
  (`master.m3u8`) that lists every variant (`index_<n>.m3u8`, `segment_<n>_<00000>.ts`).
- **Timeout:** 6 hours per encode by default. Note it in the handoff as adjustable.

### Flow of `encodeMedia({ mediaId, sourceKey, encodeId }, { storage, heartbeat })`

1. Create a unique temporary work folder under `os.tmpdir()`.
2. Download the source with `downloadToFile`.
3. Probe it. If it isn't a valid MP4 (no video stream, the `qt` brand, or width or height under
   2), fail with `ENCODE_SOURCE_INVALID`.
4. Plan the renditions and run FFmpeg. Call `heartbeat()` at least every 30 seconds while it
   runs.
5. **Validate the output before uploading:**
   - `master.m3u8` exists and lists exactly the planned variants;
   - each variant playlist exists and has at least one segment;
   - `ffprobe` on each variant reports the planned height;
   - the total duration is within 1 second of the source.

   Otherwise fail with `ENCODE_OUTPUT_INVALID`.

6. Upload every output file with `putObject` under `hls/<mediaId>/<encodeId>/`:
   - `.m3u8` as `application/vnd.apple.mpegurl`;
   - `.ts` as `video/mp2t`.

   `encodeId` is at least 128 random bits, hex. File names must pass the storage key pattern.

7. **On any failure after step 6 starts,** delete the partial outputs with
   `deletePrefix('hls/<mediaId>/<encodeId>/')`.
8. **Always** remove the work folder, on success and on failure.
9. **Return:**

   ```
   { masterKey, outputPrefix, durationSeconds,
     renditions: [{ name, width, height, bandwidth }] }
   ```

**Errors:** typed errors with codes `ENCODE_SOURCE_INVALID`, `ENCODE_FAILED`, `ENCODE_TIMEOUT`,
`ENCODE_OUTPUT_INVALID` and `ENCODER_UNAVAILABLE` (ffmpeg or ffprobe missing). Task 21 maps them
to `failed` with a reason. Log the code, `mediaId`, `encodeId` and the duration only, never file
paths with user content or the full stderr.

## 3. Dev command

Add `npm run dev:encode-sample '--' --media <24-hex id>`:

- `dev` only. It reads the media's `sourceKey` (read-only database access), runs `encodeMedia`,
  and prints the summary and the master key.
- It changes no status; Task 21 owns that.
- Clear errors: no `sourceKey` yet, media not found, ffmpeg missing.

Document in `local-development.md` under "HLS encoding (Task 20)":

- installing FFmpeg on Windows (`winget install Gyan.FFmpeg`);
- running the command;
- that the output can be played locally by opening
  `<LOCAL_STORAGE_ROOT>\hls\<mediaId>\<encodeId>\master.m3u8` in VLC.

## 4. Encoder image

- Add an `encoder` target to `backend/Dockerfile`: the same Node base, `ffmpeg` installed from the
  Debian packages with `--no-install-recommends`, non-root `node` user, and entrypoint
  `node dist/workers/encoder/main.js`.
- `main.ts` for now only checks that `ffmpeg` and `ffprobe` run and exits 0. Task 21 adds the job
  loop. Keep the existing `runtime` target unchanged and still the default.
- **CI edits allowed in this task only:**
  - in the `checks` job, install FFmpeg (`sudo apt-get install -y --no-install-recommends ffmpeg`)
    before `npm run test:cov`;
  - in the `docker` job, also build `--target encoder` and check that it runs as non-root and that
    `ffmpeg -version` works.

## 5. Coverage

Add a 90% threshold in `jest.cov.config.js` for `src/workers/encoder/`. Make sure
`collectCoverageFrom` includes it.

## 6. Required tests (names include FR ids)

1. **FR-102 rendition plan (pure):**
   - 1920×1080 gives all four;
   - 1280×720 gives 360p, 480p and 720p;
   - 854×480 gives 360p and 480p;
   - 1080×1920 portrait gives all four, with swapped dimensions;
   - a source rotated 90 degrees swaps;
   - 426×240 gives one rendition at the source size;
   - odd source sizes give even output sizes;
   - nothing ever exceeds the source.
2. **FFmpeg arguments (pure):** the exact expected array for a 720p source with and without audio,
   including the whitelist, `-f mov`, 6-second keyframes and the variant map. No argument ever
   contains a shell character from the input path.
3. **Process runner:** a timeout kills the process and returns `ENCODE_TIMEOUT`; a non-zero exit
   returns `ENCODE_FAILED`; a missing binary returns `ENCODER_UNAVAILABLE`; stderr is capped at
   64 KB.
4. **Integration with real FFmpeg:** generate synthetic MP4s in the test with
   `ffmpeg -f lavfi -i testsrc` (plus `sine` for audio), 4 seconds long:
   - landscape 1280×720 with audio, portrait 720×1280 without audio, and 320×240;
   - upload each into `LocalDiskStorage` and run `encodeMedia`;
   - assert the master lists the planned variants, each variant probes at the planned height,
     `durationSeconds` is about 4, and every object exists under the prefix with the right content
     type;
   - assert the work folder is removed.

   On CI this must run (FFmpeg is installed). Locally, if FFmpeg is missing, fail with a clear
   message rather than skipping silently.

5. **Failure clean-up:** a corrupt source (random bytes named `.mp4`) gives
   `ENCODE_SOURCE_INVALID` with no outputs. An upload failure halfway leaves no objects under the
   prefix. The work folder is removed in every case.
6. **Heartbeat:** called at least once during a run longer than the interval. Use a fake timer or
   an injected interval.
7. **Storage additions:** the contract suite covers `putObject`, `downloadToFile`, `listKeys` and
   `deletePrefix`, including a file larger than the stream buffer and an invalid prefix.
8. **Logs:** no stderr dump and no file paths in logs.

## Commits

1. `docs(FR-102): Task 20 brief`
2. `test(FR-102): storage server-side object operations (red)`
3. `feat(FR-102): server-side object operations in the storage adapter`
4. `test(FR-102,FR-107): HLS encoder planning, process runner and integration (red)`
5. `feat(FR-102,FR-107): FFmpeg HLS encoder with validated output`
6. `feat(FR-102): encoder image and CI FFmpeg`
7. `feat(FR-102): dev encode sample command`
8. `docs(FR-102,FR-107): Task 20 handoff, local guide and plan`

**Before pushing,** run every CI step on a clean checkout
(`git worktree add --detach <temp> HEAD`, no `.env`):

- `npm ci`;
- `prettier --check`;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov` (report the global, storage and encoder
  numbers);
- `openapi:export` with no drift;
- `.tools\gitleaks-8.30.1\gitleaks.exe git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

The Docker build can't run locally; CI checks it.

## PR

Title: `feat(FR-102,FR-107): FFmpeg HLS encoder and encoder image (Task 20)`.
Security impact: **medium** (running external binaries on uploaded files). Include this checklist:

- no shell, and arguments passed as an array;
- input limited to local files (`-protocol_whitelist file`, `-f mov`);
- a timeout and a kill;
- output validated before upload;
- partial outputs removed;
- no stderr or paths in logs;
- the image runs as non-root.

Don't merge.

## Report back with

- branch, commits, PR or compare URL;
- red and green `Tests:` lines;
- coverage (global, storage, encoder);
- CI links;
- deviations;
- open questions.
