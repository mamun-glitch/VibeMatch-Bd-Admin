# VibeMatch BD — custom trust decisions

This cumulative update includes mandatory administrator verification, gender controls, chat satisfaction feedback, and previous launch/moderation features.

## Admin > Trust & Appeals
1. Search for a verified visitor by nickname or ID and select the correct account.
2. Enter a custom signed whole-number adjustment, such as +40 or -20 (any non-zero integer between -100 and +100).
3. Review the current score and new score shown in the preview, enter the reviewed decision note (5–500 characters), and select Save trust decision. Confirm the account and score.
4. The adjustment is applied to the server's authoritative trust score, clamped to 0–100. For example, +40 from 80 results in 100 with +20 actually applied.
5. Recent trust decisions record the visitor, requested and applied points, old/new score, decision note, responsible admin and timestamp. The API rejects invalid values, unauthorized requests, missing notes and stale score previews. Existing historical decisions remain available. Trust adjustment and appeal resolution remain separate; use Adjust trust on an appeal to select the visitor quickly.
6. Scores below 40 stop matching and active calls. Video still requires 80 and the existing safety/cost/call-approval gates. No automatic deductions from feedback. Only adjust after reviewed evidence.

Report-specific action presets remain unchanged; custom adjustments are available in Trust & Appeals.

## Install in existing Windows project
Stop the development server. Back up .env and data, then run inside the existing directory containing package.json:
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-custom-trust-update.zip" -DestinationPath . -Force
npm.cmd run dev
```

Automated checks cover custom positive and negative values, authorization, notes, range and integer validation, stale score rejection, stored audit data and restart persistence. Browser workflows still need local testing.
