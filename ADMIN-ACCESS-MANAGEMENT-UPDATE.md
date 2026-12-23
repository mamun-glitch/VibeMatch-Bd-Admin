# Admin access management (Owner-only)

The Vibe Control screen includes a new **Admin access management** section directly below Server recovery, visible only to the protected Owner. It includes the current account list, Gmail grant/revoke controls, and recent access history. The header indicates the signed-in account's role.

## Owner configuration
The first normalized address in the existing server-side ADMIN_ALLOWED_EMAILS environment variable is the protected Owner. If that variable contains additional addresses, they remain protected preconfigured operational admins for backwards compatibility and can only be edited in the server environment. For local development, the existing default address is retained if the variable is unset. Production still requires the explicit setting. Do not remove the original owner address or commit your .env credentials.

## Grant access
Sign in as the Owner, open Vibe Control > Admin access management, enter the exact Gmail or Googlemail address used by the trusted person, select Add admin and confirm. They use their own Google sign-in at /admin; the server requires a verified, enabled Google/Firebase identity with that exact email. They receive the existing operational administrator permissions, including access to private moderation information and service controls, but cannot manage admin access. Only give this role to people you trust. No passwords are collected and there is no public admin registration form.

The managed list is stored durably in the existing SQLite database. Authorization uses this list at every admin request, including cached verified identity leases. Removing a managed admin denies their subsequent API requests without restarting or changing the owner's account. The existing browser dashboard clears private state when its next sync confirms access is denied. Already completed actions, information previously viewed/downloaded, and requests permitted before revocation cannot be undone.

An owner-only history records actor, affected email, action and time. Configured accounts cannot be removed via API or UI; the Owner cannot promote a managed administrator to Owner through this interface. The active managed list is capped at 100.

## Install
Back up your existing project source and private data/configuration, stop your server, then extract into the existing project root containing package.json. Do not delete or replace the data directory or your .env. Restart with npm.cmd run dev and hard-refresh the browser. If you already made local code edits, review the replacements first. The ZIP is a complete source update based on the last saved isolation build and contains no live databases, credentials, or node_modules.

## Test results
TypeScript lint and production build passed. API integration tests passed using a synthetic verified/unverified Firebase lookup, including owner-only access management, protected owner and legacy admins, exact-email authorization, operational delegated access, grant/revoke persistence, cached-token revocation, unauthorized attempts, and audit history. Existing server recovery, Vibe Control and admin auth lease regressions passed. The production browser UI and real Google login on the user's Windows PC have not been independently tested.
