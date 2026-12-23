# Visit-scoped visitor admin inbox

- The visitor-facing **New message from Admin** inbox, its ordinary messages, replies, warning messages, restriction/ban notices and report-response messages only display items from the current authenticated page visit. Associated top and popup notices use the same scope. A fresh successful session bootstrap (including a page reload or reopening the website) starts an empty visitor inbox, even for the same approved browser. Untagged legacy support messages are hidden from the visitor's new visit.
- The existing signed visitor identity, adult/verification status, friendships, trust score, actual warning/violation counts, restriction records, active bans and moderation audits remain unchanged. An active re-verification requirement still displays the current required selfie prompt, and an active ban still shows the suspension status. Public announcements, ads, name changes and earned rewards are unaffected.
- Authorized Admin Messages retains its existing bounded private history and deletion controls for moderation/accountability. Visitor-facing history is filtered server-side, not merely hidden with CSS. The display monitor only lists currently scoped inbox messages as pending; its existing short-lived delivery-history records remain historical.
- A WebSocket reconnect within the same running visit does not clear its current messages. A new bootstrap for the same visitor starts a fresh inbox in all tabs for that visitor. A server restart starts a fresh message scope; offline messages are not queued for the next visit. No additional external API or new dependency is needed.
- This changes earlier persistence of visitor-side admin conversation history intentionally. No existing database messages, users, settings, or security records are deleted.

## Install
Stop the server, extract the ZIP into the existing project directory, overwriting matching source files, and run npm.cmd run dev. Retain .env and data. Hard refresh.

## Tested
TypeScript, production build, verified-cookie re-entry, session-only support/notice visibility including actual warning and ban, persistent admin history and restrictions, current-session replies, reconnect, server restart, trust rewards, manual verification, server recovery, game/display API and component tests passed. Browser/device visual inspection was not performed. The existing Vite large-bundle warning remains.
