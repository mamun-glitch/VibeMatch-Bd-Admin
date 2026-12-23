# Owner Security Password for admin access management

This update adds a mandatory second, independent security password to the existing server-enforced Owner-only admin access add/remove endpoints. Google administrator authentication continues to be required. The Owner's account access cannot be revoked through the panel; managed administrators cannot use these endpoints even if they know the security password.

## First-time installation / password setup on Windows
1. Stop the development server with Ctrl+C and back up your current data, .env and locally edited source privately.
2. Extract this ZIP into the existing project root containing package.json. Preserve data/, .env, and your other private local settings.
3. In that root folder's interactive PowerShell terminal run:
   npm.cmd run setup:admin-password
4. Enter a new unique 15–128-character password and confirm it. Nothing will echo while typing. Never use your Google account password or share this password in chat.
5. Run npm.cmd run dev and sign in at /admin with the configured Owner Gmail. In Vibe Control > Admin Access Management, type the separate Owner Security Password into the masked input before selecting Add admin or Remove access.

Until setup is complete, the server rejects both adding and removing administrators, and the UI disables both controls. A fresh password entry is required for each mutation; the UI clears the field after sending the request. Existing administrator grants are not deleted or reset. No extra password is needed for ordinary admin sign-in or ordinary visitor moderation.

For a VPS Docker deployment, use HTTPS and run the setup interactively inside the app container (e.g. docker compose exec app npm run setup:admin-password) after deploying the new image. The persistent data volume stores the verifier; do not expose it or include it in public Git commits. Only operators with legitimate server filesystem access can set or rotate the password. Changing the password uses the same terminal command, atomically replacing the private hash; browser setup/rotation is not supported to prevent a compromised owner session from choosing its own password.

The server stores a randomly salted scrypt verifier rather than the plaintext password. After five failed password submissions the server blocks access-management mutations for 15 minutes; the lockout survives an ordinary restart and rotates with the password salt. Other dashboard actions remain available. Password correctness is enforced on the server after owner identity verification, not just by the input field. The password is removed from the request body before action handling. Existing audit events record method/path/status rather than password or body.

## Tests
TypeScript lint, production build, masked interactive terminal setup, synthetic authenticated API requests, fail-closed unconfigured state, correct/incorrect/missing password, protected owner, verified email, role checks, revocation, persisted lockout, rotation, and previous Vibe Control/auth-recovery regressions passed. Tested with Node 24 on Linux using a synthetic Firebase provider; real Windows / Google login and browser layout have not been independently tested. This is an additional access-control step, not guaranteed protection against a compromised server or malicious local operator.
