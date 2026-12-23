# VibeMatch BD | VibeWatch & advertisement update

## Updating your existing project
Stop the development server (Ctrl+C). Extract this ZIP directly over the existing project folder. Preserve your existing .env, data directory, Firebase settings and installed dependencies. This archive contains source code, not server credentials or the database. No new npm dependency or YouTube API key is required. Run npm.cmd run dev on Windows, then use Ctrl+Shift+R to refresh the browser.

## Advertisement and safety
- Existing paid ad creation, scheduling, delivery checks and analytics are preserved. A distinct emerald sponsored ticker has its own full-width row beneath the red Safety reminder in chat. It receives the full horizontal width; its title is emphasized, text scrolls, and users can pause it to read. It cannot be dismissed by regular users. If no campaign is active, the ad strip disappears.
- The full original safety message continuously scrolls across its own red banner, just as before the VibeWatch update. The original pause/resume control, desktop hover-to-pause and reduced-motion accessibility behavior are retained. No click is required to see the warning.
- Ad metrics are best-effort client display receipts and visible impressions, not a guarantee that every person read a campaign. Test on desktop and mobile using an active campaign in Advertisement management.

## VibeWatch: watch a YouTube video together
In a matched conversation or accepted friendship, choose Watch Together, paste a valid HTTPS YouTube video link and invite your partner. Your partner must explicitly accept. Both viewers load the official YouTube player only after that consent. Video IDs are stored in the temporary watch session; arbitrary web links are not allowed. Regular chat contact/link moderation is unchanged.

Both viewers have shared Play/Pause, Share my time and Resync controls. The backend maintains a shared playback position and timestamp. The shared timeline slider is synchronized to both devices when released; native YouTube play/pause and meaningful timeline jumps also sync when detected. Native player changes are inferred from sampled states and position, not an exact seek event. Small seeks or playback restrictions may not be detected; use the shared timeline for reliable seeking. The player includes a direct local play prompt if the browser blocks scripted playback. Ads, network buffering, playback restrictions and autoplay permissions can cause timing differences. Automatic duplicate seeking during buffering is disabled; use Resync after individual ads finish; some videos cannot be embedded. This is not frame-exact synchronization or ad removal. YouTube may independently process playback/device data, and its privacy policy, advertisements and content restrictions still apply.

The feature uses YouTube's official embedded player and IFrame Player API rather than the YouTube Data API. No YouTube API credential or separate video hosting/relay is needed. Video streams directly from YouTube to viewers. Your own application and internet bandwidth still have their normal costs.

Admin Panel -> Vibe Control -> Game & Watch Management -> VibeWatch · YouTube Watch Together. Enabled by default for eligible verified visitors; turning it off closes pending and active watch sessions on the server. Invitations expire after one minute; a watch session ends when a participant disconnects, leaves a stranger room, is blocked, or becomes ineligible. Sessions are temporary, not restored on server restart. Friend watch sessions require both participants online, and each visitor can only join one watch session at a time.

## Verification
- npm.cmd run lint
- npm.cmd run build
- npm.cmd run test:vibewatch
- npm.cmd run test:advertisements
- npm.cmd run test:vibe-control

Automated tests exercise server behavior, authorization, consent, playback timeline, cleanup, ad functionality, and rendered UI markup. Actual playback and responsive interaction on Windows/mobile browsers must also be checked before public release. In two approved browsers, match, invite, accept, play, pause, share time, resync, end the session, and test disabling VibeWatch. Verify that each device can play the chosen embeddable video and that the red warning and ad ticker remain visible and readable.
