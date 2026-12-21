# VibeMatch BD — automatic country, call requirements and safety headline

This cumulative patch includes all previous launch updates, including mandatory manual approval, gender editing, chat satisfaction and custom Trust & Appeals.

## Automatic country
- No visitor country input or country selector. On session bootstrap the server resolves the visitor's connection country, not the location of the hosting server; existing accounts update on page reload.
- Country priority: genuine Cloudflare origin proxy + CF-IPCountry, existing keyless IP lookup for a public visitor IP, then IANA browser timezone estimate. UK displays United Kingdom 🇬🇧, BD displays Bangladesh 🇧🇩. The timezone estimate is marked estimated in the main displays. If none can be determined, the interface shows Country unavailable, never a fabricated country or Global.
- Country is an estimate of connection location (a VPN may show its exit country), not nationality, identity, GPS or proof of residence. It is cosmetic, not a safety-verification signal.
- On localhost, the backend sees a private/loopback connection, so it uses the browser timezone instead; a usable timezone is required to estimate country. UTC alone does not tell us the country.
- For production, use Cloudflare proxied DNS and turn on IP Geolocation in the domain's Network settings: https://developers.cloudflare.com/network/ip-geolocation/. The app checks the source address against the published Cloudflare origin proxy ranges before accepting its country header; the ranges must be refreshed if Cloudflare changes them. The supplied production single-hop Caddy reverse proxy must be the only path to the app; do not expose port 3000. If you deploy with a different proxy chain, validate the trusted IP forwarding configuration before using it.
- The existing fallback sends only the visitor public IP to ipwho.is over HTTPS and requests only country code. No paid API key is added. It uses in-memory cache, per-process 900-lookups/day and concurrent caps, and degrades gracefully when unavailable. The process counter resets on restart and does not guarantee the provider's shared quota. The free endpoint has a provider-imposed daily request limit; see https://ipwhois.io/documentation. For Cloudflare-only + timezone fallback, add COUNTRY_IP_LOOKUP=false to your private .env. Disclose country display and optional third-party IP lookup in your privacy notice. Raw IP is not added to persistent visitor records.

## Calls
- Exchange 40 accepted text messages (both participants send at least one) to apply for call access. Blocked messages do not count.
- Video requires both participants to reach trust 80/100, plus manual verification, pair-specific Admin approval, mutual call consent and current video safety, TURN and budget checks. No flags or spending limits were loosened.
- The chat panel explains the trust requirements, own score, call lock and video safety status.

## Safety headline
A continuously scrolling, pausable English safety reminder appears below the navigation on verification, stranger chat and friends screens. It warns about strangers, private details, financial information and offline meetings; report or block suspicious behaviour. Reduced-motion users see stationary text. Admin and landing screens are not altered.

## Install
Stop the server and back up .env and data. In the existing project folder containing package.json:
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\vibematch-bd-country-call-safety-update.zip" -DestinationPath . -Force
npm.cmd run dev
```
Refresh both browsers. Test country detection from different networks after HTTPS deployment, and check the visible warning and call panel. Build, TypeScript checks, mock country tests, verification integration tests and TURN budget tests passed. Real live IP geolocation, Cloudflare configuration and browser behaviour still require local/deployed verification.
