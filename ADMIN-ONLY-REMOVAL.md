# VibeMatch BD | Admin-only account removal

This cumulative source update includes admin-assigned nicknames, verified-photo retention and Usage & Cost Control. Do not reinstall older patches on top of this version.

## Windows / VS Code
1. End any calls, turn off voice and video, then stop the server with Ctrl+C (Y if asked).
2. Back up the project and persistent data securely. Download vibematch-bd-admin-only-removal-update.zip to Downloads.
3. In the PowerShell terminal from the extracted project root containing package.json, run:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-admin-only-removal-update.zip" -DestinationPath . -Force
4. Run npm.cmd run dev, and refresh the visitor and Admin pages.
5. Test with a disposable verified visitor: the Delete visitor account button is no longer present. Only Admin > Visitors > Remove can remove an account. Confirm the associated private selfie is removed when an admin intentionally removes that visitor.

## Changes and boundaries
- Removed the visitor-facing self-deletion button, its client API method and server endpoint. An ordinary visitor cookie cannot use admin removal.
- Admin removal still deletes the stored visitor profile and associated verification photo, friendships and direct message threads. Safety logs may be retained. Limited backup copies can expire later according to the documented backup policy.
- Existing visitor nicknames, encrypted selfies, trust records, database, .env, Firebase config, and private keys are not replaced by the patch.
- Provide a reachable privacy/deletion-request contact and timely admin handling before public launch; visitors can request deletion through the administrator. This does not stop users from clearing browser cookies; anonymous browser sessions are not durable account logins.
- As before, the Cloudflare Usage & Cost control requires analytics configuration for enabled media. See USAGE-UPDATE.md, PHOTO-UPDATE.md and NAME-UPDATE.md.
- Validation: type-check, production build, mock-authenticated API and WebSocket tests passed, including disabled self-deletion and authorized admin removal of the photo. The user's Windows machine and live Firebase/Cloudflare account were not tested.
