# VibeMatch BD – Futuristic Homepage

This complete source archive includes the previous server recovery, visitor/admin isolation,
admin Gmail management and owner security password updates. The backend, database schema,
dependency versions, admin controls and matching/verification rules are unchanged.

## Homepage
- Graphite and emerald animated connection network, original signature wordmark and floating V logo.
- CSS orbit rings, particles, subtle motion, CTA glow and social link hover transitions. No GIF,
  external animation service or extra package is needed.
- Desktop fits the viewport when space permits. Narrow or short devices can scroll so the footer
  and contact links remain accessible. Reduced-motion settings disable decorative animations.
- Get Started calls the existing matching handler.
- Instagram and Facebook open the official pages in another tab. The enquiry link uses
  mailto:teamvibex52@gmail.com and opens the device's configured mail handler.
- Powered by Team VibeX 52 replaces the previous developer credit.

## Install in the existing Windows project
Stop your current server with Ctrl+C. Back up the existing project directory first, especially
the existing .env file and data directory. Do not delete these or reset your admin password.

Run each PowerShell command separately:

```powershell
cd "C:\Users\user\Downloads\VIBEMATCH BD\vibematch-bd-launch-build"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\VibeMatch-BD-VibePlay-Rate-Fix.zip" -DestinationPath (Get-Location).Path -Force
npm.cmd run dev
```

Open http://localhost:3000 and hard-refresh (Ctrl+Shift+R).
If dependencies are missing, run npm.cmd ci before starting the server. The source archive
does not include runtime data, passwords, node_modules or build output.

## Checks
```powershell
npm.cmd run lint
npm.cmd run build
node tests/landing-page.mjs
node tests/admin-access-api.mjs
node tests/server-recovery-api.mjs
node tests/vibe-control-api.mjs
```

The automated landing-page check exercises the actual React component and matching callback,
validates contact hrefs and logos, and verifies CSS animation and reduced-motion declarations.
It is not a browser rendering test.

Compact edition: omits only six visually obsolete, unreferenced background/logo images. All active assets, source, security, server and dependencies remain included.
