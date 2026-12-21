# VibeMatch BD: profile moderation and private admin messages

This cumulative patch includes the report review, archive, country, call safety and welcome screen improvements. Apply to the existing project root; keep .env, data (including the database and verification photo encryption key), installed packages and existing assets. Back up the project/data privately and stop the running server before extraction.

## Profile controls
- Reports > View profile, or Visitors > View profile, opens the user's existing private admin profile.
- Choose Warn visitor, Ban for 1 hour, Ban for 24 hours, or Permanent ban. Enter the reviewed reason (minimum 5 characters, visible to the visitor), then Submit action and confirm.
- Report actions are bound to the reported visitor by the existing server-side report ID, and recorded in that report's history. Closed cases must be reopened before further moderation actions. Direct visitor actions appear in Restrictions.
- The dialog stays open after submission and refreshes warning counts / restriction expiry. Warning and ban actions send a persistent official private notice; real warnings also display the live warning banner.
- A separate Send private Admin message form offers Custom message or Warning message, with an editable warning template. Sending only a warning message does not increment the formal warning count; use Moderation action for real enforcement.
- All incoming admin support messages (including report decision notifications and reupload requests) appear in dark red with readable pale text; admin-side outgoing messages match. The visitor message button and warning/restriction banners also use dark red. Private messages remain available to the intended visitor offline and after reconnect, subject to the existing inbox retention rules.
- Existing admin user authorization, report targeting, selfie privacy, moderation gates and call cost limits have not been relaxed.

## Install
Stop the local server with Ctrl+C, answer Y if asked, then from the existing project root:
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-profile-moderation-message-update.zip" -DestinationPath . -Force
  npm.cmd run dev
Hard refresh the browser with Ctrl+F5. No new environment variables required.

## Verification
TypeScript lint and production build passed. Integration tests passed for private custom warning/message delivery, preventing visitor message impersonation, warning event and persisted formal notice, exact one-hour ban, updated profile warning count, correct report history and closed case protection. Existing verification, matching, report archive and budget/call regression tests passed. Test the visual layout and interactions on the actual Windows/browser installation before launch.
