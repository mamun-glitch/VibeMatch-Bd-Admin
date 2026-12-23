# VibeMatch BD — 5-second video advertisement autoplay

This full source ZIP is based on the VibeWatch Seek Stability Fix build. Existing image/text ads, campaign schedules, sponsor links, verification, chats, games and Watch Together are retained.

## What visitors see
- Published uploaded MP4 and embeddable YouTube video campaigns show "Ad will start in 5 seconds" counting down to zero below the normal advertisement headline. The countdown starts when the ad is visible in a foreground browser tab.
- After the countdown, the video player opens and attempts to play with sound. Loading time depends on the connection and YouTube.
- Chrome, Firefox, Safari and other browsers may deny audible autoplay. The player displays "Tap to play with sound" if necessary and does not start silently as a fallback. No browser restriction is bypassed.
- One video ad at a time. An active video is not interrupted by a newly added campaign. Normal completion advances to the next queued video. A played or unavailable creative is not repeatedly autoplayed on feed refresh or ordinary in-app navigation; a browser refresh starts a new tab session, and a republished/edited creative may have a fresh countdown.
- If the campaign is stopped, expires, or the public feed hides ads, its player is removed and the audio stops. Background/off-screen ads pause. There is no VibeMatch skip button. Uploaded videos use Play/Pause with sound, without a separate mute/seek control. YouTube keeps its native accessibility, volume, and playback controls. Visitors may still pause or navigate away; OS and browser sound controls cannot be overridden.
- Media analytics report a video play only upon real player playback, not on the countdown or iframe creation. Text/image campaigns use their original layout; the admin creative preview remains manually played so typing does not cause surprise audio.
- YouTube must permit embedding; restricted videos or connection failures automatically advance to the next ad after an error notice. No new API key or service is required to use the existing YouTube iframe player API.

## Windows installation
1. Stop VibeMatch BD with Ctrl+C in its current terminal. Back up the existing project, especially .env, data/ and private settings.
2. Extract the ZIP **into the existing folder that contains package.json**. Overwrite the updated source files. Do not delete .env or data/.
3. Start from that project directory: npm.cmd run dev
4. Open /admin, sign in, go to Advertisement, choose Video (MP4) or YouTube video link, enter the creative details and duration, and Publish now. Check the visitor page on a separate tab or phone. The admin preview is manual; the countdown is on the live visitor page.
5. If the browser blocks sound, tap the displayed audio button or use the player's controls. Audible playback cannot be forced on a muted device.

## Verification
Run npm.cmd run lint, npm.cmd run test:ad-autoplay and npm.cmd run test:advertisements. TypeScript, production build, countdown/queue logic, server-rendered countdown/safety tags, advertisement API integration, VibeWatch UI and synchronization regression tests were run successfully in Linux. A real mobile or live YouTube playback test is still required; the workspace did not contain a working Chromium executable. Autoplay with sound cannot be guaranteed across all browser/device settings.
