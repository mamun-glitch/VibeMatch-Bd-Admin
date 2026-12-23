# Reward popup hotfix (Premium Fusion)
Extract directly into the existing vibematch-bd-launch-build folder with overwrite enabled.
No database, .env, encryption key, points, or server settings are changed.
Reward notices stay in their current visual position. Both positive feedback and duration rewards auto-dismiss five seconds after display. Manual cross or Dismiss hides immediately, acknowledges the exact notice on the server, and retries offline acknowledgements. Normal bottom popups retain five-second timers. Safety warnings and intentionally persistent admin top messages require acknowledgement.
Test: node --import tsx tests/notice-dismissal.mjs
Existing trust-rewards tests, TypeScript check and production build passed.
Stop/restart the local dev server and refresh the browser to apply.
