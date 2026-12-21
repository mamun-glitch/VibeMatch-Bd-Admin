# VibeMatch Safety Audit update

- Before the first verification camera can open, visitors must explicitly accept the versioned Safety Audit notice. The same server-side gate applies to fresh selfie submissions and matching. Already approved visitors keep their approval and private verification photo, but must accept the policy before their next stranger chat.
- The policy explains that authorized admins can review new stranger text when safety requires it without another consent popup. It also explains that an admin may request a fresh live-camera selfie. It does **not** authorize remote camera activation or viewing private video/audio calls.
- In Administration > Live Chat, choose a room, open Live text review, enter a specific safety reason and select Start live text audit. Both participants receive a visible active-review indicator. Only new accepted text is available to the review owner, in temporary memory (up to 100 messages, for up to 10 minutes). Earlier messages and media are not included.
- Users may stop an active review for the room. The admin cannot restart it during that same room. Users may also withdraw policy consent to leave the stranger chat/queue and block further matching until they accept again.
- Safety Audit history shows administrator, room and visitor IDs, reason, start and end time and termination reason. The last 1,000 records are retained locally; the admin view retrieves the most recent 100. No transcript is saved in the audit log. A server restart ends open reviews.
- Camera check: Admin > Live Chat > Request camera check. The visitor receives a private request and chooses to take a fresh selfie. Video calling is not changed; no remote camera or live video observation feature is included.
- Existing cost controls, verification and moderation gates are unchanged.

## Install
Stop the running server. Extract this cumulative archive directly into the existing VibeMatch project directory. It does not contain or overwrite your .env, data directory, or node_modules. Restart with npm.cmd run dev and reload the browser. For a deployed build, rebuild and restart the hosting service rather than copying any development data.

## Validation
TypeScript, production build, synthetic two-client integration tests (including mock Firebase and TURN), country detection and usage budget tests. Physical camera/browser and real cloud production testing remain necessary before launch.
