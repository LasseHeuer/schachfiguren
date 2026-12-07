# Codex IDE context

## Project

This repository is a browser extension for Lichess called **Lichess Figurensets**. It customizes chess piece sets, board colors, sounds, move and board effects, and related Lichess features. It also contains a Maia chess analysis/game feature.

## Structure

- The extension is a Manifest V3 project. `manifest.json` defines its permissions, content scripts, service worker, popup, and options page.
- Most extension behavior is implemented in plain JavaScript files at the repository root. `content.js` coordinates features injected into Lichess; `background.js` is the service worker.
- `popup.html` / `popup.js` and `options.html` / `options.js` implement the extension UI.
- `maia-*.mjs`, `maia-game.html`, and `maia-game.css` implement the Maia feature. `chessground`, `chessops`, and `onnxruntime-web` are runtime dependencies.
- Piece artwork is grouped in folders such as `system_pixel`, `system_rund*`, `system_eckig`, `rund`, `rund_comic`, and `cage`; audio assets are in `sounds/`.
- `dist/` contains generated build output. The build script creates Maia bundles there.
- Feature-specific automated tests use Node's built-in test runner and are named `*.test.js` or `*.test.mjs`.

## IDE and development

- Open the `schachfiguren` folder (the folder containing this file and `package.json`) as the project root.
- The codebase uses JavaScript and ECMAScript modules, with no TypeScript or frontend framework configured.
- Install dependencies with `npm install` when needed.
- Run tests with `npm test` (`node --test`).
- Build the Maia bundles with `npm run build`; the `prebuild` hook first bundles `maia-board.mjs`.
- To inspect the extension in Chromium, load this project as an unpacked extension from the repository folder after building when needed.

## Editing guidance

- Follow the existing plain JavaScript style and keep feature logic in the matching feature module.
- Preserve Manifest V3 constraints and the distinction between isolated-world content scripts and scripts configured with `world: "MAIN"`.
- Update `manifest.json` when adding extension files that must be injected, exposed to Lichess, or registered as extension pages.
- Keep generated files in `dist/` build outputs; make source changes in the corresponding `.mjs` files.
- Add or update focused `node:test` coverage alongside behavior changes when appropriate.
