# VibeMatch BD | Verified visitor photo retention update

This patch is compatible with the launch build and includes the previous Usage & Cost Control update. It keeps the existing .env, Firebase config, database, media settings, photos and assets. It does not include real photos, API secrets, or encryption keys.

## Install (Windows / VS Code)
1. In Admin Panel, turn voice/video OFF and end active calls. Stop the local server (Ctrl+C, then Y if asked).
2. Back up the project privately. Open the VS Code terminal in the actual project folder containing package.json (not the parent Downloads folder).
3. Download vibematch-bd-verified-photos-update.zip into Downloads.
4. Run the following PowerShell line:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-verified-photos-update.zip" -DestinationPath . -Force
5. Run npm.cmd run dev
6. Refresh localhost:3000. From a fresh test visitor, capture a selfie and accept the new storage consent. Approve after appropriate independent adult eligibility checking in Admin > Verification.
7. Admin > Visitors: Photo should show a thumbnail. Click it for a larger private preview. Restart the server and repeat step 7, if desired.
8. Test visitor deletion: Admin > Visitors > Remove. Direct visitor self-deletion is disabled; visitors may request deletion from the administrator. After removal, its photo and profile should no longer appear. Test this only on a disposable visitor.

## Photo lifecycle
- New submissions are encrypted on local persistent disk using AES-256-GCM. Approved photos with new consent are kept while that visitor account exists, unless an admin requests a replacement selfie, in which case the old selfie is removed and the new one is stored for review. They are not sent to Gemini, other visitors, or a public bucket.
- Only authorized admin API calls receive decrypted photos; the browser has a no-store response and the UI releases previews on refresh/removal/sign-out. Older pending requests are deleted after decision as originally promised. Rejected and expired (seven days pending) images are deleted. Old approved rows saying No photo cannot be restored: the previous version deleted those originals. A new verification submission/account is needed.
- Delete retains safety logs as appropriate but removes the account, its verification photo, friendships, associated direct chat history and active connections. Account deletion does not erase earlier backup copies immediately; a documented backup expiration and access policy is required.
- Private data path: data/verification-photos/ by default, or DATA_DIR if configured. THE SERVER CREATES data/verification-photo.key automatically. Never share this file, the photos, .env, or their backups; never remove the key while retaining encrypted photo files. Backup the key and ciphertext securely together with the SQLite state, test restores privately, and restrict server filesystem access. An attacker able to read both the key and ciphertext can decrypt the images. Existing legacy pending images may be unencrypted until reviewed.
- This is browser-cookie based identity, not a registered login account; a deleted/reset/expired browser cookie may lose access to the original visitor. Provide an account deletion request contact before launch, and keep a stable private VISITOR_SESSION_SECRET. Do not expose localhost dev server to the public. Use production HTTPS and complete privacy and safety review before public launch.
- Selfies alone do not prove age, identity or liveness. Do not collect more images than necessary; publish a clear privacy notice and limit admin access. Storage is not a new paid AI service, but server disk/backup space still has costs.

## Previous cost control
USAGE-UPDATE.md explains the included Cloudflare Usage & Cost guard. It requires a separate read-only Account Analytics API token and account ID in the existing .env. Without these, or with stale/unavailable usage data, audio/video remains locked; text remains available. This guard cannot guarantee zero provider charges. Do not overwrite your actual .env with the template.

## Validation
Type check, production build, automated local tests using synthetic images and mocked Firebase authentication and Cloudflare responses; tests cover private storage, approved retention after restart, legacy and rejected/expired cleanup, admin-only deletion and disabled self-deletion, existing matching and TURN cost guard. Live provider credentials and the user's Windows computer were not tested.
