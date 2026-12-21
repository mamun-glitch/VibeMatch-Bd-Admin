> Current mandatory approval policy: see ADMIN-APPROVAL-REQUIRED.md. No provisional chat or routine-review bypass.

# VibeMatch BD — Admin chat selfie + call approval

## Install on Windows
1. Stop the running server using Ctrl+C (Y if prompted). Back up the existing project, .env and private data securely.
2. From the extracted project folder (the folder containing package.json), extract the cumulative update ZIP into that folder with overwrite enabled. Do not replace your .env or data directory. No new dependency installation is required if the previous update already runs.
3. Run `npm.cmd run dev` and refresh both visitor windows and /admin.

## Admin Messages workflow
- Select a visitor, choose Request new selfie, enter a reason and confirm. Every replacement request now pauses all member chat until the replacement is approved.
- The visitor opens Admin Messages, opens camera, captures, consents and presses Submit selfie in Admin chat. There is no separate verification-page navigation for a routine request.
- Admin opens the same thread, selects View selfie, reviews the replacement image, confirms appropriate independent 18+ age assurance, assigns a display name and approves or rejects.
- For a real safety concern, check Pause stranger and friend chat for a safety concern. It intentionally stops regular interactions; the support inbox remains usable.
- Old selfie is removed and exactly identical replacement bytes are rejected. This is not a liveness or age-verification service. Photos remain private and encrypted at rest, with retention as configured previously. A rejected/expired submission blocks ordinary chat. Any pending/approved pair call access is revoked when re-review is requested, so users must apply again after approval.

## Call application
- All new random matching starts as text. Count is per visitor pair, from this update onwards, persisted in the existing database across rooms and restarts. Stranger and friend text both count. Only accepted text messages count; both must have sent at least one. Blocked messages, support messages and RTC traffic do not count.
- At 40 combined accepted messages, the panel shows the invitation to apply. Both users must be fully verified, eligible and not blocked. The video application is available only when the existing video safety readiness and trust requirements are met.
- Visitor clicks Apply for audio call (or eligible video call). Admin → Call Applications → Approve, Deny or Revoke. The approval belongs to the specific pair and mode, not the whole account.
- Approved call buttons can be used only when the global media safety, TURN configuration, usage budget, and other restrictions permit. The other participant must accept every call. A successful approval does not itself connect media or authorize other pairs.
- Previous calls from the lobby cannot bypass the 40-message gate. Admin can revoke approval and end active media.
- No Gemini API is needed for these features. Cloudflare bandwidth and hosting costs can still apply; existing budget cutoff remains enforced, not a provider billing guarantee.

## Verification
TypeScript checks, production build, local WebSocket/API integration tests and TURN budget tests passed. Tested with synthetic photos and mocked Firebase and TURN services, including 39 vs 40, pending application denial, admin-only review, friend-call gate, routine photo replacement without disconnect, private photo retrieval and old-image rejection. Real browser cameras, production age assurance/moderation, live credentials, Windows install and provider-network behavior need your own tests. Existing provisional text production opt-in and video safety requirements remain unchanged.
