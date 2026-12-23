# VibeMatch BD Advertisement manager

The admin navigation now has an **Advertisement** tab immediately after
**Rules & Policy**. It controls a separate, text-only, non-targeted scrolling
advertisement bar directly beneath the existing safety reminder on visitor
verification/chat/friends screens. The safety reminder's text and existing
scroll/pause behavior are unchanged. No advertisements are shown on the
public page until the administrator publishes a campaign.

## Admin workflow

1. Open http://localhost:3000/admin and select **Advertisement**.
2. Type a topic/title (2–80 characters) and message (2–300 characters).
3. Choose a whole-number duration and Minutes, Hours or Days. Minimum is
   one minute; maximum is 365 days.
4. Confirm the text is suitable for all visitors and follows safety rules.
   Use the live preview and click Publish now. It starts immediately.
5. Active campaigns display expiry date and a countdown. Edit changes text
   without changing expiry. Stop removes it immediately from the server
   feed. Restart timer / Run again starts a fresh duration. Delete removes
   the saved campaign entirely. Refresh loads the latest server records.
   At most 10 simultaneous active campaigns and 50 saved records.

Visitors automatically receive live campaign changes on the next 5-second
poll, without a page refresh. The expiry timestamp is based on server time,
and the client additionally hides expired messages between polls.
Active campaigns and timers persist in the existing SQLite snapshot;
restarting the app does not restart the timer. During maintenance, the feed
is empty, but expiry continues to count down. Failed feed requests hide
the bar rather than keeping an unconfirmed stale advertisement.

Only authorized administrators can publish/change/delete campaigns.
Campaigns contain plain text and are rendered as text, not executable
HTML, third-party scripts, clickable links or visitor tracking. The public
endpoint exposes only the active campaign title, display text, opaque ID
and expiry; it does not expose admin identities or private visitor data.
Text is visible to all visitors on safety-headline screens, including
pending users; choose age-appropriate content. The administrator is
responsible for reviewing advertisements. There is no payment processor,
click-through analytics, ad network, or automated content approval.
Pause control and reduced-motion support are included.

## Windows install

Stop the server with Ctrl+C and Y if prompted. In the existing project:

```powershell
cd "C:\Users\user\Downloads\VIBEMATCH BD\vibematch-bd-launch-build"
Expand-Archive -Path "$HOME\Downloads\vibematch-bd-advertisement-update.zip" -DestinationPath "." -Force
npm.cmd run test:advertisements
npm.cmd run dev
```

Tests use temporary synthetic data and mock admin identity. Do not replace
your local .env, database, private photos, or credentials. Open the admin
panel, publish a one-minute test ad, verify the message appears on a
visitor safety-headline screen, and watch it expire. Real browser rendering
still needs a Windows smoke test. Build and API tests have been executed.
