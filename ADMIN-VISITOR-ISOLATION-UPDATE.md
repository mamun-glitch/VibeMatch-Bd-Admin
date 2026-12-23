# Admin and visitor session isolation

This update includes the previous Server Recovery update and explicitly separates the administrator route from the anonymous visitor app.

On /admin, the visitor session bootstrap, cookie-based visitor status requests, public chat WebSocket and visitor removal banners no longer mount. The administrator will continue to authenticate using their authorized Google admin account. A Visitor site link opens the separate public app.

On the visitor site, genuine removed/suspended sessions remain blocked. The removal banner offers Check access again, which reloads the session without clearing the cookie or bypassing safety controls. To reopen eligible test visitors, an authorized administrator uses Vibe Control > Server recovery > Allow re-registration, confirms REOPEN REMOVED, and the visitor then checks access again and completes the existing verification flow. This cannot recover deleted personal data or restore old trust balances. Existing restrictions and reports are respected.

Install: stop the server, back up existing data/.env/private configuration and source, extract into the existing project root containing package.json, preserve data/.env, then run npm.cmd run dev. This archive contains neither deployment secrets nor live visitor data. Do not replace unreviewed local changes. Use Ctrl+Shift+R if the browser is still showing old source assets.

Verification: TypeScript lint and production build passed. Server-recovery and Vibe Control API tests passed. Browser-isolation regression test is supplied in tests/admin-visitor-isolation-browser.mjs (requires locally installed Chromium, optionally CHROMIUM_BIN; run after npm run build). The browser test could not run in the build workspace because the Chromium launcher had no installed executable, so Windows browser behavior has not been independently verified.
