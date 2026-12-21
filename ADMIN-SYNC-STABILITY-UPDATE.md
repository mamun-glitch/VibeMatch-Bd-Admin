# Admin sync stability update

Symptoms addressed: **Too many requests. Please retry shortly.** followed by an incorrect "This Google account does not have administrator permissions" message and intermittent dashboard disappearance.

Previously the dashboard was refreshed every four seconds, even if a previous request was still running; the Visitors tab automatically downloaded every available private verification photo. Visitor and administrator HTTP traffic also consumed the same per-IP rate budget. Any failed dashboard request was displayed as a permissions denial.

Changes:
- The admin dashboard refreshes every ten seconds after the previous request completes, with no overlapping dashboard requests. Auto-sync skips hidden tabs, and real denied access stops automatic polling until a manual recheck or sign-in change.
- Both admin and visitor requests retain bounded rate limits (240/minute per network IP per traffic class). Request throttling sends HTTP 429 with Retry-After. Every protected admin endpoint still validates a verified, allowlisted Firebase ID token before serving private data or changing anything.
- If the Firebase verification service is throttled or unavailable, return HTTP 503 with Retry-After and no private data, rather than mislabeling it as invalid administrator credentials. Invalid or disallowed credentials still receive HTTP 401.
- The admin API client shares an in-tab cooldown for 429/503, including photo downloads, and never automatically retries moderation writes. Dashboard auto-sync honors Retry-After and backs off on repeated failures. A temporary outage shows the last successfully authorized aggregate overview only, distinctly marked read-only. Private records, cached photo object URLs and open private dialogs are cleared until the server verifies access again. A genuine authorization denial clears even the aggregate snapshot.
- Verification photos are not deleted or changed. Click the camera button in the Photo column to load a private photo on demand. The thumbnail is available thereafter while the authorized session remains valid; Retry photo allows explicit recovery from a failed photo request.

Installation: stop the existing server; extract the cumulative update into the current project directory; restart with npm.cmd run dev; hard-refresh the admin page. Production deployments require npm run build and a service restart. Existing .env, data, stored photos and visitor accounts are not included in the ZIP.

Verification: TypeScript, production build, admin client cooldown unit test, and backend integration test (including simulated Firebase throttling and independent bounded visitor/admin rate budgets) passed. The user's live Firebase session / Windows browser was not directly tested.
