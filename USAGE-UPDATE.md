# VibeMatch BD | Usage & Cost Control update
This is an update for vibematch-bd-launch-build.zip, not a replacement database or deployment. It contains only changed source/config-template/test files. The existing .env, data directory, selfie files, Firebase config, package.json, node_modules, and UI assets are not included.

## Install on Windows / VS Code
1. Turn voice and video OFF in the admin panel. End any running calls.
2. In the project terminal press Ctrl+C and enter Y if prompted. Check that the terminal path ends in your extracted VibeMatch project folder (the directory containing package.json). Keep a private backup of the source and database, protecting .env and any user data.
3. Download vibematch-bd-usage-update.zip to Downloads. In PowerShell (from the actual project directory), run:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-usage-update.zip" -DestinationPath . -Force
   If the download is in another folder or has a different name, use its actual path. This intentionally replaces the included source files; it does not overwrite .env or data.
4. npm.cmd run lint
5. npm.cmd run dev
6. Open http://localhost:3000/admin → Usage & Cost. Missing analytics credentials will show a locked state. This is expected.
7. To restore operation after installing, do the next section. The previous manual voice/video switch is still present.

## Account analytics configuration (separate from TURN)
Cloudflare TURN Key ID and TURN Secret remain as before. No new Gemini API key.
Cloudflare Dashboard → profile / API Tokens → create custom token with **Account → Account Analytics → Read**, scoped only to your Cloudflare account. Obtain your account ID from the account dashboard. This token must be separate from the TURN key secret. See https://developers.cloudflare.com/realtime/turn/analytics/.
In the existing private .env, append:
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_ANALYTICS_API_TOKEN=your_analytics_read_token
Do not copy or overwrite .env.example over the actual .env. Do not share secrets/screenshots. Save and restart server. Open Usage & Cost and check the status and last successful query. Allow one minute or use Refresh usage. Do not enable audio if the status is locked or stale. Report API errors without sharing tokens. Cloudflare may limit time ranges or sampling; real account behaviour must be checked. The actual Cloudflare analytics API was not called during testing.

## What the controls do
- 700 GB warning; default 800 GB stop (editable, stops cannot exceed 900 GB). Counts account-wide TURN egress, including other TURN keys. The query includes the entire UTC date 31 days ago through today (up to 32 UTC dates) to be conservative across possible billing-cycle dates. This rolling window is not the official billing period, so usage may remain counted longer.
- Polls provider usage about once/minute, locks media when no trustworthy recent response is available or after an API failure. A cutoff latches in SQLite and switches voice/video OFF. It ends current app calls and requests revocation of issued TURN credentials. It blocks new credentials and leaves text chat working. A manual reset is possible only after a current below-limit sample. It does not automatically reactivate calls at midnight/month end.
- Default maximum five simultaneous pending/accepted calls, one pending/active call per visitor, and 30 minutes per call (admin-adjustable 1–60 mins). Per-call participant credentials are cached; their TTL is limited to remaining call duration plus a short margin, at most 3600 seconds. Server checks call limits every five seconds. On a normal call end/cutoff, credentials are revoked best-effort with retry until expiry. A crashed process cannot revoke its lost in-memory credentials until they expire. This does not implement per-user daily limits. Users can reconnect for another call if allowed.
- The panel displays usage, warning/stop thresholds, accepted call count, and illustrative overage estimate. If the existing optional Telegram bot is configured, it sends generic warning/cutoff messages when the state changes; alerts are best-effort.
- Voice/video admin switches, trust limits, explicit invite/accept, relay-only transport, and the existing safety gates remain. Keep VIDEO_SAFETY_READY=false and video disabled publicly.

## Limitations and testing
The $0.05/GB overage illustration assumes the entire displayed TURN usage belonged to one billing period with 1,000 GB free. It is not an invoice. The Cloudflare allowance is shared with SFU/MoQ; this monitors TURN only, not other products or RealtimeKit minute charges. Analytics can be sampled, delayed, or unavailable. Modified clients can misuse credentials before expiry; provider revocation can fail or take time. This does NOT guarantee zero additional bill. Keep spare headroom, confirm actual Cloudflare billing usage, use dedicated keys and do not expose TURN/analytics tokens. A strict no-overage requirement is better served by a fixed-cost VPS/relay with a verified provider-side network cap.
Tests: npm.cmd run build; npm.cmd run test:verification; node --import tsx tests/turn-budget.mjs. Test mocks Firebase and Cloudflare. No real account token or paid request is used. Real provider usage, credential revocation, physical browser media and production operations remain to be validated. Test with invite-only consenting adults. Do not launch publicly until adult assurance, moderation, privacy, and operational safeguards are ready.
