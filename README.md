**Latest fix:** VIBEWATCH-SEEK-STABILITY.md explains single-revision timeline seeking, playback echo protection and recovery.

**Final feature update:** FINAL-MEDIA-AND-WATCH-UPDATE.md covers advertisement image/video uploads, YouTube campaigns, sponsor links and metrics, shared timeline seeking, and on-demand Privacy Settings.

**Latest update:** VIBEWATCH-ADVERTISEMENT-UPDATE.md covers consenting shared YouTube playback, the prominent sponsored advertisement strip, and the restored continuous red safety ticker. SESSION-ADMIN-MESSAGES-UPDATE.md covers visit-scoped visitor admin notices and inbox, including warning and ban notices. VIBEPLAY-DICE-BRANDING-UPDATE.md covers the Ludo dice and center logo. RETURNING-VERIFICATION-ANNOUNCEMENT-UPDATE.md covers persistent approved-browser entry, announcement reset, and advertisements.

# VibeMatch BD | Launch Build
**Developed by Pranto Sarder**  
এই সংস্করণটি পূর্বে এক্সপোর্ট করা manual-verification সংস্করণের উপর নির্মিত। মূল landing page, branding এবং UI assets রাখা হয়েছে। Google AI Studio আর runtime-এর জন্য প্রয়োজন নেই।

## কী পরিবর্তন হয়েছে
- Country is automatically detected from the visitor connection, with timezone estimate only as fallback. No manual country choice. A pausable safety headline warns users during verification, stranger chat and friends. The call panel explains 40 two-way exchanges, admin approval and both members needing 80/100 trust for video. See COUNTRY-CALL-SAFETY-UPDATE.md.
- Mandatory manual approval remains. Admins may correct or hide the public gender label based on visitor clarification; visitors may select Prefer not to say. Finished stranger chats prompt both participants for optional satisfaction feedback. Negative feedback enters Reports for manual review; no automatic trust deduction. See GENDER-AND-CHAT-FEEDBACK-UPDATE.md.
- Gemini SDK, Gemini text/video API, cloud transcription এবং Firestore mirror writes সরানো হয়েছে। Firebase Authentication কেবল admin Google sign-in-এর জন্য রয়ে গেছে।
- Selfie submission → random nickname + Waiting for admin approval → authorized admin verifies adult eligibility, assigns a public nickname and approves/rejects. No matching, stranger/friend chat or calls until approval. Every new selfie request pauses member chat and calls; private Admin Messages remain available.
- Real-time text chat on WebSocket with local rules (Bengali, English, Banglish), contact-sharing detection, configurable rules, report, block, temporary/permanent restriction and moderation logs. Rules can miss abuse or mistakenly block harmless messages.
- New approved visitor trust 50/100. Admins can apply custom signed whole-number trust adjustments from −100 to +100 with a mandatory reviewed decision note. Scores stay between 0 and 100. Below 40 no matching; video requires 80. Reports by themselves do not directly decrease trust. Appeals are manually reviewed; reinstatement is a separate moderation decision.
- Consent-based WebRTC voice/video signaling, authenticated ephemeral Cloudflare TURN credentials, relay-only transport, low bitrate settings, camera track initially off, local blur and report/block. No continuous audio/video content detection, recording, or Gemini frame calls. Both voice and video disabled by default; video must remain disabled until independently validated safety and reliable age assurance are in place. No fixed in-app call timer; relay credential validity, network capacity and provider constraints still apply.
- Persistent SQLite (WAL), encrypted private selfie files, single-server architecture. Admin Messages stores a separate private support conversation (up to 150 messages per visitor) for authorized admin and that visitor; it is not end-to-end encrypted. Admin can request a new selfie, removing the old photo and blocking matching until review. Legacy JSON snapshot imported on first start if present. No public cloud database dependency for chat. Room history is temporary; accepted friendships and direct messages persist.
- Admin Dashboard at /admin: pending queue, four-second refresh, optional desktop alerts (dashboard open), optional Telegram message alert (generic text only); add trusted admins using allowlisted Google emails. All allowlisted admins have the same privileges. Do not share admin credentials.

## 1. Local testing (Node.js 24 LTS)
```sh
npm ci
cp .env.example .env
# edit .env: set a random stable VISITOR_SESSION_SECRET and ADMIN_ALLOWED_EMAILS
npm run dev
```
Open http://localhost:3000 and http://localhost:3000/admin. Run the build and integration tests:
```sh
npm run lint
npm run build
npm run test:verification
```
The test mocks Firebase token verification and TURN HTTP responses only inside an isolated test process. It does not exercise actual browser camera, microphone, end-to-end relay or live Firebase identity. A test build with no Gemini key is intentional.

## 2. Firebase admin login
Use your own Firebase project, Google Authentication provider enabled. The supplied `firebase-applet-config.json` is the public web app config from the original source; if it belongs to an AI Studio managed project you cannot configure, replace it with your own Firebase web app config (including projectId/apiKey/authDomain/appId). The server verifies ID tokens against that config and the explicit `ADMIN_ALLOWED_EMAILS` list. Enable your production custom domain in Firebase Authentication → Settings → Authorized domains. Also authorize localhost for testing where needed. Use individual administrator accounts with MFA on Google. Do not expose account tokens or service keys. The app does not need Firestore; `firestore.rules` denies all app document access, but do not deploy it to a shared database without reviewing impact.

## 3. VPS and custom domain (single server)
Install Docker Engine and Compose v2 on a Linux VPS. Point your domain A/AAAA records at the server (only publish AAAA if IPv6 works). Open ports TCP 80/443 and restrict SSH. Do not expose app port 3000 to the internet.
```sh
cp .env.example .env
openssl rand -hex 32
# paste output as VISITOR_SESSION_SECRET; configure admin email, DOMAIN, APP_URL
docker compose up -d --build
docker compose ps
docker compose logs -f app
```
Caddy obtains HTTPS certificates after DNS is correct; WebRTC/camera requires HTTPS except localhost. Backend service is not published to the host. Keep .env outside version control. Docker configuration was prepared, not run in a live VPS environment.
A stable session secret is required in production; losing or rotating it invalidates anonymous browser identities. Clearing cookies also loses access to the original visitor identity and is a ban-evasion limitation.
For a native Ubuntu Nginx + Node.js + PM2 deployment, set `HOST=127.0.0.1`, `PORT=3000`, and `TRUSTED_PROXY_CIDRS=127.0.0.1/32` in the application `.env`. Node/PM2 will bind only to `127.0.0.1:3000`. Nginx must overwrite `X-Forwarded-For` with `$remote_addr`, never preserve a client-supplied forwarding chain, and forward WebSocket upgrade headers:
```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $remote_addr;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```
Do not add public client CIDRs or `0.0.0.0/0`; otherwise callers can spoof their rate-limit IP. If Nginx connects over IPv6 loopback, add `::1/128` as a second comma-separated CIDR.

## 4. TURN + media
Cloudflare Realtime TURN setup: https://developers.cloudflare.com/realtime/turn/
Create TURN key and API token in your account; put them only in server .env. Do not place keys in client JavaScript. Confirm dashboard billing/limits. In an invite-only controlled test, set MEDIA_SAFETY_READY=true and restart after configuring TURN. Enable voice toggle in /admin → Rules & Policy. Test two different networks, permissions, denied invites, mute, hangup, block, connection failure and relay-only candidates. TURN is bandwidth-based; there is no Gemini per-message or per-minute fee. Actual transport costs depend on relay traffic, duration and provider rates. Voice costs less than video because the bitrates are lower. Measure costs before enabling more users. Leave VIDEO_SAFETY_READY=false and video toggle OFF until independently validated media safeguards, age assurance and reporting procedures are ready. A blur shield is only a UI control, not a moderation classifier.

## 5. Verification waiting time
Open /admin → Verification and allow desktop notifications; keep dashboard open and live sync enabled. Alternatively create your own Telegram bot and configure ADMIN_TELEGRAM_BOT_TOKEN and ADMIN_TELEGRAM_CHAT_ID. The app sends a generic new request notification, not selfie/identity. Notifications are best-effort, not durable push delivery. Test before relying on alerts. Add multiple trusted allowlisted reviewers and define review coverage and rejection/appeal guidelines. No auto-approval when admins are offline; pending members are explicitly not verified. Pending-only text access, where enabled, does not bypass adult assurance requirements.

## 6. Data and privacy
Back up the persistent Docker app_data volume, including the SQLite WAL state, encrypted verification photos and verification-photo.key (both are needed to recover the images), with the app stopped for a consistent snapshot. Encrypt backups and restrict access. Test a restore in a private environment. Set backup expiration and a documented data retention/delete policy. Do not keep verification images or encryption keys in unnecessary backups; deletion on the live server does not remove prior backups. Review existing data if migrating from old JSON or Firestore; remove obsolete copies after safe backup/validation. SQLite is a single process snapshot, not a scalable multi-instance relational schema. Before growth, migrate to PostgreSQL and Redis/shared signaling and load-test. Do not use more than one app replica with this storage design.

## 7. Public-launch checklist (do these in order)
- [ ] Install, configure own Firebase authentication, confirm test admin sign-in.
- [ ] Set stable server secret and HTTPS; verify Caddy and DNS.
- [ ] Configure verification review coverage and a privacy notice, Terms, Community Rules, accessibility and contact reporting. Define sufficient adult age assurance; manual selfie alone is not enough.
- [ ] Run test suite; two real browser users test text chat, all report/block/restriction/appeal paths, Bengali/English/Banglish false positives and missed abuse.
- [ ] Test access control, selfie upload validation, data deletion/backup restore, retry and spam controls, penetration and load tests. Plan abuse handling (cookie/session reset can bypass visitor restrictions).
- [ ] Start invite-only text beta; no real minors; admin availability and incident escalation.
- [ ] Configure TURN only if needed; test voice in invite-only beta with consent and clear lack of automatic media monitoring. Review cost/abuse and enforce provider budgets.
- [ ] Keep public video disabled until tested independent moderation, age assurance, appropriate safeguards and incident response are implemented. This build does not contain a replacement automatic video moderation classifier.
- [ ] Verify any applicable privacy, online safety, business and age assurance requirements for jurisdictions served before public launch. This is a technical beta build, not legal compliance or security certification.
- [ ] Monitor database size, bandwidth, costs, uptime and moderation capacity; review before opening public access.

No Gemini API cost. VPS, network, custom domain, TURN, identity provider usage and human moderation may still incur costs. The final monthly bill depends on usage and provider pricing; no unlimited capacity promise.

## Pair-specific call approval
Start with text matching. Both members must complete 40 two-way exchanges with each other (at least 40 accepted messages each, stranger and friend progress combined). Both must be fully approved and meet trust/safety checks before applying. Admin → Call Applications → Approve / Deny / Revoke for the specific pair and mode. Approval never starts a call automatically; both must consent. Global media, TURN, budget and video safety gates still apply. See CALL-APPROVAL-UPDATE.md.

## Admin moderation update and public launch
See ADMIN-MODERATION-LAUNCH-UPDATE.md for the safe audio-budget recovery, report actions, private support conversation deletion, removal behaviour, Compose deployment and post-launch update procedure.

## Visitor trust guide and reward progress
Visitors can open **How to Earn Points?** from the current Trust score in Live Chat or Friends. Live conversation progress is based on the same server-side duration and pair exchange counts that enforce rewards and eligibility, and refreshes through the existing three-second poll. See TRUST-POINTS-GUIDE-LIVE-PROGRESS-UPDATE.md.

## Admin dashboard sync stability
If admin sync is temporarily throttled, it now honors Retry-After and recovers automatically instead of treating the failure as a permissions denial. Only the last aggregate overview remains while private data is locked. Click a camera button in the Visitors tab to load a stored verification photo on demand. See ADMIN-SYNC-STABILITY-UPDATE.md.

## Five-second admin popups
Normal bottom popups dismiss after five seconds, and X/Dismiss hides a notice immediately, even if acknowledgement is delayed. Important top warnings remain until manually closed. Messages stay in the private Admin Messages inbox. See POPUP-AUTO-DISMISS-UPDATE.md.
