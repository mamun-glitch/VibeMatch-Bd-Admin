# VibeMatch BD — admin gender controls and end-of-chat feedback

This cumulative patch includes the previous mandatory admin-approval update and all preceding launch fixes.

## Admin gender
- Verify a selfie in Admin > Verification or Admin Messages. The review form shows the visitor's declared gender and lets an administrator choose the public label: Male, Female, or Prefer not to say.
- In Admin > Visitors > Edit profile, authorized admins can update nickname and public gender for an approved account without changing verification status, trust score, or photos. The updated public label propagates to the visitor, their active partner, and existing friends.
- The public label is not a verified fact about someone's gender. Ask the visitor privately before correcting it; never infer gender from a photo. Prefer not to say is available if uncertain or if the visitor wants privacy. Visitors also have that choice when submitting or replacing a selfie. Original declared gender and admin update metadata are stored privately.

## Chat satisfaction
- When a matched stranger chat ends (leave, next, peer disconnect, block or safety termination), both participants are asked “Are you satisfied with this chat?” with Yes / No.
- Yes records a satisfied response. No requires a written explanation and adds a private Chat satisfaction · No review to Admin > Reports, with the actual chat participant IDs. Skip feedback is optional.
- Feedback is bound to the server-recorded ended room; attendees cannot target an unrelated account or submit multiple feedback records per room. Unanswered prompts can return on reconnect for seven days. A crash or restart that interrupts an active in-memory room before the server handles its end may not create a prompt.
- Admin > Reports shows Yes/No totals and review cards. No feedback automatically alters trust. The admin can message the visitor, review the reason and evidence, dismiss, or apply Trust −10 / −20 for a confirmed conduct violation with a recorded explanation. One deduction is allowed per feedback review. A visitor can appeal using the existing appeal flow. Feedback does not store the whole chat transcript. Existing server moderation, call approvals and cost gates remain unchanged.
- Persistent friend threads do not have a defined chat-end event and are not included in this prompt.

## Install (PowerShell)
Stop the server (Ctrl+C, Y if requested). Back up .env and persistent data; run inside the existing project folder (where package.json is located):
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-gender-chat-feedback-update.zip" -DestinationPath . -Force
npm.cmd run dev
```

Check the feature with two approved users in different browser profiles. End a chat, send No with a reason from one side and Yes from the other. Open Reports and check the correct peer ID and trust score. Confirm no automatic deduction; perform a test admin deduction if necessary. Check gender edits in verification, admin inbox, visitors, partner view and friends. TypeScript checks, production build, mocked integration tests, and TURN budget tests passed; actual browser and remote service testing remains necessary.
