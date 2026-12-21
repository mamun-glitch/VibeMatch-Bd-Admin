# VibeMatch BD — mandatory manual approval
This cumulative update supersedes the former instant/provisional matching behavior. Apply it to your existing complete source folder, preserving your own .env and persistent data.

## Behavior
- A selfie submission assigns a random temporary nickname and becomes pending. The visitor sees “Waiting for admin approval”; status is checked automatically every five seconds, or manually using Check status.
- Only an administrator can approve the current request after independently establishing adult eligibility and selecting a public nickname. A selfie and a self-declared age are not proof of age.
- Until approval, member text matching, stranger/friend messaging, friend history, friend requests and call access are blocked on the server as well as in the interface. Any previous PROVISIONAL_TEXT_READY setting is ignored.
- A new selfie request ends active matching/rooms and calls, even if an older client asks not to pause. The private Admin Messages thread remains usable for replies and photo resubmission. Fresh approval restores eligibility, subject to trust, restrictions, call approval and cost/safety gates.
- Existing records with a valid stored manual approval remain verified. Legacy records without stored manual approval evidence must submit a selfie and be reviewed again. Existing data is not deleted by this update.
- No new AI dependency or service is introduced.

## Install locally (PowerShell)
Stop the existing server (Ctrl+C, then Y if prompted). Back up the project data and .env. From the existing source folder containing package.json:
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-admin-approval-required-update.zip" -DestinationPath . -Force
npm.cmd run dev
```
Open localhost:3000 in two independent browser profiles. Submit a selfie in each. Both must stay waiting; in /admin > Verification approve one, verify that the other cannot match, then approve the second and test normal text matching. Use test accounts and do not publicly launch before validating appropriate age assurance, privacy, moderation, security and operational safeguards.

Automated verification: type check, production build, mocked-auth/TURN integration tests and TURN budget tests. Actual browser, Firebase and Cloudflare production behavior still requires testing.
