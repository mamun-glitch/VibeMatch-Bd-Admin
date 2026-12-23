# VibeMatch BD: Friends Live Chat
## What's changed
After both visitors choose Add Friend, the stranger conversation displays **Chat with friend**. This opens their own conversation in Friends Dashboard. Each friend has a live online/offline indicator and a prominent Chat (online) or History (offline) control. The selected conversation and composer are above games, Watch Together and call applications. On a phone, choosing a friend scrolls to the chat panel.
Both friends must be online, verified and permitted to chat. The server checks their mutual friendship, access, block status and actual open WebSocket connections before and after text moderation. Offline history is still available to eligible friends, but outbound live messages are refused. No offline-message queue is introduced. If a connection is already lost, an unsent draft stays in the current dashboard. Server-side rejection is shown inside the relevant friend chat.
Friends can reconnect to a previous conversation without a new stranger match. The existing saved friend-only message history is retained. New incoming friend messages show a new-message hint on their friend row and an Open chat notice on other visitor views until opened. This is an in-app notification, not a background push notification.
All existing moderation, contact-info blocking, trust requirements, account restrictions, friend removal, games, badges, calls, advertising and Watch Together rules remain in place. No additional paid API is required.
## Installation
Stop the server with Ctrl+C. Back up the existing project (including private .env and data). Extract the ZIP directly into the project root containing package.json and overwrite supplied source files. Do not delete .env, data or node_modules. Restart with npm.cmd run dev.
## Checks
- npm.cmd run lint
- npm.cmd run build
- node tests/friends-live-chat-ui.mjs
- node tests/vibeplay-display-api.mjs
- node tests/vibe-control-api.mjs
- node tests/badge-ui.mjs
- npm.cmd run test:ad-autoplay
Automated tests cover two-way friend messages, membership/history denial, online/offline presence, no message stored when the peer is offline, reconnection, dashboard controls, existing feature regression checks. Actual Windows/mobile devices were not tested in this run. Vite emits the existing bundle-size warning.
