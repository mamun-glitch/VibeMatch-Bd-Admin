# VibeMatch BD | Always-on hybrid verification update
## What this update does

- Hybrid (default): local worker processes consenting requests continuously, whether the admin is online or offline. Admin can manually inspect pending or approved submissions at any time.
- Manual: existing administrator approval only. Legacy Automatic configuration behaves like Hybrid; the dashboard presents Hybrid and Manual only.
- The dashboard no longer sends an additional availability heartbeat or turns AI off while an admin is online. The previous authenticated presence endpoint remains compatible with old clients, but cannot gate AI. Recent decisions identify automatic vs manual approval, allow private selfie inspection, and provide re-verification with a reason and request-ID validation. Re-verification invalidates the old request and pauses access; opening inspection does not.
- A single bounded OpenCV subprocess screens one encrypted private selfie at a time. It uses the packaged pretrained Haar face detector, checks one face, lighting and sharpness. Results remain in SQLite; an unavailable worker retries after 60 seconds. The worker receives the image in memory, not a public URL, and does not receive application API keys. A user may decline optional automatic processing.
- Clear selfies can be approved automatically **only** when a trusted independent age and liveness verifier supplies a valid signed, current submission-specific proof. The existing adult eligibility gate is preserved. The AI cannot establish age, gender, identity, or liveness from a single image. Gender remains self-declared. Suspicious/uncertain, previously rejected/reupload-held, missing-proof and non-consenting submissions remain with the admin. Audio/video call approvals and trust rules are unchanged.

## Important rollout limitation

No independent age/liveness verifier or real anti-spoof model is included. This is an implemented local image-screening/conditional approval system, not a production-ready end-to-end automatic age verification product. The provider hook and proof checks are implemented and tested with synthetic evidence; until you connect a validated independent verifier, automatic final approval intentionally stays locked. Merely setting a secret does not connect a verifier. Do not issue fake proofs, use a self-declaration as proof, or treat facial appearance as verified gender. Keep public launch on hold until the adult safety flow, moderation, privacy, spoof-resistance and load are tested. A closed beta with legitimately verified adults can be reviewed manually.

## Update the existing Windows project (do not replace the whole project)

This ZIP contains replacement source files relative to your existing project root and two verification modules, two hybrid tests and this guide. It supersedes the earlier hybrid update and is based on the latest saved admin-connection-reliability update. You can apply it either to that base or to the earlier hybrid version. If your local GitHub version has other edits, merge them rather than blindly overwrite.

1. Stop the local server using Ctrl+C. In your project terminal run `git status`. Keep any uncommitted work safely backed up; do not reset or delete it.
2. Make a backup of the entire project, including private .env and data, to a safe local folder **outside the repository**. Never upload that backup.
3. Extract this ZIP into a temporary folder, then copy its contents into `vibematch-bd-launch-build` (the folder containing package.json). Merge server/, shared/, src/, tests/; replace the listed files if they match the expected base version. **Do not delete .git, .gitignore, .env or data/.** The update only includes .env.example, which is a template.
4. In VS Code, run:
   ```powershell
   npm.cmd run lint
   npm.cmd run build
   node --import tsx tests/hybrid-verification.mjs
   node tests/hybrid-concurrent-api.mjs
   npm.cmd run dev
   ```
5. The local model is optional for Windows testing. If a supported Python 3 installation is already available, install the trusted OpenCV package in that Python environment: `python -m pip install opencv-python`. Add `LOCAL_SELFIE_SCREEN=true` to the existing private .env and restart. If Python/OpenCV is unavailable, manual verification still works. Don't remove the session secret or change the admin account.
6. Open http://localhost:3000/admin > Verification. Select Hybrid. AI remains on while you inspect requests. In Recent decisions, select Inspect selfie after approval. Request a fresh selfie only when there is a reason to pause access. Test a consenting selfie in a separate browser session. Confirm the status and review manually if adult assurance is not connected.
7. After testing, inspect `git diff` and `git status`. Confirm that .env, database, images uploaded by users, credentials and backups are excluded before committing. Then `git add .`, `git commit -m "Add hybrid verification"`, `git push origin main`.

## KVM 2 VPS deployment

The updated Dockerfile installs Python, OpenCV and the Debian model data. Local screening is enabled by default inside Docker and can be disabled using LOCAL_SELFIE_SCREEN=false in .env. It requires no external AI API or per-check quota. Keep a single application instance on this SQLite architecture. Make sure the .env has a stable VISITOR_SESSION_SECRET, authorized admin email, domain and existing credential settings, but do not place these in GitHub. The Compose volume persists SQLite and verification photos. Do not use `docker compose down -v`.

On your future VPS, after secure Docker/SSH setup and private repository checkout, run `docker compose build` and `docker compose up -d`. Confirm `docker compose ps`; check logs using `docker compose logs --tail=80 app`. Test local screening in the deployed image with representative, consenting test images. Verify actual face detection, uncertain/multiple/blurred face results, model unavailability, concurrent admin inspection, deletion, privacy, throughput and real-world spoof attempts before launch. On 2 vCPU / 8GB RAM the process is intentionally limited to one inference at a time; actual capacity is not yet measured. Existing TURN and Google authentication services are separate from local AI screening.

## Independent verifier integration contract (developer only)

An independent, appropriately validated adult-age and liveness verifier must validate the **same** pending session and submitted person, and give the visitor's authenticated session a signed proof. No direct user input, self-reported age, test mock, visual gender estimate or browser-supplied success flag is accepted as proof. Configure VERIFICATION_ASSURANCE_SECRET on the application and trusted signing service, minimum 32 random characters, only when the verifier is actually implemented. Never expose it in JS or git.

The visitor session status returns its own pending verificationRequestId. A trusted verifier issues a payload with:
- aud: vibematch-bd-verification
- visitorId: exact session visitor identifier
- requestId: exact pending selfie request identifier
- adult: true (after successful independent confirmation)
- liveness: true (after successful independent confirmation)
- iat, exp: integer Unix milliseconds, short expiry no more than 5 minutes after issue.

The integration sends a token formed by base64url(JSON payload) followed by a dot and base64url(HMAC-SHA256(encoded payload, secret)) to POST /api/verify/assurance with the existing visitor session cookie and X-Requested-With: VibeMatch; JSON body {proof: token}. Wrong visitor or submission, expired or tampered proof, unsupported configuration and missing assurance deny automatic approval. The worker rechecks the current request and verification mode before granting access. Implement actual independent verification and obtain appropriate consent before integrating this endpoint; the app does not include a proof issuer.

## Validation performed

- TypeScript lint and production build passed.
- Existing full manual-verification integration test passed with mocked Firebase/TURN providers, including private encrypted selfie, adult checkbox, chat and call gates, moderation, trust, reports, restart persistence and admin authentication.
- New hybrid unit/store tests passed for continuous AI eligibility regardless of admin presence, mode switching, signed proof verification, stale requests, disabled/missing worker fallback, consent conditional approval and stale re-verification refusal. Tests use artificial inputs, not real users.
- The concurrent HTTP integration test passed with a deliberately mocked face-screen worker and synthetic signed assurance: admin presence did not block final approval, authorized selfie inspection did not pause access, stale re-verification was refused, and a valid re-verification revoked the old approval and invalidated its proof.
- The current development environment lacked the Python OpenCV module/model and Docker daemon. Real model inference, classifier accuracy, the Docker image build, hosting, independent adult/liveness assurance, frontend camera hardware and production performance have not been verified. Do not treat these tests as completed public-launch safety validation.
