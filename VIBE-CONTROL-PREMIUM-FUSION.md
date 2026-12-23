# VibeMatch BD — Premium Fusion combined update

This archive contains the cumulative source, existing public artwork, all previously integrated features, and the Premium Fusion control panel. Extract directly into the existing `vibematch-bd-launch-build` folder. Stop the server first. Make a private backup of your existing project and its data, including the existing .env, SQLite database and encryption/signing keys. Do not upload these backups to GitHub. No real .env, data, node_modules, dist or compiled server is included.

## Windows / PowerShell
```powershell
cd "C:\Users\user\Downloads\VIBEMATCH BD\vibematch-bd-launch-build"
Expand-Archive -Path "$HOME\Downloads\vibematch-bd-premium-fusion-update.zip" -DestinationPath "." -Force
npm.cmd install
npm.cmd run test:vibe-control
$env:LOCAL_SELFIE_PYTHON = (py -c "import sys; print(sys.executable)")
$env:LOCAL_SELFIE_SCREEN = "true"
npm.cmd run dev
```
Local visitor: http://localhost:3000
Admin: http://localhost:3000/admin

The Python commands require the compatible OpenCV version previously installed. The local selfie screen is optional; it cannot prove age or live identity. The signed verifier bridge still requires your separately configured independent age and living-person assurance service, its signing secret and the provider URL. Once connected, eligible users can be automatically approved whether an admin is online or offline. Without that service, pending visitors have only the prepared-message community lobby after selfie submission. Manual review and server-enforced safety/call requirements remain. “Accept all eligible” never bypasses independent proof, selfie quality, consent, holds, bans, or photo checks.

## Implemented
- Carbon-black admin dashboard, cyan/copper accents, mini monogram, live CPU, host memory and disk usage, service uptime, actual live counts. Direct inline management panels for existing visitors, verification, room safety, calls, reports, restrictions, advertisements, messages, trust/appeals, rules/settings and more.
- Persisted emergency flags for matching pause, entry pause, chat pause, public shutdown, and manual/scheduled maintenance. Public shutdown pauses public activity without shutting down the server or blocking administrative APIs. Text pause ends active conversations/calls because existing call permissions depend on the text safety gate. Audio and video controls cannot bypass TURN or safety readiness.
- Scheduled or immediate announcements, emergency notices, additional community policy publishing, keyword-based priority report sorting, audit log search/JSON export, authenticated admin mutation and selected sensitive-read metadata (up to 1,000 entries; no body, selfie or message content).
- Single entry terms acceptance with adult declaration, text safety audit, selfie retention and lobby disclosure; optional AI consent remains on the same form. Browser camera permission and optional real verifier handoff consent are distinct; old submissions may still require a lobby acknowledgement. Browser session persistence uses an HttpOnly signed first-party cookie, persistent local dev key, and production environment secret. It is not hardware identification. Old ephemeral-key sessions, newly cleared cookies, other browsers/domains, revoked or expired verification may require a fresh check.
- Admin badges with duration, permanent assignment, revision/removal and history, public profile and peer/friend name display. Verified/Trusted/Elite are earned, not admin-awarded; Friendly may be earned through positive feedback or awarded as community recognition. None grants privileges.
- Advertisement future schedules, pause/resume, expiration, stop, edits, duration, impressions and unique browser reach. Browser-based approximate display counts, no cross-campaign visitor profile; maximum 10,000 distinct counted sessions per campaign, deduped within 60 seconds. Not a count of unique humans.
- Supplemental policy is published as additional guidance, not a replacement for core rules or a material-change re-consent system.
- Existing public artwork, safety monitoring, report handling, restricted lobby, trust rewards, TURN limits and authentication preserved; the removed UX ideas (Smart Matching, Live Queue Status feature, Conversation Starter, Friendship Streak, Daily Discussion Topics) were not added.

## Test and deployment
`npm.cmd run test:vibe-control` builds the app and runs isolated API tests with test-only authentication. Existing advertisement, limited lobby and automatic bridge tests also exercised. This does not prove real external verifier/Firebase credentials or production media capacity. Final live browser visual check was not possible in the build environment because Chromium executable was missing. Review the local interface and test on real desktop/mobile before uploading. Large frontend chunk warning is non-fatal.

After testing:
```powershell
git status --short
git ls-files -ci --exclude-standard
git add .
git status --short
git commit -m "Add Vibe Control Premium Fusion update"
git push origin main
```
Review status to ensure .env, data and keys are not staged. VPS deployment is separate. Preserve the VPS environment, data and stable production secret; use HTTPS. No Git push or live deployment is included in this archive.
