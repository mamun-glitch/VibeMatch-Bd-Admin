> Current mandatory approval policy: see ADMIN-APPROVAL-REQUIRED.md. No provisional chat or routine-review bypass.

# VibeMatch BD | Admin-assigned verified nickname update

This cumulative source update includes the previous Usage & Cost Control and Verified Photo Storage updates. Do not install an older patch over it. Existing .env, SQLite database, photos, verification-photo.key, Firebase configuration, dependencies, and UI assets are not included or replaced.

## Install in Windows / VS Code
1. Turn off audio/video calls in the admin panel, end any active calls, stop the server with Ctrl+C (Y if prompted), and keep a private backup.
2. Download vibematch-bd-admin-name-update.zip into Downloads.
3. In the PowerShell terminal from the extracted project folder that contains package.json, run:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-admin-name-update.zip" -DestinationPath . -Force
4. Run npm.cmd run dev
5. Refresh http://localhost:3000/admin and open Verification.

## Use
- Review a new pending selfie, confirm the appropriate independent adult eligibility check, and enter a public nickname. Click Approve & assign name.
- Admin > Visitors > Rename allows authorized admins to change an approved visitor's nickname. First-time selfie submissions receive a random nickname and wait for administrator approval before any chat.
- Nicknames support Bangla and English; 2–32 characters. Identical normalized/case-insensitive nicknames of other verified visitors are rejected. Use a nickname, not legal names, contact details, official role impersonation or personal identifying details. Review choice with the visitor when necessary.
- New names appear in the verified visitor's profile, new/current chat and friend list. Server sends updates to the relevant connected users; on reconnect their profile/friend list refreshes. Historical message metadata can retain names used when messages were originally sent. New message metadata uses the updated name.
- Only allowlisted authenticated admins can assign names through the server. Latest administrator ID and assignment time are recorded in the private database. Ordinary visitors cannot rename themselves through the admin endpoint.
- No new Gemini API or paid naming service. Previous Cloudflare analytics credentials are still required to enable calls with the cost-control gate; see USAGE-UPDATE.md. The encrypted selfie storage is unchanged. Account removal is admin-only; see PHOTO-UPDATE.md.

## Validation
Local type-check, production build, mock-authenticated API and WebSocket tests passed, including mandatory name for approval, duplicate/invalid names, admin-only rename, normalized Bengali names, current chat/friend updates, persistence after restart and previous selfie deletion and call-cost safety tests. Actual Windows installation and live Firebase/Cloudflare account were not tested.
