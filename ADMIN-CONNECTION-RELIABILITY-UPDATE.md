# Admin connection reliability update

Preserves the previous cumulative update, including five-second dismissible popups. Existing .env and data are not included and must not be overwritten.

Changes:
- Server verifies the exact Firebase token once, then uses a bounded in-memory lease for routine requests (up to 90 seconds, never beyond token expiry). Sensitive actions, photo/profile reads, support and live review have a 15-second maximum lease. Every request still checks the administrator email allowlist. Concurrent requests for the same token share a lookup. Explicit denial clears the lease; temporary errors never extend it.
- Reduced repeated provider lookup traffic; retry-after honored, independent endpoint 503 backoff versus shared 429 rate-limit backoff.
- Admin panel shows safe diagnostic codes on temporary failure; no credentials or private records logged. Terminal writes diagnostic codes for provider failures. The current screenshot alone cannot identify the root cause of a real-world outage.
- Public stats no longer build the private admin snapshot on every request.
- Private information remains hidden when the dashboard cannot confirm access. No fail-open authentication, no rate-limit removal.

Windows installation: stop the running server with Ctrl+C, extract the cumulative ZIP into the existing project root (not a subfolder), then run npm.cmd run dev. Refresh the admin browser with Ctrl+F5. No new environment variables or dependencies. Keep a backup of the existing project and data.

Test in a private environment before publishing, with a few simultaneous participants and at least 30–60 minutes of admin polling, approval, moderation, and reconnect testing. If the warning returns, record the diagnostic code and terminal error, not tokens, photos or private chats.
