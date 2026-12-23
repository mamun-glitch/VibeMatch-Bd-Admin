# VibeMatch BD — VibePlay + Live Display Monitor

## Installation
This is the entire compact source project, not a patch. All active source and assets
from the previous compact release are included. Stop the server using Ctrl+C and
back up your existing project, especially `.env` and `data`; extract this ZIP over
the existing project. Do not replace or delete the runtime database or credentials.

Run commands separately from PowerShell:

```powershell
cd "C:\Users\user\Downloads\VIBEMATCH BD\vibematch-bd-launch-build"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\VibeMatch-BD-VibePlay-Rate-Fix.zip" -DestinationPath (Get-Location).Path -Force
npm.cmd run dev
```

Open http://localhost:3000 and hard refresh with Ctrl+Shift+R. If this is a fresh
installation without node_modules, run npm.cmd ci before starting.

## VibePlay
Open a matched stranger conversation or a selected private friend conversation,
then select **Play Together**. Choose a game, send an invitation, and wait for the
other player to accept. Chat remains available; collapse the game panel whenever
needed. Only eligible admin-approved, unrestricted, consenting participants in
that conversation can access its game. A third visitor cannot access game state.

- Tic Tac Toe: two players, X/O, three in a row, draw, rematch.
- Rock Paper Scissors: best of three decisive rounds, ties repeat; the server
  keeps each player's choice hidden until both players submit.
- Ludo: 2 players, Classic has four tokens each; Quick has two. Roll six to
  enter, finish by an exact roll, safe squares protect against capture, six or
  capture grants another turn. A roll with no legal move passes the turn.
  All dice and moves are server controlled; no betting, money, or trust awards.
- Invitations expire after one minute; active games expire after 30 minutes
  without activity. Disconnect/reconnect resumes a friend game while it is
  still active. A stranger room ends on loss of its final socket under the
  original chat rules, so its game also ends. Host restart clears live games.
- In Vibe Control > Master access > Game Management, administrators can switch
  each game on or off. Settings persist and disabled games end.

## Live Display Monitor
In Vibe Control > Master access > Live Display Monitor, select a visitor.
The monitor shows current app page, online/device status and reconstructed
mobile/desktop previews of admin-owned content, not the user's full screen.
Advertisement, announcement, admin message/warning, trust/reward/name popup
and support inbox notification states are reported.

- Pending: available to deliver; no server response recorded yet.
- Sent: the server included it in a response for that visitor.
- Delivered: the visitor browser acknowledged receipt.
- Displayed: the app reported visibility in the active viewport.
- Dismissed: the notice dismissal endpoint confirmed dismissal.
- Unconfirmed: the server sent it but a receipt has not arrived; not proof of failure.
- Request delivery refresh triggers the existing notice and ad refresh flow for
  an online visitor. It neither duplicates messages nor reopens dismissed alerts.

Receipts are access-controlled and associated only with the correct visitor.
They are client-reported delivery evidence, not proof of reading or an exact
live screenshot. No private chat content, device screen, camera or microphone is
captured. Recent receipt history is bounded in memory (200 entries per visitor,
20,000 total) and expires after 24 hours of inactivity; it resets on server restart.
The existing notification and support data is retained under its original rules.

## Verification
```powershell
npm.cmd run lint
npm.cmd run test:vibeplay
node tests/landing-page.mjs
node tests/admin-access-api.mjs
node tests/server-recovery-api.mjs
node tests/vibe-control-api.mjs
node tests/advertisements-api.mjs
node tests/manual-verification.mjs
```

Automated tests exercise server rules and two separate authenticated visitor
sessions, plus an outsider. UI was built successfully; real mobile browser visual
and end-to-end receipt visibility testing should be performed before launch.

## Rate-limit reliability update
The previous shared IP limit could affect two players testing on the same Wi-Fi.
Authenticated visitor traffic, VibePlay and display receipts now have separate
per-session and bounded aggregate-network budgets. Anonymous and admin IP
limits remain enforced, as do game-state, game-action and invitation limits.
Game updates use the peer WebSocket notification with a ten-second fallback
poll. A successful move uses its HTTP response, avoiding duplicate refreshes.
HTTP 429 responses include Retry-After. Game UI keeps the last known board, waits
for the retry window and resynchronizes; mutations are never blindly retried.
Display receipts use Retry-After or bounded backoff on failure.
A regression test exhausts the original shared-IP/public budget and an individual
visitor budget, verifies both players can keep playing, then checks game-specific
limits and separate admin access. Server state is still in memory; restarting the
server or ending the conversation can end the current game.
