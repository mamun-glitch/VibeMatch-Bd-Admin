# VibePlay dice result and game branding

- The server tracks the most recent Ludo roll separately from the current legal move. A roll exposes its value (1–6), rolling seat and sequence number to both players. This means both players retain the same final face and numeric result even after moving a token or when no legal move exists.
- The die displays the correct pip pattern, number and player label in the Ludo interface. It animates during a pending roll and when the confirmed result arrives; repeated rolls of the same value animate independently. Reduced-motion preferences disable the animations. The client never generates the game result.
- The full, supplied VibeMatch BD signature logo (the existing official home-logo asset) is shown at the top of the shared VibePlay panel, including Tic Tac Toe, Rock Paper Scissors and Ludo, in both stranger and private friend chat. It is responsive and does not cover the playing area.
- Existing Ludo turn, move, capture, bonus-turn and win rules, rate limits, restrictions and all previous verification/announcement/advertisement changes are retained. The first roll in a new game starts with an empty die. Existing in-progress games run in server memory and are lost on restart as before.

## Installation
Stop the development server. Extract the full ZIP into the existing project directory, overwriting matching source files. Keep your existing .env, data directory and dependencies. Run npm.cmd run dev and hard-refresh the browser.

## Checks
TypeScript, production build, game rules, every dice face's pip count, branding render, multiplayer API, permission and rate limit tests, public notice reset, returning session and landing tests passed. UI components were rendered in tests, but a full visual browser/device inspection was unavailable. The existing Vite bundle-size warning is unchanged.

## V52 center-board logo
The supplied V52 square WebP is now also displayed in the exact middle 3×3 region of both Classic and Quick Ludo boards. It remains separate from the header logo, does not respond to clicks, and sits below the tokens and colored home endpoint outlines. Every board cell has explicit grid coordinates so the spanning logo cannot shift the tracks or game pieces. Only the board's appearance changes. TypeScript, build, component checks, game rules and two-player API tests passed.
