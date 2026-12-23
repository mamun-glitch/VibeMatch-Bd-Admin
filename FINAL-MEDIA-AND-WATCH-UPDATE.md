# VibeMatch BD: final media and watch update

## Install
Stop the current server with Ctrl+C. Extract the complete source archive directly over the existing vibematch-bd-launch-build folder. Keep the existing .env, data folder, installed dependencies and Firebase settings. No new dependencies are required. Run npm.cmd run dev and Ctrl+Shift+R in the browser.

## Advertisement (Admin Panel -> Vibe Control -> Advertisement)
Create a campaign with title, message, schedule/duration and audience suitability confirmation:
- Text (the existing green scrolling banner).
- JPG, PNG or WebP image upload, up to 3 MiB.
- MP4 uploaded video, up to 20 MiB, muted initially and visitor-initiated playback. Use a browser-compatible H.264/AAC MP4 for best compatibility. The server checks supported type, file size and basic file signature, but does not decode, re-encode or scan all media contents. Review media before publishing.
- HTTPS YouTube video link (visitor explicitly loads YouTube, then starts playback; no forced autoplay).
- Optional HTTPS sponsor website or social profile, opened in a separate tab with no referring page.
- Visitor preview, scheduling, edit, pause, resume, stop, restart timer, delete and the existing expiry/persistence controls.

Rich creatives appear in a dedicated horizontally scrollable green card rail beneath the existing advertisement ticker. The original red scrolling safety warning stays visible. Text-only campaigns keep the existing ticker. Public asset requests are available only for an active campaign; uploaded video uses HTTP Range requests. Files live in DATA_DIR/advertisement-media, outside the public folder. Total media storage is capped at 250 MiB. Deleted or replaced assets are removed if no other campaign uses them. Abandoned uploads expire after one hour and periodic cleanup. Preserve the media directory when backing up the existing database. Uploaded video consumes your VPS bandwidth. YouTube media streams from YouTube, not your VPS. A live CDN/video transcoder is not included.

Impressions and unique browser estimates remain. The new sponsor click and media open/play counters are bounded, authenticated browser event estimates, not audited human views, verified ad engagement or YouTube's view counts. YouTube opens count loading the embed, uploaded video plays count first play per rendered card; image exposure uses impressions. Metrics do not include an automatic billing system. Refresh the admin campaign list to see latest counts.

## Watch Together
After both participants consent, either can move the shared video timeline; release the slider to seek both players. Shared Play/Pause also updates both participants. Native YouTube play/pause and larger position jumps are inferred from the official player's state and playback position. Buffering, ad transitions, different browsers and incidental playback changes may not be distinguishable from seeking. The explicit shared timeline is more reliable than the embedded player's own progress bar. The player avoids sending periodic position updates as commands, suppresses remote-command feedback, and does not repeatedly seek or force playback during buffering. The server sends immediate WebSocket update notifications, with polling fallback. When scripted playback is blocked on either browser, use Play on this device. If a video is unavailable for embedding, select another video. YouTube ads and network interruptions may still delay playback; Resync remains available after buffering; a Reload player option appears when YouTube has buffered for 15 seconds. Videos are never rehosted, and ads are not deliberately skipped. Real playback must be verified on two actual devices.

## Privacy
The persistent accepted-consent message has been removed from chat. A gear icon in the visitor navigation opens Privacy Settings on demand and retains the withdrawal option. Consent requirements, the server's withdrawal enforcement and the notice during an active safety review remain unchanged.

## Tests
Run npm.cmd run lint, npm.cmd run build, npm.cmd run test:vibewatch, npm.cmd run test:advertisements, npm.cmd run test:vibe-control. The automated tests cover synthetic player observations, forward/back server timeline synchronization, authorization and consent, rich creative upload, access, validation, storage persistence, range serving, impression/click counters, cleanup, previous games and administrative workflows. Browser responsive layout and actual decoding/playback on mobile/desktop must still be tested. The MP4 transport integration test uses a synthetic file header; it is not a real video decoding test.
