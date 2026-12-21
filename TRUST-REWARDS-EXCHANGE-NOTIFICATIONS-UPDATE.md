# Trust rewards, two-way exchanges and notices

## New trust rewards
- New approved visitors retain the existing 50/100 starting score; trust is capped at 0–100.
- When an active stranger room reaches ten cumulative minutes of reciprocal accepted text (intervals between different senders, with gaps longer than two minutes ignored), both eligible verified visitors receive +10 once in that room. An eligible audio/video call also qualifies after ten minutes of recent connected heartbeats from both participants, after both obtained authorized relay credentials. A stranger room cannot earn a second duration reward by switching to a call. Friend calls qualify once per call; persistent friend text history is not timed. The call timer measures connection reports, not actual speech and not captured media. If the configured call limit is too short to reach ten connected minutes, the duration reward cannot trigger.
- Each authenticated, server-issued Yes feedback awards the *other* verified member +3 (capped at 100). Retries cannot duplicate rewards. No feedback still requires reasons and does not auto-deduct trust. These are engagement signals, not proof of good conduct; colluding people can still inflate engagement, so manual review and call approvals remain necessary.
- Automatic and manual changes appear in Trust & Appeals audit history and send a private score notification showing the actual applied delta and final score.

## 40 exchanges
Accepted text from one member opens an exchange. The next accepted text from the other member completes it. Repeated messages from only the first member do not add progress, and each completed exchange consumes one pair of messages. Thus 40 exchanges need at least 40 accepted texts from each person (80 total). Progress is pair-specific and persists across stranger/friend sessions and restarts. Blocked messages do not count.
Historical raw message counts do not establish ordering: old pairs start at 0 verified exchanges on upgrade. Existing approvals and applications remain recorded, but their call eligibility is re-locked until the new exchange threshold is reached. Both members still need the existing trust, verification, safety and budget gates, and admin approval.

## Notices
- Admin rename: green glowing top banner.
- Admin and automatic trust changes: top banner with signed actual points and final score; deductions use red.
- Formal or custom warnings: prominent red top alert; acknowledging the message does not remove the warning record.
- Admin Messages, profile composer, and report-decision composer: choose Top highlight or Normal popup (bottom). Warning notices always use top placement. Messages remain in the existing private support inbox.
- Up to 100 pending notices are saved per visitor and replayed on reconnect until dismissed. A visitor can dismiss only their own. Clearing the private conversation removes its associated pending message notices.
- Reduced motion is respected; visual effects are a short glow/shimmer, not repeated flashing.

## Installation
Stop the existing server and extract the cumulative update into the existing project. No runtime data, credentials, .env, or node_modules are included. Restart with npm.cmd run dev, then reload. Run npm run build for production deployment and restart that service.
