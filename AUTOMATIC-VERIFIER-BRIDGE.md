# Automatic verification: self-hosted verifier handoff

## Status

The existing Python/OpenCV selfie screen only checks face count, brightness and
sharpness. It does **not** establish age, identity, or presence of a live person.
The new bridge completes the connection between a trusted age/liveness verifier
and VibeMatch's existing automatic approval worker. It supports a separately
run, self-hosted verifier (no paid API required by VibeMatch). **No validated
age/liveness model or verifier service is included.** Installing this patch
alone does not make real pending users automatically approved. Manual review
continues to work and rejected/suspended users cannot bypass administrator
review. Gender is self-declared.

### Why no local model enabled by default

* The Open Model Zoo's age-gender-recognition-retail-0013 explicitly excludes
  children from training and is intended for ages 18–75, so it is inappropriate
  for deciding which strangers are minors:
  https://docs.openvino.ai/2023.3/omz_models_model_age_gender_recognition_retail_0013.html
* Open Model Zoo's anti-spoof-mn3 is a still-image classifier. Its benchmark on
  CelebA-Spoof does not establish resistance to live camera replay or injection:
  https://docs.openvino.ai/2023.3/omz_models_model_anti_spoof_mn3.html
* NIST's ongoing age estimation evaluation describes independent performance
  measurement: https://pages.nist.gov/frvt/html/frvt_age_estimation.html
* Before a production release, validate the selected model on appropriate,
  consented, representative data (especially people near 18), challenge age,
  false adult approvals, demographic performance, camera presentation attacks
  and injection attacks; inspect model and weight licenses; measure actual CPU,
  memory and concurrency on KVM 2. A self-declaration or any one still photo
  is not sufficient. Uncertainty or unavailability must keep access locked.

## Local Windows test (no API key needed)

From the project directory with the server stopped:

```powershell
npm.cmd run test:auto-verification
```

This builds the project and runs the end-to-end verification policy twice on
isolated temporary servers, with simulated proof and face screening, once with
admin online and once offline. It does not approve any real visitor or touch
the normal database. This is a flow test, **not** evidence of real AI accuracy.
Restart normally with your existing OpenCV setup:

```powershell
$env:LOCAL_SELFIE_PYTHON = (py -c "import sys; print(sys.executable)")
$env:LOCAL_SELFIE_SCREEN = "true"
npm.cmd run dev
```

## Integrating a real, reviewed verifier

Only configure these server-side variables after the separate verifier is
implemented and independently validated. Put the same cryptographically random
secret in the trusted verifier and VibeMatch server, never in browser code,
logs or Git. Use HTTPS in production. The URL is the browser-facing verifier
start page. It may be hosted on your own infrastructure; its public endpoint
must be reachable by users on their devices (not their own localhost).
Do not set these variables for a demo or unvalidated model.

```dotenv
LOCAL_SELFIE_SCREEN=true
VERIFICATION_PROVIDER_URL=https://verify.example.invalid/start
VERIFICATION_ASSURANCE_SECRET=<server-to-server-random-secret>
```

The verifier must know the real VibeMatch server URL through its own trusted
configuration. Protocol:

1. In Hybrid/Automatic mode, after a passed quality screen, the visitor
   explicitly consents to sharing their original verification selfie with
   the configured verifier. The browser opens the verifier start URL with
   an opaque `challenge` query parameter. It expires in ten minutes,
   is replaced on restart or a new handoff, and can only be completed once.
   Only eligible, fresh pending requests can be used.
2. The verifier's trusted backend POSTs JSON to
   `/api/verify/assurance/photo`, with header `X-Requested-With: VibeMatch`.
   Body: `{challenge, signature}`, where signature is lowercase hex
   HMAC-SHA256(secret, "vibematch-photo:" + challenge). The response
   returns the original selfie, with `X-Verification-Visitor`,
   `X-Verification-Request` and `X-Verification-Photo-Digest` headers.
   Never put the shared secret in JS, the browser, or a public URL. Delete
   the verifier's temporary image when no longer needed. Do not retain the
   image or biological identifiers for unrelated purposes.
3. The verifier independently confirms the user's adult eligibility, fresh
   liveness and that the person matches the original selfie. It must not
   sign a successful result if any check is uncertain, unavailable or fails.
   After the checks, construct the signed payload:
   `{aud:"vibematch-bd-verification", visitorId, requestId, challenge,
   photoDigest, adult:true, liveness:true, subjectMatched:true, iat, exp}`.
   Timestamps are Unix milliseconds. Expiry must be at most five minutes
   from issue. Encode JSON as base64url, then sign that encoded payload
   with HMAC-SHA256(secret) and encode the signature as base64url.
   The proof is encodedPayload + "." + encodedSignature.
4. The trusted backend POSTs `{challenge, proof}` to
   `/api/verify/assurance/complete` using the same request header.
   A 202 means proof received, not necessarily that chat is unlocked yet.
   VibeMatch rechecks mode, bans, consent, request, original image digest,
   proof validity and liveness/age claims. It consumes the challenge;
   the background worker approves if all policy checks still pass.
   The original tab updates without an admin click. A rejected or held
   request stays under manual review.
5. The verifier must inform the visitor of completion and let them return to
   their original VibeMatch tab. Unsupported or failed verification means
   manual review. The bridge does not monitor a verifier's internal health
   or validate its legal suitability; configure only a trusted service.
   Provide a clear verifier-side privacy policy and protect access logs.

The existing signed-proof endpoint remains for prior integrations when
VERIFICATION_PROVIDER_URL is empty. It is disabled for bridge deployments.
No automatic final approval is possible from the Python selfie screen alone.

## Deployment considerations

The handoff state is held in process memory; restarting clears in-flight
handoffs and visitors may start again. Current code assumes one server
process: multi-instance deployment needs a shared, atomic challenge store.
Run the tests before any release. A 202 from the verifier callback does not
guarantee approval; human review or safety restrictions may take precedence.
