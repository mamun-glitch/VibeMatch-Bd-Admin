# VibeMatch BD: Report review, verification privacy and welcome update

Cumulative source-code patch based on the country/call-safety update. Extract over the existing project root, not into a nested folder. Keep your private .env, data/ directory (including the SQLite database and photo encryption key), public assets and deployment configuration. Stop the Node server before overwriting the source. Back up the existing project and data privately first.

## Changes
- Reports: View profile opens an admin-only current profile and private verification photo where permitted; Message visitor, existing warning/ban/trust controls and evidence review remain available on each open case. The Visitors table also has View profile.
- The admin can send a customized private decision message to the actual reporter after recording an action. The latest action can be notified once, and the report retains a notification audit record. No automatic claim confirmation or trust deduction based on negative feedback alone.
- Reports have Active and Archived views, search and pages. Select completed (resolved/dismissed) reports individually or all completed cases on the current page, and Archive selected. Archived reports can be restored or reopened; active investigations cannot be archived. Existing case history is retained; no new automatic 500-report trimming. Reopening preserves actions and notifications.
- Accepted audio/video calls and ended stranger text chats show Yes/No satisfaction prompts. No requires a nonblank explanation (at least 3 characters), validated by the server. Negative call reviews create correctly labeled reports and do not automatically penalize the reported person. Declined/unaccepted calls do not prompt. The existing seven-day recovery window for pending feedback is retained.
- Home includes a "Private verification selfie" button opening the complete privacy notice, also still shown at selfie submission.
- After approval the member receives a branded welcome screen with the existing signature logo and "Developed By Pranto Sarder". Continue opens the text-chat lobby, not an automatic match. The welcome is shown once per verifiedAt approval per browser; existing approved visitors may see it once after upgrading. It respects reduced-motion settings.
- Existing approval requirement, country detection, 40 accepted text messages, both-person trust 80 for video, admin call approvals, budget gates, and media safety gates remain unchanged.

## Apply on Windows PowerShell
1. Back up the project and database, especially .env and data (never share these files).
2. Stop the server with Ctrl+C; if "Terminate batch job (Y/N)?" appears, type Y.
3. Extract this ZIP into the existing vibematch-bd-launch-build folder and allow overwriting matching files.
4. From the project root run:
   npm.cmd install
   npm.cmd run dev
5. Open the existing local address, usually http://localhost:3000, and /admin. Refresh with Ctrl+F5.

## Checks
- Submit a new visitor selfie, verify user cannot match during waiting, approve from admin, then confirm logo and credit welcome. Click Enter and confirm text-chat lobby. Refresh and confirm welcome isn't repeated for the same approval.
- Make a report, open reported profile, take a reviewed action and send the reporter's private decision message. Verify the recipient and reopen archived report.
- End an accepted call, select No, check blank explanation is rejected. Submit with a reason and check Reports.
- TypeScript lint, production build, country and TURN budget tests, and full mocked manual-verification integration tests passed. Actual browser camera, live Cloudflare usage, and Windows environment should still be tested privately before public launch.
