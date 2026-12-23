# Home page logo update

The home page now uses the exact supplied VibeMatch BD WebP wordmark instead of the previous text logo. CSS crops the image's empty margin and uses screen blending to reduce the visible black background against the existing river scene. The responsive wordmark remains top-left. The original asset bytes are unchanged. No other page design or admin security behavior was intentionally changed.

This is a full source update based on the previous Admin Security Password release. Back up your existing project and preserve its data/ directory and .env. Extract into the existing root directory that contains package.json, then start with npm.cmd run dev and hard-refresh the home page.

Validation: TypeScript lint and production build passed; the supplied image was copied into the production assets byte-for-byte. A browser visual check on the user's PC was not available.
