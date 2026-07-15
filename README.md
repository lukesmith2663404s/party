# Party Engine

A GitHub Pages-compatible, browser-based party game for a shared TV and phone controllers. The host is authoritative; Firebase Realtime Database only synchronises state.

## Run locally

1. Copy `.env.example` to `.env` (the supplied configuration is already included locally).
2. Run `npm.cmd install --cache .npm-cache`.
3. Run `npm.cmd run dev`.

## Firebase

Enable **Anonymous** sign-in and **Realtime Database**. Deploy `firebase.database.rules.json` from the Firebase console before sharing the app. Its rules are intentionally restrictive: players may only alter their own player record; the host owns room state.

## Deploy

Run `npm.cmd run build` and publish the generated `dist` directory with GitHub Pages. Configure the same `VITE_FIREBASE_*` values as repository secrets or GitHub Pages build environment variables.

## Project structure

- `src/engine` – pure room and board logic
- `src/firebase` – authentication and synchronisation only
- `src/screens` – host and phone interfaces
- `public/themes` – editable theme data/assets

The current implementation is Milestone 1: room creation, QR joining, character selection, theme loading, and a data-loaded placeholder board.
