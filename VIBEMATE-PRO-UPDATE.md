# VibeMate Pro (local AI companion)

This update adds an explicitly labelled AI companion after 15 seconds of unmatched text-chat waiting. It is disabled by default. The human queue stays active; the original synchronous human match commit cancels the companion, in-flight response and game. AI messages are held in bounded memory and excluded from human rooms, trust rewards, call unlocks, friends and feedback. Male visitors receive a female virtual persona, female visitors a male one; unspecified gender receives neutral. The server uses its stored profile, not a client-provided gender.

## Enable only after staging

1. Install Ollama on the actual private VPS using https://ollama.com/download. Do not expose Ollama's port to the public network or reverse proxy it. Keep it on 127.0.0.1:11434, and disable Ollama cloud features where supported by your installed version.
2. Pull the initial local model: `ollama pull gemma3:4b`.
3. Benchmark from this branch: `node --import tsx scripts/benchmark-vibemate-pro.mjs`. This prints the instant replies, raw model replies, latency and a basic format guard result. Test Bangla, Banglish and English, then CPU/RAM while normal VibeMatch chat is active. VPS resources and language quality have **not** been verified here. The app's fixed local model is `gemma3:4b`; no cloud model or paid provider is configured. Model generation uses one concurrent request, a requested one CPU thread, 1024 context tokens, 64 output tokens, 25-second timeout, and 30-second keep-alive. Use a single server worker for the per-process concurrency cap.
4. Run `npm run lint`, `npm run build`, `npm run test:vibemate-pro` and the existing regression tests in staging. The new integration test stubs the model, Cloudflare Turnstile and admin authentication; it does not install or run a real AI model. No API key or hosted AI inference is needed for VibeMate Pro. The existing platform's verification services are unchanged.
5. After verifying the existing platform and real AI quality, enable VibeMate Pro using the authenticated Vibe Control switch. The admin panel displays aggregate session count and last observed model health. Common everyday messages (greetings, check-ins, mood and game invitations) use language-matched scripted replies, without inference. Mixed-language or unfamiliar messages use Gemma 3 with a language-specific prompt and bounded history. For complex Romanized Bengali input, the model replies in Bengali script rather than generating unreliable Banglish; common messages, games and fallbacks retain Banglish. A basic output-format/language guard rejects obvious malformed or assistant-like responses; it cannot guarantee grammar or quality. A missing/busy model falls back to a limited rule-based response; games do not depend on model inference. No visitor chat content is sent to a third-party AI provider.

## Hybrid conversation test

Default for ambiguous short greetings is casual Banglish; clear Bangla script, romanized Bangla and English are matched automatically, and explicit language changes are accepted. The initial chat message is a brief greeting, with the AI identity and persona continuously shown in the UI. Windows and VPS smoke tests showed Gemma 3 can produce unnatural Banglish. The VPS benchmark measured cold/warm replies of about 10–20 seconds on two CPU cores; the Bengali-script test was more coherent. The revised prompt routes complex Banglish to Bengali script and needs another VPS benchmark before enabling. The short scripted replies are deterministic and do not represent generative model quality.

## Games and safety

Tic Tac Toe, RPS and both Ludo modes use the original server VibePlay rule engine and existing VibePlay board UI. The automated opponent makes validated moves; RPS picks are independently random; the Ludo opponent chooses valid tokens. The same game switches apply. A chat request such as "Ludo kheli" starts an available game. AI games are isolated by an opaque session ID authenticated against the actual visitor cookie; they cannot be used in human rooms.

Existing text eligibility, consent, deterministic moderation and custom rules apply to input and generated output. The same rule-based moderation is not a comprehensive safety guarantee. Real unsafe input may still trigger ordinary moderation penalties; unsafe model output is discarded. AI content must remain clearly marked as AI. Human game and matching routes remain separate.

## Rollback

Turn VibeMate Pro OFF in Vibe Control. This cancels in-flight companion work and removes its game state while leaving the real queue available. Lockdown, text-chat disable, consent withdrawal, verification rejection, ban, departure and disconnect override Pro. If a deployment has other problems, return to the prior reviewed commit with the existing deployment/backup procedure. Do not overwrite the live database or secrets.
