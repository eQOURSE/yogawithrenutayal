# Task M3: free YouTube video library and player (Flutter)

Branch feature/FR-026-mobile-free-videos from up-to-date develop (must contain M1).
First commit: save this brief as mobile/docs/tasks/task-m3-free-videos.md
(docs(FR-026): Task M3 brief). Follow mobile/docs/tasks/README.md.

FRs: FR-026 (every registered student, including expired subscribers), FR-028 (search and
category filters), FR-029 (newest first), FR-030 (play, pause, seek, speed, full screen),
FR-031 (always start from the beginning), FR-032 (no attendance, streak or analytics
records), FR-033 (separate from paid videos), FR-107 (adaptive quality).

Backend contract (docs/api/openapi.json is the source of truth):
- GET /v1/free-videos?categoryId&q&limit&cursor → items {id, youtubeVideoId, title,
  category {id, name}, durationSeconds?}, nextCursor. limit 1–50 (use 20). q 2–100.
- GET /v1/free-videos/categories → active categories with published videos.
- GET /v1/free-videos/{id} → the item plus description. Unpublished or unknown → 404.
Unknown query parameters return 400, so send only these.

Screens:
1. Library (replace the mock data in the existing video library screen): search box
   (sent 300 ms after typing stops, only at 2+ characters), category chips from the
   categories endpoint, newest-first list with the YouTube thumbnail
   (https://i.ytimg.com/vi/<youtubeVideoId>/hqdefault.jpg), title, category and duration
   (m:ss or h:mm:ss, "—" when missing), and "load more" paging. Empty, loading, error
   and offline states.
2. Detail and player: title, category, duration, and the description as plain text
   (keep line breaks; no HTML). Player: package youtube_player_iframe (approved by the
   user; check pub.dev for the version compatible with Flutter 3.50.1 and justify it in
   the PR). Use YouTube's own controls for play, pause, seek, speed, quality and full
   screen; landscape in full screen. Always start at 0 seconds; store no position
   (FR-031). Record nothing about viewing (FR-032). A 404 shows "This video is no longer
   available" and returns to the list.
3. The free-video player must stay separate from the paid premiere player screen: don't
   change the premiere player in this task.

Rules: data layer → domain → controllers; no Dio imports in presentation or domain. Don't
add INTERNET or other permissions beyond what the player needs. No logging of
titles, ids or tokens.

Tests (names include FR ids), red first:
- list query building (q threshold, category, cursor), newest-first display, paging without
  duplicates, duration formatting, empty/error/offline states;
- categories load; detail load; 404 handling;
- the player is configured to start at 0 and nothing is stored;
- contract tests with response shapes copied exactly from the OpenAPI schemas above;
- widget tests for the library and detail screens.

Before pushing, run exactly what CI runs on a clean checkout (dart format
--output=none --set-exit-if-changed ., flutter analyze, flutter test --coverage, dev APK
build, dart run tool/check_manifests.dart) and gitleaks from .tools. Push. Report with the
compare URL, title and full body; open the PR to develop (check the base) if you can.
Don't merge.

Parallel-work rules: another agent is building M2/M3 at the same time.
- Work in your own git worktree or clone, not the shared main folder.
- Change only your feature folder, plus the minimum lines in app_router.dart and
  app_strings.dart. Put your new strings in their own clearly labelled section.
- Only M3 may add packages (pubspec.yaml / pubspec.lock). M2 adds none; if M2 truly
  needs one, stop and ask.
- Don't reformat or reorder shared files.
