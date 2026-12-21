> Current mandatory approval policy: see ADMIN-APPROVAL-REQUIRED.md. No provisional chat or routine-review bypass.

# VibeMatch BD — admin moderation, call budget diagnostics, and production deployment

## Windows update
- Stop the running dev server with Ctrl+C (Y when asked). Back up the entire existing project, .env and private data.
- Extract the update ZIP into the existing project directory containing package.json, with overwrite. This update does not contain your real .env, database, or user photos.
- Run npm.cmd run dev and refresh the visitor and admin tabs.

## Audio calls: resolve the budget lock safely
1. Admin → Usage & Cost → Refresh usage. Read the exact status and TURN/media readiness checklist.
2. If analytics are unconfigured, use the Cloudflare account ID (not TURN key ID) and a separate API token scoped to the correct account, Account Analytics: Read. Put CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ANALYTICS_API_TOKEN into your existing server .env, not a frontend variable. Keep your existing TURN_KEY_ID and TURN_KEY_API_TOKEN. Restart the server. Never share private tokens or upload them to Git.
3. If the analytics token is denied, check permissions/scope. For rate limits, wait before retrying. The enable request automatically rechecks usage (with rate limiting) and displays a specific failure, not a generic media lock. If the full analytics query window is rejected for its range, smaller non-overlapping windows are combined only if all queries succeed. If no valid sample is obtained, the media gate stays locked.
4. If paused, review usage then Reset budget lock. Use Check & enable audio. It is impossible to reset or enable above the configured stop threshold, on missing/invalid data, or without TURN credentials and appropriate media-readiness checks. Keep video disabled until its safeguards have been validated. The 40-message pair approval, mutual consent, trust checks, concurrent-call limits and maximum call duration still apply.
5. The existing thresholds and pause are retained. Because analytics is approximate/delayed and only covers TURN, it is not a guarantee of zero provider charges.
   Official Cloudflare docs: https://developers.cloudflare.com/realtime/turn/analytics/ and https://developers.cloudflare.com/fundamentals/api/get-started/create-token/

## Reports
- Separate reported visitor and reporting visitor names and full IDs. For new reports, original display names persist alongside IDs; current account names and trust are returned in the admin dashboard.
- Reports → review reason/details and available excerpt → select Warn, Ban 1 hour, Ban 24 hours, Permanent ban, Trust +10/−10/−20 → enter a reviewed reason → Confirm action. Server resolves target directly from report ID. No punishment is automatically decided merely by report submission. Restrictions and trust history and per-report decision audit are retained. Reopen a closed report before adding another action. Trust marking requires an approved visitor.
- Warning event is visible immediately for a connected participant; warning count persists. Bans stop matching/calls; trust restriction thresholds continue to apply.
- Admin Messages → select visitor → Delete chat → confirm. This clears only the private Admin/visitor support message thread on both sides. It does not delete other strangers' conversations, verification photos, pending verification requests, reports, restrictions, or the visitor account.
- Visitors → Remove permanently deletes the visitor and associated stored photo/support/friend data, ends active interactions, sends a dedicated removal event and closes live connections. Removed visitor is redirected to the homepage and their signed cookie cannot silently obtain a new identity (including refresh). Like the existing anonymous system, a new browser, cleared cookies or expired identity can potentially be used to create a new unverified ID; this is not a permanent device-level ban. Keep stable session secret and data.

## Public launch on a persistent Linux VPS
The existing project includes Dockerfile, compose.yaml and Caddyfile. Use a single app instance with persistent named volumes, since this architecture keeps live matchmaking and WebSocket rooms in process. Do not deploy only the frontend static dist folder.
1. Put full source (including package-lock.json and public assets) into a private repository or securely copy full project to a Linux VPS with Docker and Compose. Exclude .env, database, user photos, and credential/key files. Do not copy node_modules or dist from Windows.
2. Set domain DNS A record to the server's public IPv4 (and AAAA only if IPv6 is actually configured). Allow HTTPS/HTTP through the firewall, keep internal app port private.
3. On the VPS create a private .env from .env.example. Set DOMAIN and APP_URL to your actual domain, ADMIN_ALLOWED_EMAILS, stable random VISITOR_SESSION_SECRET, and the relevant TURN and analytics configuration. Never change the session secret during ordinary updates. Set appropriate production media readiness flags only after genuine testing and age assurance. Do not blindly copy local development settings to production. Securely back up both the database and photo encryption key from the data volume.
4. Add the domain without protocol to Firebase Authentication → Settings → Authorized domains for admin Google login. Check your actual Firebase web config is correct.
5. In the project folder run docker compose up -d --build and check docker compose ps and docker compose logs --tail=100 app. Caddy will reverse-proxy the full app with HTTPS when DNS, firewall and public ports are correctly configured. Test on separate networks and mobile browser.
6. Do not release publicly until adult eligibility, privacy, abuse handling/reporting and actual media safeguards, security and load testing, operational moderation, and backup restore tests are ready. Start with a controlled verified text-only beta.

## Updating after launch
Keep the same project directory / Compose project name and persistent volumes. Back up private data with a consistent SQLite backup or stop the app briefly before making a full data-volume backup; protect encryption key too. Test updates in a separate environment first. Apply the new source via your private repository/copy; do not overwrite the production .env or volume. Run docker compose up -d --build app. The app container is recreated and its mounted data volume stays intact. Active chats/calls can be disconnected during a single-server restart. Refresh the website if needed. Everyone uses the new server/browser version, no ZIP download required from visitors. If needed roll back the code image/release and restore a compatible backup only if necessary. Never run docker compose down -v as an ordinary update; it deletes named volumes.
Official docs: https://docs.docker.com/reference/cli/docker/compose/up/ and https://firebase.google.com/docs/auth/faq-and-troubleshooting

## Tests and limitations
Passed TypeScript and production build; WebSocket/API integration tests (mock Firebase/TURN) for report target ID, unauthorized action denial, warning/trust/ban, support thread deletion and photo retention, live removal event, removed-cookie bootstrap/ticket denial, and existing 40-message approval and budget cutoff. Unit tests cover analytics permission diagnostics, range fallback and fail-closed budget state. Actual Cloudflare account access, provider analytics data, browser camera, Windows installation and public deployment were not tested.
