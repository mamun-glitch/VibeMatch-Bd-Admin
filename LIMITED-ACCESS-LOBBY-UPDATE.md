# Limited Access community lobby

This cumulative update removes the technical "automatic age and live-person
verifier is not configured" message from the public verification screen.
Visitors see that their request is pending, with an invitation to use the
community lobby if enabled. Actual configuration status stays in the Admin
Verifications section. This does not falsely claim AI verification is complete.

## Behavior

* Only after successful selfie submission, while a first-time request is
  pending, an unverified visitor may enter Limited Access. Server checks the
  pending request, retained photo, consent and expiry. The existing adult
  declaration for the selfie workflow is unchanged. No pre-selfie lobby.
* The public group uses server-owned prepared Bengali/English phrases only.
  Messages are attributed to anonymous "Guest", or "You" for one's own.
  No custom text, direct replies, user identifiers, photos, attachments,
  links, private messages or contacts. There is no simulated participant:
  messages are posted by actual other visitors when present.
* Private stranger matching, friend requests and voice/video remain behind
  the adult verification, consent, moderation, trust and call availability
  gates already in the platform. Verification approval exits Limited Access
  and brings the user back to the verified chat experience. It does not
  bypass call safety controls or enable age-unverified private matching.
* Rejected, re-verification-held, banned, removed or verified visitors cannot
  use the lobby. Maintenance and the separate admin toggle both close it.
* Public messages are stored only in process memory for five minutes (maximum
  40 messages), with a server-side eight-second send cooldown and rate limits.
  No profile or persistent sender identifier is exposed in the lobby feed.
  Administrators can see recent public phrases and toggle Limited Access in
  Admin > Verifications. Switching the lobby off also clears the feed.
* This is intentionally a restricted public phrase chat, not an open-text
  chat for children and adults. It is not a guarantee against all abuse.
  The incumbent automatic adult/liveness verifier still needs a validated
  real service; the existing approval test uses synthetic assertions.

## Install/test on Windows

Stop the dev server (Ctrl+C, Y) and run from the project's root:

```powershell
Expand-Archive -Path "$HOME\Downloads\vibematch-bd-lobby-after-selfie-update.zip" -DestinationPath "." -Force
npm.cmd run test:limited-lobby
```

The tests use temporary test sessions and mock admin authentication, not real
visitors or live age verification. Existing Windows file URL fix for the
automatic-verifier integration tests is included.

Then:

```powershell
$env:LOCAL_SELFIE_PYTHON = (py -c "import sys; print(sys.executable)")
$env:LOCAL_SELFIE_SCREEN = "true"
npm.cmd run dev
```

Open http://localhost:3000 in a new guest/incognito session, click Start
Chatting, submit a verification request, then use Join Limited Access while pending. Accept the public-lobby
notice and choose a prepared message. Use another independent browser profile
or regular browser to see the shared feed (two tabs in the same Incognito
session normally share a visitor cookie). No bots or artificial users are
included. The admin panel is http://localhost:3000/admin.

## Verification scope

TypeScript lint, production build, direct lobby tests and isolated API
integration tests were executed. Browser UI still needs a real Windows
smoke test. The lobby uses the existing signed session and server-side
configuration; do not use it as an age-verification bypass.
