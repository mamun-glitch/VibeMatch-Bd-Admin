# VibeMatch BD — timed admin badge rewards

The existing No-Skip Video Advertisement build now includes an improved Badge management workspace. No database migration or data deletion is required.

## Admin workflow

Open Admin Panel → Vibe Control → Badge management (or Badges). Search by visitor nickname or ID, select a visitor, select a community badge, and enter a whole-number duration of 1–365 days. Seven days is prefilled; enable Permanent badge to leave it without an expiry. Award badge creates the award. Select an existing badge to update its duration. The active badge list displays expiry and remaining days, and provides a Remove badge button for each admin-awarded badge. Confirm removal.

Supported badges: Community Star, Friendly, Helpful, Vibe Ambassador, Early Member. Only currently eligible verified visitors can receive new admin awards. Existing manual badges can be revoked even if verification/eligibility later changes. Automatically earned badges (Verified, Trusted, Elite and earned Friendly) are never altered by manual awards. Badge grants do not change trust points, verification status, account access, or call privileges.

## Visitor experience

New grant: a gold VibeMatch Rewards highlight shows "New badge unlocked!", the badge name and expiry or permanent status. It auto-dismisses after five seconds or can be dismissed immediately. The new badge appears beside the visitor's nickname in chat; peers get live profile updates. A duration update on an active badge changes its expiry without generating duplicate rewards. A reward not yet dismissed is saved with the badge and will appear on a later visit while it is valid. Revoking or expiring a badge removes its pending badge reward; profile badge visibility expires automatically. Other admin messages, trust rewards and warnings are unchanged. Badge changes and history survive restart.

## Install

Stop the server (Ctrl+C), back up the existing project including .env and data, extract this ZIP into the project root that contains package.json, and overwrite the supplied source files. Do not delete .env, data or node_modules. Run npm.cmd run dev from that folder. Test the new workflow using an approved visitor in a separate browser tab.

## Automated tests

npm.cmd run lint
npm.cmd run test:vibe-control
node --import tsx tests/notice-dismissal.mjs
npm.cmd run test:ad-autoplay

The tests cover admin authentication, timed and permanent award, private reward delivery, no duplicate notification on update, expiry/revocation, saved award and notification after restart, dismissal, and existing ad countdown controls. Real Windows/mobile UI and actual third-party Google sign-in are not independently tested.
