# VibeMatch BD: public privacy and Live Chat admin controls

Cumulative patch for the existing launch-build project. Keep .env, data (database and photo encryption key), installed dependencies and public assets. Back up the project privately and stop the server before replacing files.

## Home and public visitor UI
- Removed the Private verification selfie link and modal from Home only. Required privacy wording and explicit consent remain at selfie submission.
- Footer still reads Developed By Pranto Sarder.
- Country name/flag no longer appears on the public verification, text chat, audio/video call or friends screens. Peer API payloads receive an unknown-country placeholder rather than the peer's actual country. Own session/admin-only country metadata remains for existing operational analytics.

## Admin Live Chat
- The Live Chat tab shows active stranger rooms, both names/IDs, elapsed room time, accepted audio/video call duration when present, and recent message count.
- Directly open each visitor's profile, message them, or request a fresh selfie. End conversation is a separate administrative action requiring a reason and sends both participants a private admin notice.
- Request camera check sends the established new selfie workflow, pauses matching/chat/calls as needed, and requires the visitor to choose to open their camera and submit a replacement image; approval is required again. No remote camera activation, covert monitoring, background recording or persistent camera stream. The initial required live selfie already requests camera permission and stops its stream after capture. A selfie alone does not prove age or identity.
- A Live text review request stays pending for at most two minutes. Both active room participants must expressly consent. The requesting administrator can see only new accepted texts after both consent, up to 100 recent review messages for ten minutes. Either participant or the requesting admin can stop; ending the room also clears review. No previous history, camera, microphone or media stream is shared. Review text is in memory only, not a new persistent chat archive. One-minute request cooldown applies per room.
- Live Chat lists stranger matches and their calls; the Friends inbox/call and stranger live-room privacy behavior remains separate. Existing report review, profile moderation, warning messages, consent, safety and cost gates remain in force.

## Windows installation
1. Back up current project and database. Stop running Node server with Ctrl+C, type Y if asked.
2. Open PowerShell terminal in the existing project root and run:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-live-chat-privacy-update.zip" -DestinationPath . -Force
   npm.cmd run dev
3. Ctrl+F5 in browser. Open Admin Panel > Live Chat. Use two separately approved test visitors to verify matching and consent/revocation. Camera checks must be explicitly accepted at the browser/user side.

## Tests
TypeScript checking, production build, full mocked integration, country and TURN-budget tests pass. New integration checks cover private peer country, room IDs and elapsed timestamps, accepted call start time, admin authentication, two-person consent, no historical text exposure, stopping the review, and repeated-request cooldown. Existing selfie replacement tests demonstrate that re-request pauses chat. Live camera, browser appearance, actual two-device calls and public deployment still need private testing.
