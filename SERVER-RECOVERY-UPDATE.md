# VibeMatch BD | Admin server recovery update

## Install on Windows (existing development project)
1. Stop the running server with Ctrl+C. Make a backup of the existing project, especially its data directory and .env. Keep the backup private.
2. Extract this ZIP **into the existing project root**, the folder containing package.json (not a new nested folder). Replace source files only after reviewing local edits. This archive contains no live database, credentials, or node_modules. Keep your existing data, .env and other deployment configuration intact.
3. Open that project folder in VS Code and run `npm.cmd run dev` in PowerShell. If dependencies are missing, first run `npm.cmd install`.
4. Sign in to /admin using an authorized account. Go to Vibe Control Panel > Server recovery.

## Restart server
Click Restart server, type RESTART in the confirmation, and wait for the new server confirmation. This is a real process restart, not a page refresh. Active chats/calls end, sockets reconnect, while durable accounts, verification records, settings, trust points and moderation restrictions remain stored. Run with npm run dev or npm start; the included supervised launcher handles the dedicated restart exit code. For a VPS, rebuild and deploy the updated Docker project as usual; the updated Dockerfile uses the same launcher. Other startup errors are not automatically retried by the launcher.

## Fix "Your visitor account was removed by an administrator"
This is separate from restarting. Clicking Allow re-registration and typing REOPEN REMOVED grants a one-time registration opportunity to eligible removed identities. Visitors must refresh their browser and start a new verification. It does not restore deleted profiles, selfies, friendships or trust balances; it does not change existing visitor accounts or bypass the configured verification policy. It respects new-entry and maintenance gates.
- New removals store a minimal recovery state. Existing pre-update removals are located from retained successful admin DELETE audit events (last 1,000 entries).
- Accounts with retained restriction/report history or known removal-time safety flags are excluded. Old versions did not retain all removal-time flags, so use legacy bulk recovery only after reviewing which users were removed (particularly during pre-launch testing); it cannot infer missing historical flags.
- Other missing or unknown sessions remain blocked. A consumed recovery grant cannot be reused.
- Every authenticated recovery/restart action is recorded by the existing admin audit middleware.
- No factory-reset or deletion of the live database is performed.

## Verification performed
TypeScript type check; production build; server recovery integration tests (including a pre-update SQLite snapshot, authenticated restart, persistent settings, one-time unverified re-registration, entry gate and blocked-account preservation); existing Vibe Control API and reward popup regression tests. Automated tests ran with Node 24 on Linux and a synthetic administrator, not against your live Windows or VPS database. Browser layout and Windows-specific restart behavior have not been independently tested.
